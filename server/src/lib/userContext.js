// Per-user context for the model: nickname, personality, language,
// custom instructions, stored memories and (when enabled) timezone.
// Built from the req.user row (snake_case DB columns; camelCase accepted
// too, so tests and other callers can pass either shape). Returns extra
// system-prompt lines, or '' when nothing applies. Temp chats call this
// with no memories and no timezone — they are never personalised from
// stored memory.
const PERSONALITY_LINES = {
  friendly: 'Be warm, encouraging and conversational.',
  professional: 'Be formal, precise and business-like.',
  concise: 'Be as brief as possible — short answers, no extra detail unless asked.',
  playful: 'Be playful and light-hearted, with gentle humour where it fits.',
};

const LANGUAGE_LINES = {
  en: 'Reply in English by default unless the user writes in another language.',
  hi: 'Reply in Hindi (Devanagari) by default unless the user writes in another language.',
  hinglish: 'Reply in Hinglish (Hindi in Roman script) by default unless the user writes in another language.',
};

function buildUserContext(user, memories, timezone) {
  if (!user) return '';
  const lines = [];

  const nickname = user.nickname || '';
  if (nickname) {
    lines.push(`The user's name is ${nickname}. Address them by this name when it feels natural.`);
  }

  const personality = user.personality || 'default';
  if (PERSONALITY_LINES[personality]) lines.push(PERSONALITY_LINES[personality]);

  const appLanguage = user.app_language ?? user.appLanguage ?? 'system';
  if (LANGUAGE_LINES[appLanguage]) lines.push(LANGUAGE_LINES[appLanguage]);

  const customInstructions = user.custom_instructions ?? user.customInstructions ?? '';
  if (customInstructions) {
    lines.push(`User's instructions for how you should reply: ${customInstructions}`);
  }

  const memoryEnabled = user.memory_enabled ?? user.memoryEnabled;
  if (memoryEnabled !== false && Array.isArray(memories) && memories.length) {
    const items = memories
      .map((m) => (typeof m === 'string' ? m : m && m.content))
      .filter((x) => typeof x === 'string' && x.trim());
    if (items.length) {
      lines.push('Things you remember about this user:\n' + items.map((x) => `- ${x}`).join('\n'));
    }
  }

  const locationEnabled = user.location_enabled ?? user.locationEnabled;
  if (timezone && locationEnabled) {
    lines.push(`The user's local timezone is ${timezone}. Use it for any time-sensitive answer.`);
  }

  return lines.join('\n');
}

// Memory auto-capture: "remember that X", "remember this X", "remember X"
// or "yaad rakhna X" at the start of the user's message. Returns the fact
// to store (prefix stripped, trimmed, max 500 chars) or null when the
// message is not a remember-request or nothing is left after the prefix.
const MEMORY_PREFIX_RE = /^(remember (that|this)|yaad rakhna|remember)\b\s*/i;

function extractMemoryFact(message) {
  const text = String(message || '').trim();
  if (!MEMORY_PREFIX_RE.test(text)) return null;
  const fact = text.replace(MEMORY_PREFIX_RE, '').trim().slice(0, 500);
  return fact || null;
}

module.exports = { buildUserContext, extractMemoryFact, MEMORY_PREFIX_RE };
