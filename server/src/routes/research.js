// Deep research: POST /api/research { question }
// Multi-step: (1) search the web for the question, (2) search again with
// follow-up angles derived from the first results, (3) ask Gemini to write a
// cited report grounded in the sources. If Gemini is not configured, the
// route still returns the gathered sources with an honest note instead of a
// fake report.
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { searchWeb, formatSourcesForPrompt } = require('../lib/search');
const { chatCompletion } = require('../lib/gemini');
const { REPLY_STYLE } = require('../lib/replyStyle');

const router = express.Router();
router.use(requireAuth);

function dedupeSources(lists) {
  const seen = new Set();
  const out = [];
  for (const s of lists.flat()) {
    if (!s.url || seen.has(s.url)) continue;
    seen.add(s.url);
    out.push(s);
  }
  return out.slice(0, 10);
}

router.post('/', async (req, res, next) => {
  try {
    const question = String(req.body.question || '').trim();
    if (!question) return res.status(400).json({ error: 'empty_question', message: 'Please ask a research question.' });
    if (question.length > 2000) return res.status(400).json({ error: 'question_too_long', message: 'Question is too long (max 2,000 characters).' });

    // Step 1: broad search on the question itself.
    const first = await searchWeb(question, 5);

    // Step 2: follow-up searches from different angles.
    const angles = [
      `${question} latest news`,
      `${question} facts statistics`,
    ];
    const followups = [];
    for (const a of angles) followups.push(await searchWeb(a, 4));

    const sources = dedupeSources([first, ...followups]);

    if (!sources.length) {
      return res.status(502).json({
        error: 'research_no_sources',
        message: 'Web search returned no results for this question, so a cited report cannot be written. Please try rephrasing the question.',
        sources: [],
      });
    }

    // Step 3: write the cited report. Sources are the MAIN ground, not
    // the only one: the old "ONLY" wording made the model refuse whenever
    // the results were thin — the same refusal pattern fixed in chat.
    // Now it fills gaps from general knowledge and marks uncertainty.
    let report;
    let aiConfigured = true;
    try {
      report = await chatCompletion({
        prompt:
          `Write a thorough research report answering: "${question}"\n\n` +
          'Base the report mainly on the web results below. Cite sources inline like [1], [2] matching the numbered list. ' +
          'Structure it with a short summary, key findings, details, and a conclusion. ' +
          'If the sources disagree or are thin, say so honestly, then fill the gaps from your general knowledge and mark anything you are unsure about — do not refuse to write the report.\n\n' +
          'Web results:\n' + formatSourcesForPrompt(sources),
        systemInstruction: `You are Fulo.AI, a careful research assistant. You only state facts that come from the provided sources, and you always cite them. ${REPLY_STYLE}`,
      });
    } catch (err) {
      if (err.code === 'GEMINI_NOT_CONFIGURED') {
        aiConfigured = false;
        report = null;
      } else {
        throw err;
      }
    }

    res.json({
      question,
      report,
      sources,
      aiConfigured,
      note: aiConfigured
        ? undefined
        : 'The cited sources were gathered, but the written report needs the Gemini API key (GEMINI_API_KEY) — it is not set on this server yet.',
    });
  } catch (err) { next(err); }
});

module.exports = router;
