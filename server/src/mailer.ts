import { Resend } from 'resend';
import { config } from './config.js';
import type { Email } from './emails.js';

const resend = config.mail.resendApiKey ? new Resend(config.mail.resendApiKey) : null;

export async function sendMail(to: string, { subject, text, html }: Email) {
  if (!resend) {
    // Without Resend, development prints the email instead; production must not silently drop it.
    if (config.isProd) throw Object.assign(new Error('Email delivery is not configured'), { statusCode: 503 });
    console.log(`\n[mail] To: ${to}\n[mail] Subject: ${subject}\n${text}\n`);
    return;
  }
  const { error } = await resend.emails.send({ from: config.mail.from, to, subject, text, html });
  if (error) throw Object.assign(new Error(`Could not send email: ${error.message}`), { statusCode: 502 });
}
