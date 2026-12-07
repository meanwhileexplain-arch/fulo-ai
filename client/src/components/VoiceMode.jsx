import React, { useEffect, useRef, useState } from 'react'
import {
  recognitionSupported,
  speechSupported,
  createRecognizer,
  createLiveSpeaker,
} from '../speech.js'

// Full-screen voice mode, like ChatGPT's voice screen: pure black,
// suggestion rows ("Create an image or sticker", "Write or edit"), and a
// bottom voice bar with an X to close, a live waveform, a stop button and
// a blue send arrow. It works end to end: speak -> transcribed -> sent as
// a chat message -> the streamed reply is read aloud, with the waveform
// animating while the AI speaks. Browser Web Speech API only; if the
// browser cannot do voice input, the screen says so honestly.
const BAR_COUNT = 32

export default function VoiceMode({ onExit, onSend, onGoImages, requireAuth }) {
  const [phase, setPhase] = useState('idle') // idle|listening|thinking|speaking|unsupported|blocked
  const [transcript, setTranscript] = useState('')
  const [userSaid, setUserSaid] = useState('')
  const [replyText, setReplyText] = useState('')
  const [notice, setNotice] = useState('')
  const [started, setStarted] = useState(false)
  const [speaking, setSpeaking] = useState(false)

  const recRef = useRef(null)
  const speakerRef = useRef(null)
  const wantListeningRef = useRef(false)
  const audioRef = useRef(null)
  const barsRef = useRef(null)
  const mountedRef = useRef(true)
  const turnInFlightRef = useRef(false)
  const phaseRef = useRef('idle')

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  const stopRecognition = () => {
    wantListeningRef.current = false
    try {
      recRef.current?.stop()
    } catch {}
    recRef.current = null
  }

  const stopAll = () => {
    turnInFlightRef.current = false
    stopRecognition()
    try {
      speakerRef.current?.cancel()
    } catch {}
    speakerRef.current = null
    setSpeaking(false)
  }

  const startListening = () => {
    if (!recognitionSupported() || turnInFlightRef.current) return
    // Voice input follows the device language (like the composer's
    // dictation), not a hardcoded locale.
    const rec = createRecognizer((typeof navigator !== 'undefined' && navigator.language) || 'en-IN')
    if (!rec) {
      setPhase('unsupported')
      return
    }
    recRef.current = rec
    wantListeningRef.current = true
    let finalText = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interim += r[0].transcript
      }
      setTranscript((finalText + interim).trim())
      if (finalText.trim()) {
        const text = finalText.trim()
        finalText = ''
        handleTurnRef.current(text)
      }
    }
    rec.onend = () => {
      recRef.current = null
      // Chrome ends recognition after a pause — restart so the
      // conversation stays hands-free.
      if (wantListeningRef.current && mountedRef.current && !turnInFlightRef.current) {
        try {
          startListening()
        } catch {}
      }
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        wantListeningRef.current = false
        setPhase('blocked')
        setNotice('Microphone access was blocked — allow the microphone in Chrome’s site settings, then try again.')
      } else if (e.error === 'network') {
        setNotice('Voice recognition hit a network error — check your connection and try again.')
      }
      // 'no-speech' and 'aborted' are normal; onend handles the restart.
    }
    try {
      rec.start()
      setPhase('listening')
    } catch {
      /* already started */
    }
  }

  const handleTurn = async (text) => {
    if (!text.trim() || turnInFlightRef.current) return
    if (requireAuth && !requireAuth()) return
    turnInFlightRef.current = true
    setStarted(true)
    setUserSaid(text.trim())
    setTranscript('')
    setReplyText('')
    setNotice('')
    stopRecognition()
    setPhase('thinking')
    speakerRef.current?.cancel()
    const speaker = createLiveSpeaker({
      onSpeakingChange: (v) => {
        setSpeaking(v)
        if (v) setPhase('speaking')
      },
      onDone: () => {
        if (!mountedRef.current) return
        // The reply finished playing — the turn is over, listen again.
        turnInFlightRef.current = false
        setPhase('listening')
        startListening()
      },
    })
    speakerRef.current = speaker
    let tokensSeen = false
    try {
      const reply = await onSend(text.trim(), {
        onToken: (t) => {
          tokensSeen = true
          setReplyText((prev) => prev + t)
          speaker.push(t)
        },
      })
      if (!tokensSeen && reply) {
        setReplyText(reply)
        speaker.push(reply)
      }
      speaker.finish()
    } catch (e) {
      speaker.cancel()
      setNotice('The reply failed — please try again.')
      turnInFlightRef.current = false
      setPhase('listening')
      startListening()
    }
  }
  const handleTurnRef = useRef(handleTurn)
  handleTurnRef.current = handleTurn

  const sendTranscript = () => {
    if (transcript.trim()) handleTurn(transcript.trim())
  }

  const stopSpeaking = () => {
    stopAll()
    setPhase('idle')
  }

  const exit = () => {
    stopAll()
    const a = audioRef.current
    if (a) {
      try {
        a.stream.getTracks().forEach((t) => t.stop())
      } catch {}
      try {
        a.ctx.close()
      } catch {}
      audioRef.current = null
    }
    onExit()
  }

  // Mic levels for a live waveform (Web Audio analyser). If the mic
  // stream cannot be opened, the waveform falls back to a synthetic
  // animation — recognition still works through its own mic path.
  const setupAnalyser = async () => {
    if (audioRef.current) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const Ctx = window.AudioContext || window.webkitAudioContext
      const ctx = new Ctx()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      audioRef.current = { ctx, stream, analyser }
    } catch {
      /* analyser unavailable — synthetic waveform */
    }
  }

  useEffect(() => {
    mountedRef.current = true
    if (!recognitionSupported()) {
      setPhase('unsupported')
      return undefined
    }
    if (!speechSupported()) {
      setNotice('Read aloud is not supported in this browser — replies will show as text.')
    }
    setupAnalyser().finally(() => {
      if (mountedRef.current) startListening()
    })
    return () => {
      mountedRef.current = false
      stopAll()
      const a = audioRef.current
      if (a) {
        try {
          a.stream.getTracks().forEach((t) => t.stop())
        } catch {}
        try {
          a.ctx.close()
        } catch {}
        audioRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Waveform animation: live mic level while listening, a speaking
  // pattern while the AI talks, gentle idle bars otherwise. Heights are
  // written straight to the DOM so the animation never re-renders React.
  useEffect(() => {
    let raf
    const data = new Uint8Array(128)
    const tick = () => {
      const bars = barsRef.current?.children
      if (bars && bars.length) {
        let level = 0.08
        const an = audioRef.current?.analyser
        const p = phaseRef.current
        if (an && p === 'listening') {
          an.getByteTimeDomainData(data)
          let sum = 0
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128
            sum += v * v
          }
          level = Math.min(1, Math.sqrt(sum / data.length) * 4)
          if (level < 0.12) level = 0.12 + 0.08 * Math.abs(Math.sin(Date.now() / 240))
        } else if (p === 'speaking') {
          level = 0.45 + 0.3 * Math.sin(Date.now() / 180)
        } else if (p === 'listening') {
          level = 0.22 + 0.16 * Math.sin(Date.now() / 240)
        } else {
          level = 0.1 + 0.05 * Math.sin(Date.now() / 500)
        }
        const t = Date.now()
        for (let i = 0; i < bars.length; i++) {
          const w = 0.35 + 0.65 * Math.abs(Math.sin(t / 260 + i * 0.55))
          bars[i].style.height = `${(6 + level * 34 * w).toFixed(1)}px`
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const status =
    phase === 'listening'
      ? 'Listening…'
      : phase === 'thinking'
        ? 'Thinking…'
        : phase === 'speaking'
          ? 'Fulo.AI is speaking…'
          : phase === 'blocked'
            ? 'Microphone blocked'
            : phase === 'unsupported'
              ? 'Voice input not supported'
              : 'Tap the mic and speak'

  const canSend = transcript.trim().length > 0 && !turnInFlightRef.current

  return (
    <div className="voice-overlay" role="dialog" aria-label="Voice mode">
      <div className="voice-top">
        <button
          className="voice-circle-btn"
          aria-label="Back to chat"
          title="Back to chat"
          onClick={exit}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h9M4 12h16" />
          </svg>
        </button>
        <button
          className="voice-circle-btn"
          aria-label="Switch to keyboard"
          title="Switch to keyboard"
          onClick={exit}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z" />
            <path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" />
          </svg>
        </button>
      </div>

      <div className="voice-middle">
        <div className={`voice-orb ${phase}`} aria-hidden="true">
          <span className="voice-ring r1" />
          <span className="voice-ring r2" />
          <span className="voice-orb-core" />
        </div>
        <p className="voice-status">{status}</p>
        {userSaid && (
          <p className="voice-you">
            <span>You:</span> {userSaid}
          </p>
        )}
        {replyText && <p className="voice-reply">{replyText}</p>}
        {transcript && phase === 'listening' && <p className="voice-live">{transcript}</p>}
        {notice && <p className="voice-notice">{notice}</p>}
        {phase === 'unsupported' && (
          <p className="voice-notice">
            Voice input isn’t supported in this browser — please use Chrome on Android or desktop, then try again.
          </p>
        )}
        {phase === 'blocked' && (
          <button className="btn dark" onClick={() => { setNotice(''); setPhase('idle'); startListening() }}>
            Try again
          </button>
        )}
      </div>

      {!started && phase !== 'unsupported' && phase !== 'blocked' && (
        <div className="voice-suggest">
          <button
            onClick={() => {
              stopAll()
              onGoImages()
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <circle cx="9" cy="10" r="1.8" />
              <path d="M3 17l5-5 4 4 3-3 6 6" />
            </svg>
            Create an image or sticker
          </button>
          <button onClick={exit}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M16.5 4.5l3 3L8 19H5v-3L16.5 4.5z" />
            </svg>
            Write or edit
          </button>
        </div>
      )}

      <div className="voice-bar">
        <button className="voice-x" aria-label="Close voice mode" title="Close" onClick={exit}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
        <div className="voice-wave" ref={barsRef} aria-hidden="true">
          {Array.from({ length: BAR_COUNT }).map((_, i) => (
            <span key={i} style={{ height: 10 }} />
          ))}
        </div>
        <button
          className="voice-stop"
          aria-label="Stop"
          title="Stop"
          onClick={stopSpeaking}
          disabled={phase === 'idle' && !speaking}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="6" y="6" width="12" height="12" rx="1.5" />
          </svg>
        </button>
        <button
          className="voice-send"
          aria-label="Send"
          title="Send"
          onClick={sendTranscript}
          disabled={!canSend}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M12 5L6 11M12 5l6 6" />
          </svg>
        </button>
      </div>
    </div>
  )
}
