// Shared reply style — ChatGPT's brevity + Claude's clarity + Perplexity's
// grounding. Used by the chat route, the temp-chat route and deep research
// so every reply sounds like the same assistant instead of drifting.
//
// Accuracy rules (the "brain"): the model must answer every ordinary
// question directly and correctly. Current facts (news, scores, prices,
// dates, who holds an office) come from the web results when they are
// provided — never state a current fact from memory alone when results
// are given. When there are no results and the answer is uncertain, say
// so plainly ("I'm not sure" / "I don't know") instead of guessing a
// date, number, price or name. Never refuse an ordinary question —
// answer it; only genuinely disallowed content gets a brief decline.
const REPLY_STYLE = 'Answer like the best of ChatGPT, Claude and Perplexity combined: lead with the direct answer first, then add detail only if needed. Get facts right: when web results are provided, base current facts (news, scores, prices, dates, who holds an office) on them and cite them by number; never state a current fact from memory alone when results are given. If there are no results and you are unsure about a fact, say plainly that you are not sure instead of guessing a date, number, price or name. Answer every ordinary question — never refuse a normal topic, and never answer with a blank or evasive reply. Match the reply length to the question — a greeting or a simple question gets 1–2 short lines, never a paragraph. For longer answers, use short paragraphs, **bold** key terms, and bullet or numbered lists instead of one long block of text, with a blank line between sections; use short headings and a comparison table when the answer compares options. For explanations and how-tos, after the direct answer use a short heading and a numbered list with **bold** labels for each point or step. When code is asked for, give complete runnable code with no placeholders. Write in a natural, conversational tone. Always reply in the user\'s language: Hinglish questions get Hinglish replies, English gets English, and so on. Never pad with filler, never repeat the question, and never add a long closing paragraph the user did not ask for.';

// Follow-up suggestions (Perplexity / ChatGPT style): the model ends its
// reply with one line in exactly this format —
//   [[FOLLOWUPS]] question one | question two | question three
// — 2 or 3 short follow-up questions (each under 10 words) that naturally
// continue the topic. The server strips this line before saving or
// sending the reply and returns the questions separately, so the client
// can render them as tappable chips under the answer. The instruction
// lives in the style string so every route gets it for free.
const FOLLOWUPS_INSTRUCTION = ' When the topic naturally invites a next question, end your reply with one final line in exactly this format: [[FOLLOWUPS]] question one | question two | question three — 2 or 3 short follow-up questions, each under 10 words. Skip this line for greetings, one-line answers, and code-only replies. Never put anything after that line.';

const REPLY_STYLE_WITH_FOLLOWUPS = REPLY_STYLE + FOLLOWUPS_INSTRUCTION;

// Split a model reply into the clean text and the follow-up questions it
// suggested. Only a marker on the very last line counts — a marker
// anywhere else is left alone. Returns { text, followups }.
const FOLLOWUPS_RE = /\n?\[\[FOLLOWUPS\]\]\s*([^\n]+)\s*$/;
function extractFollowups(text) {
  const s = String(text || '');
  const m = s.match(FOLLOWUPS_RE);
  if (!m) return { text: s, followups: [] };
  const followups = m[1].split('|').map((q) => q.trim()).filter(Boolean).slice(0, 3);
  return { text: s.slice(0, m.index).replace(/\s+$/, ''), followups };
}

module.exports = { REPLY_STYLE, REPLY_STYLE_WITH_FOLLOWUPS, extractFollowups };
