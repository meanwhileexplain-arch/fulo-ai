import React, { useRef, useState } from 'react'
import { LogoMark } from './Logo.jsx'
import { api, setToken } from '../api.js'
import { WELCOME_MESSAGE, uid } from '../store.js'

// One combined "Log in or sign up" page. No phone signup anywhere.
// Email -> OTP (6 boxes) -> 3-step onboarding (name+password, birthday+18+,
// optional interests). SSO buttons hand off to the backend; in the demo
// (no backend) they explain SSO is not connected yet.
export default function AuthFlow({ onDone, onCancel }) {
  const [step, setStep] = useState('email') // email | otp | onboard
  const [email, setEmail] = useState('')
  const [emailErr, setEmailErr] = useState('')
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [otpErr, setOtpErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [onStep, setOnStep] = useState(1)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [birthday, setBirthday] = useState('')
  const [confirm18, setConfirm18] = useState(false)
  const [interests, setInterests] = useState('')
  const otpRefs = useRef([])

  const sso = (provider) => {
    // Real SSO is a backend redirect; there is no client-side key or popup hack.
    setNotice(`${provider} sign-in is not connected in this demo yet. Please continue with email — the backend will wire up ${provider} OAuth.`)
  }
  const sendOtp = async (e) => {
    e?.preventDefault()
    if (!email.trim()) { setEmailErr('Email is required.'); return }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setEmailErr('Enter a valid email address.'); return }
    setEmailErr(''); setBusy(true); setNotice('')
    try {
      await api.requestOtp(email.trim())
      setStep('otp')
    } catch (err) {
      // Demo/offline fallback: accept any 6-digit code locally so the flow
      // can be tried without a backend. The real backend always verifies.
      setNotice('Backend not reachable — demo mode: any 6-digit code will work for now.')
      setStep('otp')
    } finally { setBusy(false) }
  }
  const verify = async () => {
    const code = otp.join('')
    if (code.length < 6) { setOtpErr('Enter the 6-digit code.'); return }
    setBusy(true); setOtpErr('')
    try {
      const data = await api.verifyOtp(email.trim(), code)
      if (data.token) setToken(data.token)
      if (data.user?.onboarded) return onDone({ user: data.user, welcome: false })
      setStep('onboard')
    } catch (err) {
      // Demo fallback: any 6-digit code passes offline.
      if (err instanceof TypeError) setStep('onboard')
      else setOtpErr(err.message || 'That code did not work. Try again.')
    } finally { setBusy(false) }
  }
  const finishOnboarding = async () => {
    setBusy(true)
    const profile = { name: name.trim(), password, birthday, interests: interests.split(',').map(s => s.trim()).filter(Boolean) }
    try { const data = await api.completeOnboarding(profile); if (data.token) setToken(data.token); onDone({ user: data.user || { ...profile, email }, welcome: true }) }
    catch { onDone({ user: { ...profile, email }, welcome: true, demo: true }) }
    finally { setBusy(false) }
  }
  const otpChange = (i, v) => {
    if (!/^\d?$/.test(v)) return
    const next = [...otp]; next[i] = v; setOtp(next)
    if (v && i < 5) otpRefs.current[i + 1]?.focus()
  }
  const otpKey = (i, e) => {
    if (e.key === 'Backspace' && !otp[i] && i > 0) otpRefs.current[i - 1]?.focus()
  }
  const otpPaste = (e) => {
    const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6)
    if (!t) return; e.preventDefault()
    const next = [...otp]; t.split('').forEach((d, i) => next[i] = d); setOtp(next)
    otpRefs.current[Math.min(t.length, 5)]?.focus()
  }

  if (step === 'otp') return (
    <div className="auth-page">
      <LogoMark size={40} />
      <h1>Check your inbox</h1>
      <p>We&rsquo;ve sent a 6-digit code to {email}</p>
      <div className="otp-boxes" onPaste={otpPaste}>
        {otp.map((d, i) => <input key={i} ref={el => otpRefs.current[i] = el} value={d} inputMode="numeric" maxLength={1} aria-label={`Digit ${i + 1}`} onChange={e => otpChange(i, e.target.value)} onKeyDown={e => otpKey(i, e)} />)}
      </div>
      {otpErr && <p className="err-text" style={{ textAlign: 'center' }}>{otpErr}</p>}
      {notice && <p className="note">{notice}</p>}
      <button className="btn dark" style={{ width: '100%' }} disabled={busy} onClick={verify}>Verify</button>
      <p style={{ marginTop: 16 }}><button onClick={sendOtp}>Resend code</button> · <button onClick={() => setStep('email')}>Change email</button></p>
      <p><button onClick={onCancel}>← Back</button></p>
    </div>
  )
  if (step === 'onboard') return (
    <div className="auth-page" style={{ textAlign: 'left' }}>
      <LogoMark size={40} />
      <h1 style={{ textAlign: 'center' }}>Tell us about you</h1>
      <p style={{ textAlign: 'center', color: '#6b7280' }}>Step {onStep} of 3</p>
      {onStep === 1 && <>
        <label>Name<input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" /></label>
        <label>Password<input className="field" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Create a password" /></label>
        <button className="btn dark" style={{ width: '100%' }} disabled={!name.trim() || password.length < 6} onClick={() => setOnStep(2)}>Continue</button>
        <p style={{ color: '#6b7280', fontSize: 13 }}>Password must be at least 6 characters.</p>
      </>}
      {onStep === 2 && <>
        <label>Birthday<input className="field" type="date" value={birthday} onChange={e => setBirthday(e.target.value)} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0' }}><input type="checkbox" checked={confirm18} onChange={e => setConfirm18(e.target.checked)} /> I confirm I am 18 or older</label>
        <button className="btn dark" style={{ width: '100%' }} disabled={!birthday || !confirm18} onClick={() => setOnStep(3)}>Continue</button>
        <p><button onClick={() => setOnStep(1)}>← Back</button></p>
      </>}
      {onStep === 3 && <>
        <label>Interests (optional)<input className="field" value={interests} onChange={e => setInterests(e.target.value)} placeholder="e.g. cars, cooking, coding" /></label>
        <p style={{ color: '#6b7280', fontSize: 13 }}>Separate interests with commas. You can skip this step.</p>
        <button className="btn dark" style={{ width: '100%' }} disabled={busy} onClick={finishOnboarding}>Start chatting</button>
        <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={finishOnboarding}>Skip</button>
      </>}
    </div>
  )
  return (
    <div className="auth-page">
      <LogoMark size={40} />
      <h1>Log in or sign up</h1>
      {notice && <p className="note">{notice}</p>}
      <button className="sso" onClick={() => sso('Google')}>Continue with Google</button>
      <button className="sso" onClick={() => sso('Apple')}>Continue with Apple</button>
      <button className="sso" onClick={() => sso('Microsoft')}>Continue with Microsoft</button>
      <div className="divider">OR</div>
      <form onSubmit={sendOtp} noValidate>
        <input className={`field ${emailErr ? 'err' : ''}`} type="email" value={email} onChange={e => { setEmail(e.target.value); setEmailErr('') }} placeholder="Email address" aria-label="Email address" />
        {emailErr && <p className="err-text">{emailErr}</p>}
        <button className="btn dark" style={{ width: '100%' }} disabled={busy} type="submit">Continue</button>
      </form>
      <p style={{ marginTop: 20, color: '#6b7280', fontSize: 13 }}>
        <a href="#terms">Terms</a> &nbsp;|&nbsp; <a href="#privacy">Privacy</a>
      </p>
      <p><button onClick={onCancel}>← Back to Fulo.AI</button></p>
    </div>
  )
}
export { WELCOME_MESSAGE, uid }
