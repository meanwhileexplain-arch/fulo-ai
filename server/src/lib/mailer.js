// Sends the OTP email through the Gmail API using OAuth2.
// Credentials come only from env vars (see server/README.md). If Gmail is not
// configured, sendOtp() returns { ok:false, reason:'email_not_configured' } and
// the caller reports that honestly — it never leaks the code as a workaround.
const { google } = require('googleapis');
const config = require('../config');

function getGmailClient() {
  if (!config.gmailConfigured) return null;
  const oauth2 = new google.auth.OAuth2(
    config.gmail.clientId,
    config.gmail.clientSecret
  );
  oauth2.setCredentials({ refresh_token: config.gmail.refreshToken });
  return google.gmail({ version: 'v1', auth: oauth2 });
}

async function sendOtpEmail(to, code) {
  const gmail = getGmailClient();
  if (!gmail) return { ok: false, reason: 'email_not_configured' };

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

  // Gmail API expects a base64url-encoded RFC 2822 message.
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
    console.error('[mail] Gmail send failed:', err.message);
    return { ok: false, reason: 'email_send_failed' };
  }
}

module.exports = { sendOtpEmail };
