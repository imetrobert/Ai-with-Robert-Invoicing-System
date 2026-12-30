import { brandOf, CONTACT } from './brands'
import { issuerView, LEGACY_ISSUER } from './issuer'
import { t, langOf, fmtPct } from './i18n'
import { taxNumberText, invoiceTaxNumbers } from './taxNumbers'
import { escapeHtml, textToHtml } from './html'
import { amountPaid, balanceDue, isPartlyPaid } from './payments'
import { savingsOf } from './savings'
import { formatCAD, formatDate, getProvinceTaxLabel, getProvinceTaxRate, utcToETDateStr } from './invoiceUtils'

// Builds the invoice / reminder / paid email (subject + HTML) as EmailJS template parameters.
// Used by the app (emailService.js).
export function buildInvoiceEmail(invoice, opts = {}) {
  const reminder = !!opts.reminder && invoice.status !== 'paid'
  const isPaid   = invoice.status === 'paid'
  const services = Array.isArray(invoice.services) ? invoice.services : []
  const lang     = langOf(invoice)
  const L        = (k, v) => t(lang, k, v)
  const money    = v => formatCAD(v, lang)
  const taxLabel = getProvinceTaxLabel(invoice.province, lang)
  const taxRate  = getProvinceTaxRate(invoice.province)

  // Use pre-calculated totals stored on the invoice record
  const subtotal       = invoice.subtotal        ?? 0
  const discountAmount = invoice.discount_amount  ?? 0
  const gstAmount      = invoice.gst_amount       ?? 0
  const total          = invoice.total            ?? 0
  const partly         = isPartlyPaid(invoice)
  const owing          = partly ? balanceDue(invoice) : total

  const brand = brandOf(invoice)
  const who = issuerView(opts.issuer || invoice.issuer || LEGACY_ISSUER, brand, lang, CONTACT.email)
  const attn = escapeHtml(invoice.client_name)
  const companyLine = invoice.client_company ? `${escapeHtml(invoice.client_company)}<br>` : ''
  const publicUrl = `https://invoices.aiwithrobert.com/#/invoice/public/${invoice.view_token}`

  const greeting = `${L('dear')} <strong>${attn}</strong>,<br>${companyLine}<br>
${L('trust', { brand: escapeHtml(who.name) })}<br>
${reminder
    ? `${L('reminderIntro')} <strong>${formatDate(invoice.service_date, lang)}</strong>, ${invoice.due_date ? `${L('reminderDue')} <strong>${formatDate(invoice.due_date, lang)}</strong>.` : L('reminderUnpaid')}<br>${L('reminderIgnore')}`
    : `${L('pleaseFind')} <strong>${formatDate(invoice.service_date, lang)}</strong>.`}`

  const statusBanner = isPaid
    ? `<div style="margin:24px 0;padding:18px 24px;background:#dcfce7;border:2px solid #16a34a;border-radius:10px;text-align:center;">
        <span style="font-size:22px;font-weight:800;color:#16a34a;letter-spacing:1px;">${L('paymentReceived')}</span>
       </div>`
    : `<div style="margin:24px 0;padding:18px 24px;background:#fef9c3;border:2px solid #ca8a04;border-radius:10px;text-align:center;">
        <span style="font-size:22px;font-weight:800;color:#ca8a04;letter-spacing:1px;">${L(reminder && invoice.due_date && invoice.due_date < new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }) ? 'amountOverdue' : 'amountPending')} ${money(owing)}</span>
       </div>`

  const itemRows = services.map(svc => {
    const isWorkshop = svc.service_id === 'group-workshop'
    const qty = isWorkshop
      ? L('workshopQty', { p: svc.people || 1, s: svc.quantity || 1 })
      : String(svc.quantity || 1)
    const amount = isWorkshop
      ? (svc.people || 1) * (svc.quantity || 1) * (svc.rate || 0)
      : (svc.quantity || 1) * (svc.rate || 0)
    const s = savingsOf(svc)
    const saving = s ? `
    <tr>
      <td colspan="5" style="padding:0 12px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;color:#15803d;">${L('savingsNote', { regular: money(s.regular), rate: money(s.charged), saved: money(s.saved) })}</td>
    </tr>` : ''
    return `
    <tr>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">${escapeHtml(svc.service_name)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">${textToHtml(svc.description)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">${qty}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;">${money(svc.rate || 0)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${money(amount)}</td>
    </tr>${saving}`
  }).join('')

  const discountRow = discountAmount > 0 ? `
    <tr>
      <td colspan="4" style="padding:8px 12px;text-align:right;color:#64748b;font-size:13px;">
        ${L('discount')}${invoice.discount_type === 'percent' ? ` (${fmtPct(invoice.discount_value, lang)})` : ''}
      </td>
      <td style="padding:8px 12px;text-align:right;color:#dc2626;">-${money(discountAmount)}</td>
    </tr>` : ''

  const taxRow = invoice.gst_enabled ? `
    <tr>
      <td colspan="4" style="padding:8px 12px;text-align:right;color:#64748b;font-size:13px;">${taxLabel} (${fmtPct(taxRate, lang)})</td>
      <td style="padding:8px 12px;text-align:right;font-size:13px;">${money(gstAmount)}</td>
    </tr>` : ''

  // The flat banner image (safe in Gmail dark mode) shows the brand name and the shared address. A profile
  // whose name or email differs, and the hub (no logo), gets a text header instead.
  const useBanner = who.legacy || (!!brand.logo && who.name === brand.name && who.email === CONTACT.email)
  const header = useBanner
    ? `<img src="https://invoices.aiwithrobert.com/logos/email-${brand.id}-${lang}.png" width="600" alt="${brand.name} ${L('for_' + brand.id)} - ${CONTACT.email}" style="display:block;width:100%;max-width:600px;height:auto;border:0;">`
    : `<div style="background:${brand.navy};color:#ffffff;padding:24px 36px;text-align:center;line-height:1.5;border-bottom:4px solid ${brand.accent};"><div style="font-size:22px;font-weight:800;">${escapeHtml(who.name)}</div>${who.forLine ? `<div style="font-size:14px;color:${brand.accent};font-weight:700;">${who.forLine}</div>` : ''}<div style="font-size:13px;">${escapeHtml(who.email)}</div></div>`
  // Legal name, tagline, address, contact and NEQ of a profile, under the header.
  const identity = who.legacy ? '' : `
        <tr>
          <td style="padding:16px 36px 0;text-align:center;font-size:12px;color:#475569;line-height:1.7;">
            ${[...who.title, who.sub, who.tagline, who.address, [who.phone, who.website].filter(Boolean).join(' · '), who.ident]
              .filter(Boolean).map(x => `<div>${escapeHtml(x)}</div>`).join('')}
          </td>
        </tr>`
  const footerWho = who.legacy
    ? `${brand.name} · Côte Saint-Luc, QC · ${CONTACT.email}`
    : [who.name, who.address, who.email, who.neq, who.footerNote].filter(Boolean).map(escapeHtml).join('<br>')

  const html_body = `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">

        <!-- Header: flat image so Gmail dark mode can't recolour it (see scripts/build_email_banners.py) -->
        <tr>
          <td style="padding:0;line-height:0;font-size:0;">
            ${header}
          </td>
        </tr>
${identity}

        <!-- Greeting -->
        <tr>
          <td style="padding:32px 36px 8px;">
            <p style="margin:0;font-size:15px;color:#1e293b;line-height:1.7;">${greeting}</p>
            ${statusBanner}
          </td>
        </tr>

        <!-- Invoice Meta -->
        <tr>
          <td style="padding:0 36px 20px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="font-size:13px;color:#64748b;">${L('invoiceNo')}</td>
                <td style="font-size:13px;color:#1e293b;font-weight:600;text-align:right;">${invoice.invoice_number}</td>
              </tr>
              <tr>
                <td style="font-size:13px;color:#64748b;padding-top:4px;">${L('dateIssued')}</td>
                <td style="font-size:13px;color:#1e293b;text-align:right;padding-top:4px;">${formatDate(utcToETDateStr(invoice.created_at), lang)}</td>
              </tr>
              <tr>
                <td style="font-size:13px;color:#64748b;padding-top:4px;">${L('dateOfService')}</td>
                <td style="font-size:13px;color:#1e293b;text-align:right;padding-top:4px;">${formatDate(invoice.service_date, lang)}</td>
              </tr>
              ${invoice.due_date && !isPaid ? `<tr>
                <td style="font-size:13px;color:#64748b;padding-top:4px;">${L('dueDate')}</td>
                <td style="font-size:13px;color:#1e293b;text-align:right;padding-top:4px;">${formatDate(invoice.due_date, lang)}</td>
              </tr>` : ''}
            </table>
          </td>
        </tr>

        <!-- Items Table -->
        <tr>
          <td style="padding:0 36px 24px;">
            <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
              <thead>
                <tr style="background:#f8fafc;">
                  <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;">${L('service')}</th>
                  <th style="padding:10px 12px;text-align:left;font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;">${L('description')}</th>
                  <th style="padding:10px 12px;text-align:center;font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;">${L('qty')}</th>
                  <th style="padding:10px 12px;text-align:right;font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;">${L('rate')}</th>
                  <th style="padding:10px 12px;text-align:right;font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;">${L('amount')}</th>
                </tr>
              </thead>
              <tbody>
                ${itemRows}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="4" style="padding:8px 12px;text-align:right;color:#64748b;font-size:13px;">${L('subtotal')}</td>
                  <td style="padding:8px 12px;text-align:right;font-size:13px;">${money(subtotal)}</td>
                </tr>
                ${discountRow}
                ${taxRow}
                ${partly ? `<tr>
                  <td colspan="4" style="padding:8px 12px;text-align:right;color:#64748b;font-size:13px;">${L('invoiceTotal')}</td>
                  <td style="padding:8px 12px;text-align:right;font-size:13px;">${money(total)}</td>
                </tr>
                <tr>
                  <td colspan="4" style="padding:8px 12px;text-align:right;color:#64748b;font-size:13px;">${L('amountPaid')}</td>
                  <td style="padding:8px 12px;text-align:right;color:#16a34a;">-${money(amountPaid(invoice))}</td>
                </tr>` : ''}
                <tr style="background:#f8fafc;">
                  <td colspan="4" style="padding:12px;text-align:right;font-weight:700;font-size:15px;color:#1e293b;">${L(partly ? 'balanceDueCad' : 'totalDueCad')}</td>
                  <td style="padding:12px;text-align:right;font-weight:700;font-size:15px;color:${brand.accentText};">${money(owing)}</td>
                </tr>
              </tfoot>
            </table>
          </td>
        </tr>

        <!-- How to pay -->
        <tr>
          <td style="padding:0 36px 24px;text-align:right;font-size:13px;color:#1e293b;line-height:1.7;">
            <div style="font-weight:700;">${L('howToPay')}</div>
            <div>${L('payCheque')}</div>
            <div>${L('payEtransfer')}</div>
          </td>
        </tr>

        ${invoice.notes ? `
        <!-- Notes -->
        <tr>
          <td style="padding:0 36px 24px;">
            <div style="background:#f8fafc;border-left:3px solid ${brand.accent};border-radius:4px;padding:12px 16px;">
              <div style="font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;margin-bottom:4px;">${L('notes')}</div>
              <div style="font-size:13px;color:#1e293b;">${textToHtml(invoice.notes)}</div>
            </div>
          </td>
        </tr>` : ''}

        <!-- PDF Link -->
        <tr>
          <td style="padding:0 36px 32px;text-align:center;">
            <p style="margin:0 0 16px;font-size:14px;color:#64748b;">
              ${L('emailLinkPre')} <a href="${publicUrl}" style="color:${brand.accentText};font-weight:600;text-decoration:underline;">${L('emailLinkText')}</a>.
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#1e293b;padding:24px 36px;text-align:center;">
            <div style="font-size:13px;color:#94a3b8;">${footerWho}</div>
            ${taxNumberText(lang, invoiceTaxNumbers(invoice)) ? `<div style="font-size:12px;color:#94a3b8;margin-top:6px;">${taxNumberText(lang, invoiceTaxNumbers(invoice))}</div>` : ''}
            <div style="font-size:12px;color:#64748b;margin-top:6px;">© ${new Date().getFullYear()} ${escapeHtml(who.name)}. ${L('rights')}</div>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`

  const templateParams = {
    to_email:       invoice.client_email,
    to_name:        invoice.client_name,
    invoice_number: invoice.invoice_number,
    total:          money(owing),
    subject:        who.legacy
      ? L(reminder ? 'reminderSubject' : 'emailSubject', { num: invoice.invoice_number })
      : L(reminder ? 'reminderSubjectName' : 'emailSubjectName', { num: invoice.invoice_number, name: who.name }),
    html_body,
  }

  return templateParams
}
