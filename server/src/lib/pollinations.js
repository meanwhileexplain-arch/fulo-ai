// Pollinations.ai legacy image endpoint — FREE fallback for image
// generation, no key, no signup, no card:
//   GET https://image.pollinations.ai/prompt/{prompt}?width=&height=
//       &model=flux&seed=&nologo=true  →  image/jpeg
//
// Verified live from this VM 2026-12-07:
//   1080x1920 requested (9:16) → HTTP 200 image/jpeg, 78,164 bytes,
//     4.9s, actual image 576x1024.
//   1024x1024 requested (1:1)  → HTTP 200 image/jpeg, 81,639 bytes,
//     4.3s, actual image 768x768.
//   A small "pollinations.ai" logo IS baked into the bottom-right corner
//   of both images, even with nologo=true — the fallback is honest about
//   that (the response carries a note the client shows).
//   Faster than ~1 new image per 45s per IP → HTTP 402 FREE_LIMIT
//   ("Retry after 15s" in the instance seen). Occasional HTTP 503
//   SERVICE_UNAVAILABLE ("Classic API is at its limit right now.
//   Retry after 10s") — a short wait + retry recovered.
// All Fulo.AI users share the Render server IP, so the 45s limit is
// SHARED. Never retry in a tight loop: a 402/503 becomes an honest
// "busy, try again in a few seconds" message, never a fake image.
//
// Provider order (routes/images.js): Gemini chain first (quality +
// same-face), Pollinations only when every Gemini image model fails.
// Same-face EDIT requests never use Pollinations (text-to-image only).
const POLLINATIONS_BASE = 'https://image.pollinations.ai/prompt'

// Requested sizes per aspect ratio. The anonymous tier downscales to
// its own caps (9:16 → 576x1024, 1:1 → 768x768, verified above), so
// requesting the full size is safe — the shape is what matters.
const POLLINATIONS_SIZES = {
  '1:1': { width: 1024, height: 1024 },
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1280, height: 720 },
  '3:2': { width: 1152, height: 768 },
  '3:4': { width: 768, height: 1024 },
}
const DEFAULT_SIZE = { width: 1024, height: 1024 }

function sizesForAspect(aspectRatio) {
  return POLLINATIONS_SIZES[aspectRatio] || DEFAULT_SIZE
}

function buildPollinationsUrl(prompt, aspectRatio, seed) {
  const { width, height } = sizesForAspect(aspectRatio)
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    model: 'flux',
    seed: String(seed == null ? Math.floor(Math.random() * 1000000000) : seed),
    nologo: 'true',
  })
  return `${POLLINATIONS_BASE}/${encodeURIComponent(prompt)}?${params.toString()}`
}

// One-line failure log: code + HTTP status + retry-after. Never logs the
// prompt, keys or image data — only the failure shape, so a later quota/busy
// incident is diagnosable from Render logs alone.
function logPollinationsError(err) {
  console.error(`[pollinations] error code=${err.code || 'unknown'} status=${err.status != null ? err.status : '-'} retryAfter=${err.retryAfter != null ? err.retryAfter : '-'}`)
}

// Fetch one image from Pollinations. Returns { mimeType, base64 }.
// Throws an error with code POLLINATIONS_BUSY (402 rate limit or 503
// service limit — retryAfter seconds when the service gives one) or
// POLLINATIONS_ERROR for anything else. Never returns a placeholder.
async function fetchPollinationsImage({ prompt, aspectRatio, seed, fetchFn } = {}) {
  const text = String(prompt || '').trim()
  if (!text) {
    const err = new Error('Empty prompt.')
    err.code = 'POLLINATIONS_ERROR'
    logPollinationsError(err)
    throw err
  }
  const doFetch = fetchFn || fetch
  const url = buildPollinationsUrl(text, aspectRatio, seed)
  console.log(`[pollinations] fetch start aspect=${aspectRatio || 'default'} promptLen=${text.length}`)
  let res
  try {
    res = await doFetch(url, { signal: AbortSignal.timeout(90000) })
  } catch (e) {
    const err = new Error('The free image service could not be reached.')
    err.code = 'POLLINATIONS_ERROR'
    err.cause = e
    logPollinationsError(err)
    throw err
  }
  const respContentType = (res.headers && res.headers.get && res.headers.get('content-type')) || ''
  console.log(`[pollinations] response status=${res.status} contentType=${respContentType || '-'}`)
  if (res.status === 402 || res.status === 503) {
    let retryAfter = res.status === 402 ? 45 : 10
    try {
      const h = res.headers && res.headers.get && res.headers.get('retry-after')
      if (h && Number(h) > 0) retryAfter = Number(h)
    } catch { /* keep the default */ }
    const err = new Error('The free image service is busy right now.')
    err.code = 'POLLINATIONS_BUSY'
    err.retryAfter = retryAfter
    err.status = res.status
    logPollinationsError(err)
    throw err
  }
  if (!res.ok) {
    const err = new Error(`The free image service failed (${res.status}).`)
    err.code = 'POLLINATIONS_ERROR'
    err.status = res.status
    logPollinationsError(err)
    throw err
  }
  const contentType = respContentType
  if (!/^image\//i.test(contentType)) {
    const err = new Error('The free image service did not return an image.')
    err.code = 'POLLINATIONS_ERROR'
    err.status = res.status
    logPollinationsError(err)
    throw err
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (!buf.length) {
    const err = new Error('The free image service returned an empty image.')
    err.code = 'POLLINATIONS_ERROR'
    err.status = res.status
    logPollinationsError(err)
    throw err
  }
  return { mimeType: 'image/jpeg', base64: buf.toString('base64') }
}

// Orchestration: try the primary (Gemini chain) first; on ANY primary
// failure, fall back to Pollinations once. Returns the image plus
// provider: 'gemini' | 'pollinations'. When both fail, the thrown error
// is the Pollinations one with .primaryErr attached, so the caller can
// still report the original Gemini error honestly.
async function generateImageWithFallback({ prompt, aspectRatio, primary }) {
  try {
    const img = await primary({ prompt, aspectRatio })
    console.log('[pollinations] outcome provider=gemini')
    return { ...img, provider: 'gemini' }
  } catch (primaryErr) {
    console.log(`[pollinations] primary failed code=${primaryErr.code || 'unknown'}, trying fallback`)
    let img
    try {
      img = await fetchPollinationsImage({ prompt, aspectRatio })
    } catch (polErr) {
      polErr.primaryErr = primaryErr
      console.error(`[pollinations] outcome both-failed primary=${primaryErr.code || 'unknown'} fallback=${polErr.code || 'unknown'}`)
      throw polErr
    }
    console.log('[pollinations] outcome provider=pollinations')
    return { ...img, provider: 'pollinations' }
  }
}

module.exports = {
  POLLINATIONS_SIZES,
  sizesForAspect,
  buildPollinationsUrl,
  fetchPollinationsImage,
  generateImageWithFallback,
}
