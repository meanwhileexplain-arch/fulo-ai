// Sends the OTP email through Gmail.
// Two ways to connect (env vars, see server/README.md):
//   1. App password (SIMPLE — no Google Cloud project, no card): set
//      GMAIL_SENDER + GMAIL_APP_PASSWORD. The app password is made at
//      myaccount.google.com/apppasswords after turning on 2-Step
//      Verification for that Gmail account. It sends via Gmail SMTP.
//   2. OAuth2 (older path): GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET +
//      GMAIL_REFRESH_TOKEN + GMAIL_SENDER, via the Gmail API.
// If Gmail is not configured, sendOtp() returns { ok:false,
// reason:'email_not_configured' } and the caller reports that honestly —
// it never leaks the code as a workaround.
const nodemailer = require('nodemailer');
const net = require('net');
const { google } = require('googleapis');
const config = require('../config');

function getSmtpTransport() {
  if (!config.gmail.appPassword || !config.gmail.sender) return null;
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: config.gmail.sender, pass: config.gmail.appPassword },
    // Render's free tier appears to drop outbound SMTP (port 465): without
    // timeouts a blocked connect hangs for nodemailer's 2-minute default
    // and the OTP request never answers. Fail fast instead so the caller
    // can report an honest error.
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

// One-shot TCP probe of Gmail SMTP, run once at boot: reports whether
// outbound port 465 is reachable from this host at all. Cached; the
// health endpoint exposes it so a blocked SMTP path is visible without
// dashboard access. 'unknown' until the probe finishes.
let smtpStatus = 'unknown';
let smtpProbed = false;
function probeSmtp() {
  if (smtpProbed) return;
  smtpProbed = true;
  const socket = net.connect({ host: 'smtp.gmail.com', port: 465, timeout: 5000 });
  socket.once('connect', () => { smtpStatus = 'reachable'; socket.destroy(); });
  socket.once('timeout', () => { smtpStatus = 'blocked'; socket.destroy(); });
  socket.once('error', () => { smtpStatus = 'blocked'; socket.destroy(); });
}
function getSmtpStatus() { return smtpStatus; }

function getGmailApiClient() {
  if (!config.gmail.clientId || !config.gmail.clientSecret || !config.gmail.refreshToken) return null;
  const oauth2 = new google.auth.OAuth2(
    config.gmail.clientId,
    config.gmail.clientSecret
  );
  oauth2.setCredentials({ refresh_token: config.gmail.refreshToken });
  return google.gmail({ version: 'v1', auth: oauth2 });
}

async function sendOtpEmail(to, code) {
  if (!config.gmailConfigured) return { ok: false, reason: 'email_not_configured' };

  const subject = 'Your Fulo.AI verification code';
  const body = [
    'Hello,',
    '',
    'Your Fulo.AI verification code is:',
    '',
    `  ${code}`,
    '',
    'This code expires in 10 minutes. If you did not request it, you can ignore this email.',
    '',
    '— Fulo.AI',
  ].join('\n');

  // Preferred path: Gmail SMTP with an app password.
  const smtp = getSmtpTransport();
  if (smtp) {
    try {
      await smtp.sendMail({ from: `Fulo.AI <${config.gmail.sender}>`, to, subject, text: body });
      return { ok: true };
    } catch (err) {
      console.error('[mail] Gmail SMTP send failed:', err.message);
      return { ok: false, reason: 'email_send_failed' };
    }
  }

  // Fallback path: Gmail API with OAuth2.
  const gmail = getGmailApiClient();
  if (!gmail) return { ok: false, reason: 'email_not_configured' };
  const raw = Buffer.from(
    `From: Fulo.AI <${config.gmail.sender}>\r\n` +
    `To: ${to}\r\n` +
    `Subject: ${subject}\r\n` +
    `Content-Type: text/plain; charset="UTF-8"\r\n\r\n` +
    body
  ).toString('base64url');

  try {
    await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
    return { ok: true };
  } catch (err) {
    console.error('[mail] Gmail API send failed:', err.message);
    return { ok: false, reason: 'email_send_failed' };
  }
}

module.exports = { sendOtpEmail, probeSmtp, getSmtpStatus };
