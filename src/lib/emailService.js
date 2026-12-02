import emailjs from '@emailjs/browser'
import { buildInvoiceEmail } from './emailTemplate'

const SERVICE_ID  = import.meta.env.VITE_EMAILJS_SERVICE_ID
const TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID
const PUBLIC_KEY  = import.meta.env.VITE_EMAILJS_PUBLIC_KEY

// The email itself (wording, layout, EN/FR) is built in emailTemplate.js.
export async function sendInvoiceEmail(invoice, opts = {}) {
  await emailjs.send(SERVICE_ID, TEMPLATE_ID, buildInvoiceEmail(invoice, opts), PUBLIC_KEY)
}
