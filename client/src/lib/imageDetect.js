// Pure helpers: does a chat message ask for a NEW image, or is it an
// edit follow-up to an image already in the chat? Used by App.jsx to
// route messages to the inline image flow instead of the text chat.
// No DOM, no React — unit-testable in Node.
const IMAGE_REQUEST_RE = /(generate|create|draw|design|paint|make|show me|give me)\b[^.]{0,50}\b(image|picture|photo|poster|logo|sticker|wallpaper|artwork|illustration|sketch|portrait|gif|sunset|sunrise|scene|landscape|sky|ocean|sea|mountain|city|flower|animal|dog|cat|bird|car|house|character|avatar|banner|thumbnail|cover|mandala|rangoli)\b|^(image|picture|photo) of\b|\bdraw (a|an|me|the|my)\b/i
const IMAGE_EDIT_RE = /^(make|change|edit|replace|remove|add|turn|convert|put|move|try|now)\b/i
const NOT_AN_EDIT_RE = /\b(plan|schedule|list|essay|story|code|poem|caption|email|letter|resume)\b/i
// "make a plan" / "write code" are text jobs even when a visual noun
// sneaks in ("make a city plan") — unless the message explicitly says
// image/picture/photo/poster/logo/sticker.
const NOT_A_REQUEST_RE = /\b(plan|schedule|list|essay|story|code|poem|caption|email|letter|resume|itinerary|budget|spreadsheet|table)\b/i
const EXPLICIT_IMAGE_RE = /\b(image|picture|photo|poster|logo|sticker|wallpaper|artwork|illustration|sketch|portrait|gif)\b/i

export function looksLikeImageRequest(text) {
  const t = String(text || '')
  if (!IMAGE_REQUEST_RE.test(t)) return false
  if (NOT_A_REQUEST_RE.test(t) && !EXPLICIT_IMAGE_RE.test(t)) return false
  return true
}

export function looksLikeImageEdit(text, hasImage) {
  const t = String(text || '')
  // An edit follow-up starts with a change verb and does NOT ask for a
  // new image explicitly ("make an image of…" is a fresh request, but
  // "make the sky more orange" is an edit of the last image).
  return !!hasImage && IMAGE_EDIT_RE.test(t) && !NOT_AN_EDIT_RE.test(t) && !EXPLICIT_IMAGE_RE.test(t)
}
