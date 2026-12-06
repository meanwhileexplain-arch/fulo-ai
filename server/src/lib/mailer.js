// Sends the OTP email through the Gmail API over HTTPS.
// Gmail SMTP is blocked from Render's free tier (outbound port 465 is
// dropped), so SMTP is NOT used here at all — no nodemailer, no app
// password. Sending needs three env vars (see server/README.md):
//   GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN
// plus GMAIL_SENDER (the address OTPs are sent FROM, e.g.
// sores.altun@gmail.com — must be the account the refresh token
// belongs to). The refresh token is issued for the scope
// https://www.googleapis.com/auth/gmail.send.
// NOTE: the Google Cloud OAuth consent screen is in Testing mode, so a
// refresh token expires after 7 days; when it does, a new one has to be
// issued the same way and the GMAIL_REFRESH_TOKEN env var updated.
// If Gmail is not configured, sendOtpEmail() returns { ok:false,
// reason:'email_not_configured' } and the caller reports that honestly —
// it never leaks the code as a workaround.
const config = require('../config');

// Plain fetch (Node 20+ has global fetch) — no extra dependency.
// The Gmail API is plain HTTPS, so googleapis is not needed.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

// Whether the most recent send attempt failed. The health endpoint
// reports 'error' in that case so a dead token is visible without
// dashboard access; a successful send clears it again.
let lastSendFailed = false;

function getGmailApiStatus() {
  if (!config.gmailConfigured) return 'not_configured';
  return lastSendFailed ? 'error' : 'configured';
}

// Temporary diagnostic (2026-12-07): log ONLY the shape of the Gmail
// credentials — lengths and non-secret prefixes — so a bad stored value
// can be told apart from a bad request. NEVER log a full value.
// (clientId prefix = project number digits, public; secret prefix =
// "GOCS", the standard Google prefix; token prefix = "1//" + 1 char.)
function logCredentialShapes(tag) {
  const cid = config.gmail.clientId || '';
  const sec = config.gmail.clientSecret || '';
  const tok = config.gmail.refreshToken || '';
  console.log(`[mail] ${tag} cred shapes: clientId len=${cid.length} prefix=${cid.slice(0, 8)} | clientSecret len=${sec.length} prefix=${sec.slice(0, 4)} | refreshToken len=${tok.length} prefix=${tok.slice(0, 4)} | sender=${config.gmail.sender}`);
}

// Exchange the refresh token for a short-lived access token.
async function getAccessToken() {
  logCredentialShapes('token-exchange');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.gmail.clientId,
      client_secret: config.gmail.clientSecret,
      refresh_token: config.gmail.refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`token exchange failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
  }
  const data = await res.json();
  if (!data.access_token) throw new Error('token exchange returned no access token');
  return data.access_token;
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

  const raw = Buffer.from(
    `From: Fulo.AI <${config.gmail.sender}>\r\n` +
    `To: ${to}\r\n` +
    `Subject: ${subject}\r\n` +
    `Content-Type: text/plain; charset="UTF-8"\r\n\r\n` +
    body
  ).toString('base64url');

  try {
    const accessToken = await getAccessToken();
    const res = await fetch(SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Gmail API send failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    lastSendFailed = false;
    return { ok: true };
  } catch (err) {
    // Never log tokens: the error text only carries HTTP status + Google's
    // error message (e.g. invalid_grant when the refresh token expired).
    console.error('[mail] Gmail API send failed:', err.message);
    lastSendFailed = true;
    return { ok: false, reason: 'email_send_failed' };
  }
}

module.exports = { sendOtpEmail, getGmailApiStatus };
