// Health check — no auth required. Reports whether the server can reach the
// database and which providers are configured (names only, never key values).
const express = require('express');
const config = require('../config');
const { getPool } = require('../db');
const { getSmtpStatus } = require('../lib/mailer');

const router = express.Router();

router.get('/', async (req, res) => {
  let dbOk = false;
  let dbError = null;
  try {
    await getPool().query('SELECT 1');
    dbOk = true;
  } catch (err) {
    dbError = err.message;
  }

  res.json({
    status: dbOk ? 'ok' : 'degraded',
    service: 'fulo-ai-server',
    build: 'vite-deps-live',
    time: new Date().toISOString(),
    database: dbOk ? 'connected' : 'unavailable',
    ...(dbError ? { databaseError: dbError } : {}),
    providers: {
      gemini: config.geminiConfigured ? 'configured' : 'not_configured',
      gmail: config.gmailConfigured ? 'configured' : 'not_configured',
      // Whether outbound Gmail SMTP (port 465) is reachable from this host.
      // 'blocked' means the network drops it — OTP email cannot go out over
      // SMTP from here even though Gmail is configured.
      smtp: getSmtpStatus(),
      webSearch: 'available (Bing HTML, best-effort)',
    },
    limits: 'none — Fulo.AI is free and unlimited',
  });
});

module.exports = router;
