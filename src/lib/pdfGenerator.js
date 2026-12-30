import jsPDF from 'jspdf'
import { amountPaid, balanceDue, isPartlyPaid } from './payments'
import autoTable from 'jspdf-autotable'
import { savingsOf } from './savings'
import { formatCAD, formatDate, utcToETDateStr, getProvinceTaxLabel, getProvinceTaxRate } from './invoiceUtils'
import { t, langOf, fmtPct, pdfSafe } from './i18n'
import { brandOf, hexToRgb, CONTACT } from './brands'
import { issuerView, LEGACY_ISSUER } from './issuer'
import { taxNumberText, invoiceTaxNumbers } from './taxNumbers'

// Neutral colours shared by both brands.
const BASE = {
  gray:      [100, 116, 139],
  lightGray: [248, 250, 252],
  dark:      [15, 23, 42],
  white:     [255, 255, 255],
}

// Per-invoice palette: navy is shared; accent/lightBlue/blue come from the brand.
// `BRAND` is reassigned at the start of each generateInvoicePDF() call so the
// drawing helpers below can keep reading BRAND.* unchanged.
let BRAND = buildPalette('seniors')
let LANG = 'en'
const L = (key, vars) => t(LANG, key, vars)
const money = v => pdfSafe(formatCAD(v, LANG))
function buildPalette(brandId) {
  const b = brandOf(brandId)
  return {
    ...BASE,
    navy:      hexToRgb(b.navy),
    blue:      hexToRgb(b.accentText),   // labels / lines (text-safe)
    accent:    hexToRgb(b.accent),       // header rule
    lightBlue: hexToRgb(b.tint),
  }
}

// ── Logo helpers ─────────────────────────────────────────────────────────────

// Brand logos are bundled with the app (public/logos/), so they load from this
// site's own origin — no cross-site dependency that can disappear.
async function fetchLogoFull(brand) {
  try {
    const res = await fetch(brand.logo)
    if (!res.ok) return null
    const blob = await res.blob()
    if (!blob.type.startsWith('image/')) return null
    return await blobToBase64(blob)
  } catch (_) { return null }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result)
    reader.onerror   = reject
    reader.readAsDataURL(blob)
  })
}

// ── PDF skeleton ──────────────────────────────────────────────────────────────

function createDoc() {
  return new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' })
}

// Draws the header and returns how far it pushes the rest of the page down (0 for the usual height).
function drawHeader(doc, pageW, margin, logoData, brand, who) {
  const x = brand.logo ? margin + 32 : margin
  const maxW = pageW - margin - x - 50
  const rows = []   // { text, y, size, style, color }
  const soft = [200, 220, 255]
  let y = 20
  const add = (text, size, style, color, step) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    for (const part of doc.splitTextToSize(pdfSafe(text), maxW)) {
      rows.push({ text: part, y, size, style, color })
      y += step
    }
  }
  if (who.legacy) {
    add(who.name, 18, 'bold', BRAND.white, 7)
  } else {
    const size = who.title.length > 1 || who.title[0].length > 22 ? 13 : 18
    for (const line of who.title) add(line, size, 'bold', BRAND.white, 6)
    if (who.sub) add(who.sub, 10, 'normal', BRAND.white, 5)
    y += 1
  }
  // Which business this invoice is for, in the brand's accent colour.
  if (who.forLine) add(who.forLine, 12, 'bold', BRAND.accent, 5)
  for (const text of [
    who.tagline, who.address,
    [who.email, who.phone, who.website].filter(Boolean).join('  ·  '),
    who.ident,
  ]) if (text) add(text, 8, 'normal', soft, 5)

  const height = Math.max(50, y + 3)
  doc.setFillColor(...BRAND.lightGray)
  doc.rect(0, 0, pageW, doc.internal.pageSize.getHeight(), 'F')
  doc.setFillColor(...BRAND.navy)
  doc.rect(0, 0, pageW, height, 'F')
  doc.setFillColor(...BRAND.accent)
  doc.rect(0, height, pageW, 3, 'F')

  // The logo mark is navy on transparent, so it sits on a white tile to stay
  // visible against the navy header.
  if (brand.logo) {
    doc.setFillColor(...BRAND.white)
    doc.roundedRect(margin, 8, 28, 28, 3, 3, 'F')
    if (logoData) doc.addImage(logoData, 'PNG', margin + 2, 10, 24, 24, undefined, 'FAST')
  }
  for (const r of rows) {
    doc.setFont('helvetica', r.style)
    doc.setFontSize(r.size)
    doc.setTextColor(...r.color)
    doc.text(r.text, x, r.y)
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(26)
  doc.setTextColor(...BRAND.white)
  doc.text(L('invoice'), pageW - margin, 28, { align: 'right' })
  return height - 50
}

function drawBody(doc, invoice, margin, pageW, who, shift) {
  const billBottom = _drawMetaAndBillTo(doc, invoice, margin, pageW, 62 + shift)
  // Start the table below the Bill To block even when a company + attn line makes it taller.
  _drawServicesTable(doc, invoice, margin, Math.max(96 + shift, billBottom + 8))
  const totalsBottom = _drawTotals(doc, invoice, margin, pageW)
  const notesBottom = _drawNotes(doc, invoice, margin, pageW)
  _drawHowToPay(doc, margin, pageW, who, Math.max(totalsBottom, notesBottom))
  _drawFooter(doc, invoice, doc.internal.pageSize.getHeight(), margin, pageW, who)
}

// ── Drawing helpers ───────────────────────────────────────────────────────────

function _drawMetaAndBillTo(doc, invoice, margin, pageW, startY = 62) {
  const col1 = pageW - margin - 80
  const col2 = col1 + 36

  const issuedDateET = pdfSafe(formatDate(
    utcToETDateStr(invoice.created_at) ||
    new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
    LANG
  ))

  const metaRows = [
    [L('invoiceNo'),     invoice.invoice_number],
    [L('dateIssued'),    issuedDateET],
    [L('dateOfService'), pdfSafe(formatDate(invoice.service_date, LANG))],
    ...(invoice.due_date && invoice.status !== 'paid' ? [[L('dueDate'), pdfSafe(formatDate(invoice.due_date, LANG))]] : []),
    [L('status'),        L(`status_${invoice.status || 'draft'}`)],
  ]
  metaRows.forEach(([label, value], i) => {
    const y = startY + i * 7
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...BRAND.gray)
    doc.text(label, col1, y)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...BRAND.dark)
    doc.text(value || '', col2, y)
  })

  const billY = startY
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...BRAND.blue)
  doc.text(L('billTo'), margin, billY)
  doc.setDrawColor(...BRAND.blue)
  doc.setLineWidth(0.4)
  doc.line(margin, billY + 1.5, margin + 40, billY + 1.5)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...BRAND.dark)
  const maxNameWidth = col1 - margin - 8
  // Business invoices bill a company: company name leads, contact person below it.
  const company = invoice.client_company || ''
  const nameLines = doc.splitTextToSize(company || invoice.client_name || '', maxNameWidth)
  doc.text(nameLines, margin, billY + 9)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...BRAND.gray)
  let addressY = billY + 9 + (nameLines.length * 6)
  if (company && invoice.client_name) { doc.text(`${L('attn')} ${invoice.client_name}`, margin, addressY); addressY += 6 }

  if (invoice.client_email)  { doc.text(invoice.client_email,  margin, addressY); addressY += 6 }
  if (invoice.address_line1) { doc.text(invoice.address_line1, margin, addressY); addressY += 6 }
  if (invoice.address_line2) { doc.text(invoice.address_line2, margin, addressY); addressY += 6 }
  const cityLine = [invoice.address_city, invoice.province, invoice.address_postal].filter(Boolean).join(', ')
  if (cityLine)             { doc.text(cityLine,              margin, addressY) }
  else if (invoice.province){ doc.text(invoice.province,      margin, addressY) }
  return addressY
}

function _drawServicesTable(doc, invoice, margin, startY = 96) {
  const services = Array.isArray(invoice.services) ? invoice.services : []
  // A line with a client saving gets one extra full-width row under its amount. stripe[row] = its line number.
  const stripe = []
  autoTable(doc, {
    startY,
    margin: { left: margin, right: margin },
    head: [[L('service'), L('description'), L('qtyPeople'), L('rate'), L('amount')]],
    body: services.flatMap((item, n) => {
      const isWorkshop = item.service_id === 'group-workshop'
      const qtyLabel   = isWorkshop
        ? L('workshopQty', { p: item.people || 1, s: item.quantity || 1 })
        : String(item.quantity || 1)
      const amount = isWorkshop
        ? (item.people || 1) * (item.quantity || 1) * (item.rate || 0)
        : (item.quantity || 1) * (item.rate || 0)
      const row = [item.service_name || '', item.description || '', qtyLabel, money(item.rate || 0), money(amount)]
      const s = savingsOf(item)
      stripe.push(n)
      if (!s) return [row]
      stripe.push(n)
      const note = L('savingsNote', { regular: money(s.regular), rate: money(s.charged), saved: money(s.saved) })
      return [row, [{ content: note, colSpan: 5, styles: { halign: 'right', fontStyle: 'normal', fontSize: 7.5, cellPadding: { top: 0, bottom: 2.5, left: 3.5, right: 3.5 } } }]]
    }),
    didParseCell: data => {
      if (data.section === 'body' && stripe.length > services.length) data.cell.styles.fillColor = stripe[data.row.index] % 2 === 0 ? BRAND.lightBlue : BRAND.white
    },
    headStyles:         { fillColor: BRAND.accent, textColor: BRAND.navy, fontStyle: 'bold', fontSize: 8.5, cellPadding: 4 },
    bodyStyles:         { fontSize: 8.5, textColor: BRAND.dark, cellPadding: 3.5 },
    alternateRowStyles: { fillColor: BRAND.lightBlue },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 30, halign: 'center' },
      3: { cellWidth: 24, halign: 'right' },
      4: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
    },
    styles: { overflow: 'linebreak', lineColor: [226, 232, 240], lineWidth: 0.3 },
  })
}

function _drawTotals(doc, invoice, margin, pageW) {
  const totalsY = doc.lastAutoTable.finalY + 8
  const totalsX = pageW - margin - 70
  const totalsW = 70
  const partly = isPartlyPaid(invoice)
  const rowCount = 1 + (invoice.discount_amount > 0 ? 1 : 0) + (invoice.gst_enabled ? 1 : 0) + (partly ? 2 : 0)

  doc.setFillColor(...BRAND.white)
  doc.roundedRect(totalsX, totalsY, totalsW, rowCount * 8 + 14, 3, 3, 'F')

  let ty = totalsY + 9
  const lc = totalsX + 5
  const rc = totalsX + totalsW - 5

  const addRow = (label, value, color) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...(color || BRAND.gray))
    doc.text(label, lc, ty)
    doc.text(money(value), rc, ty, { align: 'right' })
    ty += 7
  }

  addRow(L('subtotal'), invoice.subtotal || 0)
  if (invoice.discount_amount > 0) {
    const label = invoice.discount_type === 'percent'
      ? `${L('discount')} (${pdfSafe(fmtPct(invoice.discount_value, LANG))})`
      : L('discount')
    addRow(label, -Math.abs(invoice.discount_amount || 0), [22, 163, 74])
  }
  if (invoice.gst_enabled) {
    const taxLabel = getProvinceTaxLabel(invoice.province, LANG)
    const taxRate  = getProvinceTaxRate(invoice.province)
    addRow(`${taxLabel} (${pdfSafe(fmtPct(taxRate, LANG))})`, invoice.gst_amount || 0)
  }
  if (partly) {
    addRow(L('invoiceTotal'), invoice.total || 0)
    addRow(L('amountPaid'), -amountPaid(invoice), [22, 163, 74])
  }

  doc.setDrawColor(...BRAND.lightBlue)
  doc.setLineWidth(0.5)
  doc.line(lc, ty - 2, rc, ty - 2)
  doc.setFillColor(...BRAND.accent)
  doc.roundedRect(totalsX, ty - 1, totalsW, 12, 2, 2, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...BRAND.navy)
  doc.text(L(partly ? 'balanceDue' : 'totalDue'), lc, ty + 6.5)
  doc.text(money(partly ? balanceDue(invoice) : (invoice.total || 0)), rc, ty + 6.5, { align: 'right' })
  return ty + 11
}

function _drawNotes(doc, invoice, margin, pageW) {
  if (!invoice.notes) return 0
  const totalsY = doc.lastAutoTable.finalY + 8
  const totalsX = pageW - margin - 70
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...BRAND.blue)
  doc.text(L('notes'), margin, totalsY)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...BRAND.gray)
  const lines = doc.splitTextToSize(invoice.notes, totalsX - margin - 10)
  doc.text(lines, margin, totalsY + 7)
  return totalsY + 7 + lines.length * 3.5
}

// Right-aligned under the totals, and below the notes so long notes never collide with it.
// Starts a new page when it would run into the footer.
function _drawHowToPay(doc, margin, pageW, who, bottom) {
  const footerRoom = who.legacy ? 22 : 42
  let y = bottom + 8
  if (y + 11 > doc.internal.pageSize.getHeight() - footerRoom) { doc.addPage(); y = margin }
  const right = pageW - margin
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...BRAND.blue)
  doc.text(pdfSafe(L('howToPay')), right, y, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...BRAND.dark)
  doc.text(pdfSafe(L('payCheque')), right, y + 5, { align: 'right' })
  doc.text(pdfSafe(L('payEtransfer')), right, y + 9.5, { align: 'right' })
}

function _drawFooter(doc, invoice, pageH, margin, pageW, who) {
  const taxLabel = getProvinceTaxLabel(invoice.province, LANG)
  const taxRate  = getProvinceTaxRate(invoice.province)
  const taxNos = pdfSafe(taxNumberText(LANG, invoiceTaxNumbers(invoice)))   // empty until the numbers are filled in (Tax settings page, stored on the invoice)
  const taxNote = invoice.gst_enabled
    ? pdfSafe(L('taxApplied', { label: taxLabel, rate: fmtPct(taxRate, LANG) }))
    : L('taxNA')
  const lines = [
    who.legacy ? L('thanks') : L('thanksName', { name: who.name }),
    who.address,
    [who.website, who.email, who.phone].filter(Boolean).join('  ·  '),
  ].filter(Boolean)
  if (taxNos) lines.push(taxNos)

  if (who.legacy) {
    // The layout invoices have always had.
    const footY = pageH - 20
    doc.setFillColor(...BRAND.accent)
    doc.rect(0, footY, pageW, 20, 'F')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...BRAND.navy)
    const ys = taxNos ? [4, 8, 12, 16.5] : [5, 10, 15]
    lines.forEach((line, i) => doc.text(pdfSafe(line), pageW / 2, footY + ys[i], { align: 'center' }))
    doc.setFontSize(6.5)
    doc.text(taxNote, margin, footY + 10)
    return
  }
  // With a profile: the tax note gets its own line so long names and notes never collide.
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  const all = [...lines, who.neq, who.footerNote, taxNote].filter(Boolean)
    .flatMap(line => doc.splitTextToSize(pdfSafe(line), pageW - margin * 2))
  const footH = Math.max(20, all.length * 3.6 + 5)
  const footY = pageH - footH
  doc.setFillColor(...BRAND.accent)
  doc.rect(0, footY, pageW, footH, 'F')
  doc.setTextColor(...BRAND.navy)
  all.forEach((line, i) => doc.text(line, pageW / 2, footY + 4.5 + i * 3.6, { align: 'center' }))
}

// ── Public export ─────────────────────────────────────────────────────────────

// `issuer` is who the invoice is from (see src/lib/issuer.js); the public page's row carries it as invoice.issuer.
export async function generateInvoicePDF(invoice, issuer = invoice.issuer || LEGACY_ISSUER) {
  const doc      = createDoc()
  const pageW    = doc.internal.pageSize.getWidth()
  const margin   = 20
  const brand    = brandOf(invoice)
  BRAND = buildPalette(brand.id)
  LANG = langOf(invoice)
  const logoData = brand.logo ? await fetchLogoFull(brand) : null
  const who = issuerView(issuer, brand, LANG, CONTACT.email)
  const shift = drawHeader(doc, pageW, margin, logoData, brand, who)
  drawBody(doc, invoice, margin, pageW, who, shift)
  const filename = `${L('pdfPrefix')}-${invoice.invoice_number}-${invoice.client_name?.replace(/\s+/g, '-')}.pdf`
  doc.save(filename)
}
