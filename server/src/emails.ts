/**
 * Transactional email templates. Email clients ignore <style> blocks and modern CSS, so everything
 * is table layout with inline styles, and every email also has a plain-text version.
 */
import { config } from './config.js';

export type Email = { subject: string; text: string; html: string };

const C = {
  page: '#e9e9e6',
  card: '#fbfbfa',
  line: '#dcdcd8',
  text: '#1c1b19',
  muted: '#5c5954',
  faint: '#8a8781',
  ink: '#1f1e1c',
  wash: '#f1f1ee',
};
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace";

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'there';

function layout({ preheader, eyebrow, title, body }: { preheader: string; eyebrow: string; title: string; body: string }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
  <tr><td align="center" style="padding:40px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
      <tr><td style="padding:0 4px 20px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="width:22px;height:22px;border:2px solid ${C.ink};border-radius:50%;text-align:center;vertical-align:middle;">
            <div style="width:8px;height:8px;margin:0 auto;border:2px solid ${C.ink};border-radius:50%;"></div>
          </td>
          <td style="padding-left:10px;font:600 20px/1 ${SERIF};color:${C.text};">Pingwell</td>
        </tr></table>
      </td></tr>
      <tr><td style="background:${C.card};border:1px solid ${C.line};border-top:3px solid ${C.ink};padding:36px 36px 32px;">
        <div style="font:600 11px/1 ${MONO};letter-spacing:2px;text-transform:uppercase;color:${C.faint};margin-bottom:14px;">${esc(eyebrow)}</div>
        <h1 style="margin:0 0 18px;font:600 26px/1.25 ${SERIF};color:${C.text};">${esc(title)}</h1>
        ${body}
      </td></tr>
      <tr><td style="padding:22px 4px 0;font:12px/1.6 ${SANS};color:${C.faint};">
        You're receiving this because of activity on your Pingwell account.<br>
        Pingwell · DM automation for Instagram, Messenger and Telegram<br>
        <a href="${esc(config.webUrl)}" style="color:${C.muted};text-decoration:underline;">${esc(config.webUrl.replace(/^https?:\/\//, ''))}</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const p = (html: string, extra = '') => `<p style="margin:0 0 16px;font:15px/1.65 ${SANS};color:${C.muted};${extra}">${html}</p>`;

/** The code as six separate boxes, easy to read and copy on a phone. */
function codeBlock(code: string) {
  const cells = code
    .split('')
    .map(
      (d) =>
        `<td style="width:44px;height:56px;background:${C.wash};border:1px solid ${C.line};text-align:center;vertical-align:middle;font:600 28px/1 ${MONO};color:${C.text};">${d}</td>`,
    )
    .join('<td style="width:6px;"></td>');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;"><tr>${cells}</tr></table>`;
}

function note(html: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;"><tr>
    <td style="border-top:1px solid ${C.line};padding-top:18px;font:13px/1.6 ${SANS};color:${C.faint};">${html}</td>
  </tr></table>`;
}

export function codeEmail(purpose: 'verify' | 'reset', name: string, code: string, ttlMinutes: number): Email {
  const verify = purpose === 'verify';
  const hi = `Hi ${firstName(name)},`;
  const ask = verify ? 'Enter this code in Pingwell to confirm your email address and finish creating your workspace.' : 'Enter this code in Pingwell to choose a new password.';
  const ignore = verify
    ? "If you didn't create a Pingwell account, you can ignore this email — nothing will happen."
    : "If you didn't ask to reset your password, you can ignore this email. Your password won't change.";

  return {
    subject: verify ? `${code} is your Pingwell verification code` : `${code} is your Pingwell password reset code`,
    text: `${hi}\n\n${ask}\n\n    ${code}\n\nThe code expires in ${ttlMinutes} minutes and can only be used once.\n\n${ignore}\n\n— Pingwell`,
    html: layout({
      preheader: `Your code is ${code}. It expires in ${ttlMinutes} minutes.`,
      eyebrow: verify ? 'Verify your email' : 'Password reset',
      title: verify ? 'Confirm your email address' : 'Reset your password',
      body: [
        p(esc(hi), `color:${C.text};`),
        p(esc(ask)),
        codeBlock(code),
        p(`This code expires in <strong style="color:${C.text};">${ttlMinutes} minutes</strong> and can only be used once. Never share it with anyone — Pingwell will never ask you for it.`),
        note(esc(ignore)),
      ].join('\n'),
    }),
  };
}

export function passwordChangedEmail(name: string, kind: 'changed' | 'set'): Email {
  const hi = `Hi ${firstName(name)},`;
  const what = `The password for your Pingwell account was just ${kind}.`;
  const resetUrl = `${config.webUrl}/login`;
  return {
    subject: `Your Pingwell password was ${kind}`,
    text: `${hi}\n\n${what} If that was you, there's nothing else to do.\n\nIf it wasn't you, reset your password now: ${resetUrl} (choose "Forgot password?").\n\n— Pingwell`,
    html: layout({
      preheader: `${what} If this wasn't you, reset it now.`,
      eyebrow: 'Security notice',
      title: `Your password was ${kind}`,
      body: [
        p(esc(hi), `color:${C.text};`),
        p(`${esc(what)} If that was you, there's nothing else to do.`),
        p(`<strong style="color:${C.text};">Wasn't you?</strong> Reset your password right away so nobody else can sign in.`),
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 24px;"><tr>
          <td style="background:${C.ink};"><a href="${esc(resetUrl)}" style="display:inline-block;padding:13px 22px;font:600 14px/1 ${SANS};color:#f2f2f0;text-decoration:none;">Reset password</a></td>
        </tr></table>`,
        note(`Sent ${esc(new Date().toUTCString())}.`),
      ].join('\n'),
    }),
  };
}
