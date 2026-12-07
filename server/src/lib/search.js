// Web search for news / trends / current events.
// Strategy: Bing HTML results first (works from server-side fetch —
// DuckDuckGo's HTML endpoint serves a bot-check page to fetch clients, so it
// is only a fallback). Either way the caller gets [{title, url, snippet}]
// and can cite them. If search fails, it returns [] and the chat route says
// so honestly instead of inventing facts.
const config = require('../config');

// Rough heuristic: does this message ask about something current?
// Anything time-sensitive must be grounded in a live web search, or the
// model answers from stale memory — a wrong date, score or price. The
// list is deliberately broad for current-affairs wording; ordinary
// how-to and explanation questions still skip the search.
const NEWS_HINTS = [
  'news', 'today', 'latest', 'trending', 'happened', 'accident', 'breaking',
  'current', 'update', 'election', 'weather', 'score', 'match', 'stock',
  'price of', 'who won', 'what happened', 'this week', 'this month', '2026',
  '2027', 'yesterday', 'tomorrow', 'live', 'who is the', 'prime minister',
  'president of', 'chief minister', 'breaking news', 'match result',
  'gold price', 'gold rate', 'petrol price', 'petrol', 'diesel', 'ipl',
  'cricket', 'football', 'budget', 'vs ', 'when did', 'when will',
  'how much is', 'what is the price', 'exchange rate', 'bitcoin',
  'share price', 'stock price', 'live score', 'weather in',
];

function looksLikeNewsQuery(text) {
  const lower = String(text || '').toLowerCase();
  return NEWS_HINTS.some((h) => lower.includes(h));
}

async function searchBing(query, maxResults = 5) {
  const url = 'https://www.bing.com/search?q=' + encodeURIComponent(query) + '&count=10';
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  return parseBing(html, maxResults);
}

function parseBing(html, maxResults) {
  const results = [];
  const blocks = [...html.matchAll(/<li class="b_algo"[^>]*>([\s\S]*?)<\/li>/g)];
  for (const b of blocks) {
    if (results.length >= maxResults) break;
    const inner = b[1];
    const h2 = inner.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const cite = inner.match(/<cite[^>]*>([\s\S]*?)<\/cite>/);
    const snip = inner.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    if (!h2) continue;
    // <cite> holds the real destination URL; the h2 href is a Bing redirect.
    let dest = cite ? cite[1].replace(/<[^>]+>/g, '').trim().split(' › ')[0].trim() : '';
    if (!/^https?:\/\//i.test(dest)) {
      dest = h2[1].replace(/&amp;/g, '&');
      if (dest.startsWith('//')) dest = 'https:' + dest;
    }
    const title = h2[2].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    const snippet = snip
      ? snip[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&#0?18[35];/g, ' ').trim()
      : '';
    if (title && dest) results.push({ title, url: dest, snippet });
  }
  return results;
}

async function searchWeb(query, maxResults = 5) {
  try {
    // Primary: Bing HTML results (works from server-side fetch).
    const bing = await searchBing(query, maxResults);
    if (bing.length) return bing;
    // Fallback: DuckDuckGo HTML (often serves a bot-check page to fetch
    // clients, so this is best-effort only).
    const url = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query);
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const results = [];
    // Each result block: <a class="result__a" href="...">Title</a> ... <a class="result__snippet">...
    const linkRe = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs;
    const snipRe = /<a[^>]*class="result__snippet"[^>]*>(.*?)<\/a>/gs;
    const titles = [...html.matchAll(linkRe)].map((m) => ({
      url: m[1].replace(/&amp;/g, '&'),
      title: m[2].replace(/<[^>]+>/g, '').trim(),
    }));
    const snippets = [...html.matchAll(snipRe)].map((m) =>
      m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim()
    );
    for (let i = 0; i < titles.length && results.length < maxResults; i++) {
      // DuckDuckGo wraps outbound links in /l/?uddg=... — unwrap when possible.
      let href = titles[i].url;
      const uddg = href.match(/uddg=([^&]+)/);
      if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { /* keep wrapped */ } }
      if (href.startsWith('//')) href = 'https:' + href;
      results.push({ title: titles[i].title, url: href, snippet: snippets[i] || '' });
    }
    return results;
  } catch (err) {
    console.error('[search] web search failed:', err.message);
    return [];
  }
}

function formatSourcesForPrompt(sources) {
  if (!sources.length) return '';
  return sources
    .map((s, i) => `[${i + 1}] ${s.title} — ${s.snippet} (${s.url})`)
    .join('\n');
}

// The extra instruction appended to a news / current-event question.
// The web results are the MAIN source and must be cited — but they are
// not the ONLY source. The old wording ("Use ONLY these web results… if
// the results do not cover the question, say so instead of guessing")
// made the model refuse to answer whenever Bing returned thin or
// off-topic results, so news questions got a refusal instead of an
// answer. Now it answers from general knowledge when the results fall
// short, and says plainly what it is unsure about.
function buildSearchContext(sources) {
  if (!sources || !sources.length) return '';
  return '\n\nUse these web results as your main source for current events, and cite them by number. If the results do not cover the question, say so briefly, then answer from your general knowledge and mark anything you are unsure about — do not refuse to answer.\nWeb results:\n' + formatSourcesForPrompt(sources);
}

// Image thumbnails for visual answers: Bing image search HTML carries
// each result as "murl":"<direct image url>". Parse those out — no
// API key needed. Returns up to maxResults direct http(s) image URLs,
// deduped. On any failure returns [] — the caller sends sources without
// images instead of failing the chat.
function parseBingImages(html, maxResults = 3) {
  const results = [];
  const seen = new Set();
  const re = /"murl":"([^"]+)"/g;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    if (results.length >= maxResults) break;
    let url = m[1]
      .replace(/\\\//g, '/')
      .replace(/\\u0026/g, '&')
      .replace(/&amp;/g, '&');
    if (!/^https?:\/\//i.test(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    results.push(url);
  }
  return results;
}

async function searchImages(query, maxResults = 3) {
  try {
    const url = 'https://www.bing.com/images/search?q=' + encodeURIComponent(query);
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    return parseBingImages(html, maxResults);
  } catch (err) {
    console.error('[search] image search failed:', err.message);
    return [];
  }
}

module.exports = { looksLikeNewsQuery, searchWeb, formatSourcesForPrompt, buildSearchContext, searchImages, parseBingImages };
