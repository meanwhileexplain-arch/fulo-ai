// Shared Web Speech helpers — used by Voice mode and by "Read aloud".
// Everything is browser-native (SpeechRecognition + speechSynthesis); no
// server call, no key. Functions are pure where possible so they can be
// unit-tested in Node; anything touching `window` is guarded.

export const recognitionSupported = () =>
  typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition)

export const speechSupported = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window

export function createRecognizer(lang = 'en-IN') {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR) return null
  const rec = new SR()
  rec.lang = lang
  rec.continuous = true
  rec.interimResults = true
  return rec
}

// Strip markdown/formatting so spoken text sounds natural.
export function stripMarkdownForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/[*_~`#>|]/g, '')
    .replace(/^[\s•\-–—]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Pull complete sentences (ending in . ! ? …) off the front of `text`.
// The incomplete tail is returned as `rest` and stays buffered.
export function extractCompleteSentences(text) {
  const clean = String(text || '')
  const re = /[^.!?…]+[.!?…]+["')\]]*/g
  const sentences = []
  let lastIndex = 0
  let m
  while ((m = re.exec(clean)) !== null) {
    sentences.push(m[0].trim())
    lastIndex = re.lastIndex
  }
  return { sentences, rest: clean.slice(lastIndex) }
}

export function splitSentences(text) {
  const clean = stripMarkdownForSpeech(text)
  if (!clean) return []
  const { sentences, rest } = extractCompleteSentences(clean)
  if (rest.trim()) sentences.push(rest.trim())
  return sentences
}

// Speak one finished piece of text (sentence queue). Returns a controller
// with cancel(). Used by "Read aloud".
export function speakText(text, { onStart, onEnd } = {}) {
  if (!speechSupported()) return null
  const sentences = splitSentences(text)
  if (!sentences.length) return null
  const synth = window.speechSynthesis
  let cancelled = false
  let idx = 0
  const pickVoice = () => {
    const voices = synth.getVoices() || []
    return (
      voices.find((v) => /Google US English/i.test(v.name)) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) ||
      null
    )
  }
  const speakNext = () => {
    if (cancelled) return
    if (idx >= sentences.length) {
      onEnd && onEnd()
      return
    }
    const u = new SpeechSynthesisUtterance(sentences[idx])
    u.lang = 'en-US'
    const v = pickVoice()
    if (v) u.voice = v
    u.onstart = () => idx === 0 && onStart && onStart()
    u.onend = () => {
      idx++
      speakNext()
    }
    u.onerror = () => {
      idx++
      speakNext()
    }
    synth.speak(u)
  }
  speakNext()
  return { cancel: () => { cancelled = true; synth.cancel() } }
}

// Live speaker for streamed replies: push() feeds text as tokens arrive and
// each finished sentence is spoken as soon as it is complete; finish()
// speaks the remainder and then calls onDone. onSpeakingChange fires
// true/false as speech starts and stops. If speech synthesis is not
// available, this is a no-op speaker (push/finish do nothing, onDone fires).
export function createLiveSpeaker({ onSpeakingChange, onDone } = {}) {
  if (!speechSupported()) {
    return {
      push() {},
      finish() {
        onDone && onDone()
      },
      cancel() {},
      get speaking() {
        return false
      },
    }
  }
  const synth = window.speechSynthesis
  let buffer = ''
  let queue = []
  let busy = false
  let finished = false
  let stopped = false
  let speaking = false
  let doneFired = false

  const setSpeaking = (v) => {
    if (speaking !== v) {
      speaking = v
      onSpeakingChange && onSpeakingChange(v)
    }
  }
  const pickVoice = () => {
    const voices = (synth && synth.getVoices()) || []
    return (
      voices.find((v) => /Google US English/i.test(v.name)) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en')) ||
      null
    )
  }
  const pump = () => {
    if (stopped || busy) return
    const next = queue.shift()
    if (!next) {
      setSpeaking(false)
      if (finished && !doneFired) {
        doneFired = true
        onDone && onDone()
      }
      return
    }
    busy = true
    setSpeaking(true)
    const u = new SpeechSynthesisUtterance(next)
    u.lang = 'en-US'
    const v = pickVoice()
    if (v) u.voice = v
    const done = () => {
      busy = false
      pump()
    }
    u.onend = done
    u.onerror = done
    synth.speak(u)
  }
  const flushBuffer = (final) => {
    const clean = stripMarkdownForSpeech(buffer)
    buffer = ''
    if (!clean) return
    if (final) {
      const { sentences, rest } = extractCompleteSentences(clean)
      queue.push(...sentences)
      if (rest.trim()) queue.push(rest.trim())
    } else {
      const { sentences, rest } = extractCompleteSentences(clean)
      queue.push(...sentences)
      buffer = rest
    }
    pump()
  }

  return {
    push(text) {
      if (stopped) return
      buffer += text || ''
      flushBuffer(false)
    },
    finish() {
      if (stopped) return
      finished = true
      flushBuffer(true)
    },
    cancel() {
      stopped = true
      queue = []
      buffer = ''
      try {
        synth.cancel()
      } catch {}
      busy = false
      setSpeaking(false)
    },
    get speaking() {
      return speaking
    },
  }
}
