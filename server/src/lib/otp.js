// OTP helpers. The 6-digit code is generated with crypto, hashed with SHA-256,
// and only the hash is stored in the DB. The plain code is NEVER logged and
// NEVER returned in any API response — it only travels inside the email.
const crypto = require('crypto');
const config = require('../config');

function generateOtp() {
  // 6 digits, 100000–999999 (crypto.randomInt is uniform, no leading-zero issue).
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

function isValidEmail(email) {
  return typeof email === 'string' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

// Timing-safe comparison of two hex hashes.
function hashesEqual(a, b) {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

module.exports = { generateOtp, hashOtp, isValidEmail, hashesEqual, otpTtlMs: config.otp.ttlMs, otpMaxAttempts: config.otp.maxAttempts };
