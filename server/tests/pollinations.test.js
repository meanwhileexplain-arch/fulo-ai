// Pollinations fallback tests (server/tests/pollinations.test.js).
// Unit tests use a stubbed fetch — no network, no rate-limit burn.
// The live test runs ONLY with POLLINATIONS_LIVE_TEST=1 (one real
// request; the anonymous tier allows ~1 new image per 45s per IP).
// Run: node --test server/tests/pollinations.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sizesForAspect,
  buildPollinationsUrl,
  fetchPollinationsImage,
  generateImageWithFallback,
} = require('../src/lib/pollinations');

const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const okRes = (overrides = {}) => ({
  status: 200,
  ok: true,
  headers: { get: (n) => (n.toLowerCase() === 'content-type' ? 'image/jpeg' : null) },
  arrayBuffer: async () => fakeJpeg,
  ...overrides,
})

test('aspect ratios map to the right requested sizes', () => {
  assert.deepEqual(sizesForAspect('1:1'), { width: 1024, height: 1024 })
  assert.deepEqual(sizesForAspect('9:16'), { width: 1080, height: 1920 })
  assert.deepEqual(sizesForAspect('16:9'), { width: 1280, height: 720 })
  assert.deepEqual(sizesForAspect('3:2'), { width: 1152, height: 768 })
  assert.deepEqual(sizesForAspect('3:4'), { width: 768, height: 1024 })
  assert.deepEqual(sizesForAspect('weird'), { width: 1024, height: 1024 })
  assert.deepEqual(sizesForAspect(undefined), { width: 1024, height: 1024 })
})

test('Pollinations URL is encoded and carries model=flux + nologo', () => {
  const url = buildPollinationsUrl('a red car & a dog', '9:16', 42)
  assert.ok(url.startsWith('https://image.pollinations.ai/prompt/'), url)
  assert.ok(url.includes('a%20red%20car%20%26%20a%20dog'), url)
  assert.ok(url.includes('width=1080'), url)
  assert.ok(url.includes('height=1920'), url)
  assert.ok(url.includes('model=flux'), url)
  assert.ok(url.includes('seed=42'), url)
  assert.ok(url.includes('nologo=true'), url)
})

test('fetch returns base64 JPEG on 200', async () => {
  let seenUrl = ''
  const img = await fetchPollinationsImage({
    prompt: 'a cat',
    aspectRatio: '1:1',
    seed: 7,
    fetchFn: async (url) => { seenUrl = url; return okRes() },
  })
  assert.equal(img.mimeType, 'image/jpeg')
  assert.equal(img.base64, fakeJpeg.toString('base64'))
  assert.ok(seenUrl.includes('seed=7'), seenUrl)
})

test('402 rate limit becomes POLLINATIONS_BUSY with retryAfter', async () => {
  await assert.rejects(
    fetchPollinationsImage({
      prompt: 'a cat',
      fetchFn: async () => ({ status: 402, ok: false, headers: { get: (n) => (n.toLowerCase() === 'retry-after' ? '15' : null) }, arrayBuffer: async () => Buffer.from('{}') }),
    }),
    (e) => e.code === 'POLLINATIONS_BUSY' && e.retryAfter === 15
  )
  // No Retry-After header → default 45s.
  await assert.rejects(
    fetchPollinationsImage({
      prompt: 'a cat',
      fetchFn: async () => ({ status: 402, ok: false, headers: { get: () => null }, arrayBuffer: async () => Buffer.from('{}') }),
    }),
    (e) => e.code === 'POLLINATIONS_BUSY' && e.retryAfter === 45
  )
})

test('503 service limit becomes POLLINATIONS_BUSY; other failures are errors', async () => {
  await assert.rejects(
    fetchPollinationsImage({ prompt: 'a cat', fetchFn: async () => ({ status: 503, ok: false, headers: { get: () => null }, arrayBuffer: async () => Buffer.from('{}') }) }),
    (e) => e.code === 'POLLINATIONS_BUSY' && e.retryAfter === 10
  )
  await assert.rejects(
    fetchPollinationsImage({ prompt: 'a cat', fetchFn: async () => ({ status: 500, ok: false, headers: { get: () => null }, arrayBuffer: async () => Buffer.from('{}') }) }),
    (e) => e.code === 'POLLINATIONS_ERROR'
  )
  await assert.rejects(
    fetchPollinationsImage({
      prompt: 'a cat',
      fetchFn: async () => okRes({ headers: { get: (n) => (n.toLowerCase() === 'content-type' ? 'application/json' : null) } }),
    }),
    (e) => e.code === 'POLLINATIONS_ERROR'
  )
  await assert.rejects(
    fetchPollinationsImage({ prompt: 'a cat', fetchFn: async () => { throw new Error('boom') } }),
    (e) => e.code === 'POLLINATIONS_ERROR'
  )
})

test('fallback: Gemini success never touches Pollinations', async () => {
  let fetched = false
  const origFetch = global.fetch
  global.fetch = async () => { fetched = true; return okRes() }
  try {
    const img = await generateImageWithFallback({
      prompt: 'a cat',
      aspectRatio: '1:1',
      primary: async () => ({ mimeType: 'image/png', base64: 'AAA' }),
    })
    assert.equal(img.provider, 'gemini')
    assert.equal(img.base64, 'AAA')
    assert.equal(fetched, false)
  } finally { global.fetch = origFetch }
})

test('fallback: Gemini quota failure returns a Pollinations image', async () => {
  const origFetch = global.fetch
  global.fetch = async () => okRes()
  try {
    const quotaErr = new Error('quota exceeded')
    quotaErr.code = 'IMAGE_QUOTA'
    const img = await generateImageWithFallback({
      prompt: 'a cat',
      aspectRatio: '9:16',
      primary: async () => { throw quotaErr },
    })
    assert.equal(img.provider, 'pollinations')
    assert.equal(img.mimeType, 'image/jpeg')
    assert.equal(img.base64, fakeJpeg.toString('base64'))
  } finally { global.fetch = origFetch }
})

test('fallback: both providers failing surfaces the busy error + original error', async () => {
  const origFetch = global.fetch
  global.fetch = async () => ({ status: 402, ok: false, headers: { get: () => null }, arrayBuffer: async () => Buffer.from('{}') })
  try {
    const quotaErr = new Error('quota exceeded')
    quotaErr.code = 'IMAGE_QUOTA'
    await assert.rejects(
      generateImageWithFallback({ prompt: 'a cat', aspectRatio: '1:1', primary: async () => { throw quotaErr } }),
      (e) => e.code === 'POLLINATIONS_BUSY' && e.primaryErr && e.primaryErr.code === 'IMAGE_QUOTA'
    )
  } finally { global.fetch = origFetch }
})

// Live check — only with POLLINATIONS_LIVE_TEST=1. One real request
// (fixed seed, so a repeat returns the cached image, not a new one).
test('live: Pollinations returns a real JPEG', { skip: process.env.POLLINATIONS_LIVE_TEST !== '1' }, async () => {
  const img = await fetchPollinationsImage({ prompt: 'A golden retriever puppy playing in a green park, sunset light', aspectRatio: '9:16', seed: 12345 })
  assert.equal(img.mimeType, 'image/jpeg')
  assert.ok(img.base64.length > 10000, 'image suspiciously small')
})
