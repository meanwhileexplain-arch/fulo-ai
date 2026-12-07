import React, { useRef, useState } from 'react'
import { LogoMark } from './Logo.jsx'
import { api, setToken } from '../api.js'

// One combined "Log in or sign up" page, like ChatGPT's.
// Email -> OTP (6 boxes) -> onboarding (name+password, birthday+18+,
// optional interests). Every step talks to the real backend; if the server
// cannot be reached the screen says so honestly and offers a retry — there
// is no offline mode and no code is ever accepted without the server.
// No phone signup anywhere.
const EMAIL_RE = /^\S+@\S+\.\S+$/

// Brand marks for the sign-in buttons (inline SVG, no dependencies).
const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45c-.28 1.48-1.12 2.73-2.38 3.57v2.97h3.86c2.26-2.09 3.56-5.16 3.56-8.73z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-2.97c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.06C3.26 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.31c-.24-.72-.37-1.49-.37-2.31s.13-1.59.37-2.31V6.63H1.29C.47 8.22 0 10.06 0 12s.47 3.78 1.29 5.37l3.98-3.06z" />
    <path fill="#EA4335" d="M12 4.73c1.76 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.63l3.98 3.06C6.22 6.84 8.87 4.73 12 4.73z" />
  </svg>
)
const AppleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M16.365 1.43c0 1.14-.47 2.2-1.23 3.02-.8.86-2.1 1.52-3.18 1.44-.13-1.1.42-2.26 1.17-3.02.82-.83 2.2-1.42 3.24-1.44zM20.94 17.1c-.57 1.3-.84 1.88-1.57 3.03-1.02 1.61-2.46 3.62-4.25 3.63-1.59.01-2-.98-4.16-.97-2.16.01-2.61.98-4.2.97-1.79-.01-3.16-1.83-4.18-3.44C.6 17.35-.4 13.5.9 11.1c.86-1.6 2.64-2.6 4.5-2.59 1.75.02 2.84.99 4.28.99 1.37 0 2.2-.98 4.17-.98 1.49 0 3.07.81 4.19 2.2-3.68 2.02-3.08 7.26.9 9.38z" />
  </svg>
)
const MicrosoftIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="0" y="0" width="11" height="11" fill="#f25022" />
    <rect x="13" y="0" width="11" height="11" fill="#7fba00" />
    <rect x="0" y="13" width="11" height="11" fill="#00a4ef" />
    <rect x="13" y="13" width="11" height="11" fill="#ffb900" />
  </svg>
)

export default function AuthFlow({ onDone, onCancel, hideBack }) {
  const [step, setStep] = useState('email') // email | otp | onboard
  const [email, setEmail] = useState('')
  const [emailErr, setEmailErr] = useState('')
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [otpErr, setOtpErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [waking, setWaking] = useState(false)
  const [notice, setNotice] = useState('')
  const [onStep, setOnStep] = useState(1)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [birthday, setBirthday] = useState('')
  const [confirm18, setConfirm18] = useState(false)
  const [interests, setInterests] = useState('')
  const [onboardErr, setOnboardErr] = useState('')
  const [loginMode, setLoginMode] = useState(false) // existing account: password login
  const [loginErr, setLoginErr] = useState('')
  const otpRefs = useRef([])

  const emailValid = EMAIL_RE.test(email.trim())

  const sso = (provider) => {
    // Google/Apple/Microsoft sign-in buttons are shown like ChatGPT's.
    // Email is the way in for now.
    setNotice('Please continue with email for now.')
  }
  const sendOtp = async (e) => {
    e?.preventDefault()
    if (!email.trim()) { setEmailErr('Email is required.'); return }
    if (!emailValid) { setEmailErr('Enter a valid email address.'); return }
    setEmailErr(''); setOtpErr(''); setBusy(true); setNotice('')
    try {
      await api.requestOtp(email.trim(), (w) => setWaking(w))
      setOtp(['', '', '', '', '', ''])
      setStep('otp')
    } catch (err) {
      // Honest failure: stay put and show the real error with a retry.
      const msg = err.message || "Couldn't reach the server — please try again."
      if (step === 'otp') setOtpErr(msg)
      else setEmailErr(msg)
    } finally { setBusy(false); setWaking(false) }
  }
  const verify = async (codeOverride) => {
    const code = codeOverride || otp.join('')
    if (code.length < 6) { setOtpErr('Enter the 6-digit code.'); return }
    setBusy(true); setOtpErr('')
    try {
      const data = await api.verifyOtp(email.trim(), code, (w) => setWaking(w))
      if (data.verified) setStep('onboard')
      else setOtpErr('That code did not work. Try again.')
    } catch (err) {
      setOtpErr(err.message || 'That code did not work. Try again.')
    } finally { setBusy(false); setWaking(false) }
  }
  const doLogin = async () => {
    if (password.length < 1) { setLoginErr('Enter your password.'); return }
    setBusy(true); setLoginErr('')
    try {
      const data = await api.login(email.trim(), password)
      if (data.token) setToken(data.token)
      onDone({ user: data.user, welcome: false })
    } catch (err) {
      setLoginErr(err.message || 'Email or password is incorrect.')
    } finally { setBusy(false) }
  }
  const finishOnboarding = async () => {
    setBusy(true); setOnboardErr('')
    const profile = { name: name.trim(), password, birthday, interests: interests.split(',').map(s => s.trim()).filter(Boolean) }
    try {
      const data = await api.signup(email.trim(), otp.join(''), profile.name, profile.password)
      if (data.token) setToken(data.token)
      // Save the optional onboarding details on the new account.
      try {
        const patch = { onboardingDone: true }
        if (profile.birthday) { patch.birthday = profile.birthday; patch.ageConfirmed = true }
        if (profile.interests.length) patch.interests = profile.interests
        await api.updateProfile(patch)
      } catch { /* profile details are optional — account already exists */ }
      onDone({ user: data.user || { ...profile, email }, welcome: true })
    } catch (err) {
      if (err.status === 409 || /already exists/i.test(err.message || '')) {
        // This email already has an account — ask for its password instead.
        setLoginMode(true); setOnStep(1)
      } else {
        setOnboardErr(err.message || "Couldn't create your account. Please try again.")
      }
    } finally { setBusy(false) }
  }
  const otpChange = (i, v) => {
    if (!/^\d?$/.test(v)) return
    const next = [...otp]; next[i] = v; setOtp(next)
    if (v && i < 5) otpRefs.current[i + 1]?.focus()
    // ChatGPT auto-submits the moment the 6th digit is entered — no
    // extra Verify tap needed.
    if (next.join('').length === 6) verify(next.join(''))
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
      {waking && <p className="note">Waking up the server — this can take a few seconds…</p>}
      <button className="btn dark" style={{ width: '100%' }} disabled={busy} onClick={verify}>Verify</button>
      <p style={{ marginTop: 16 }}><button onClick={sendOtp}>Resend code</button> · <button onClick={() => setStep('email')}>Change email</button></p>
      {!hideBack && <p><button onClick={onCancel}>← Back</button></p>}
    </div>
  )
  if (step === 'onboard') {
    if (loginMode) return (
      <div className="auth-page" style={{ textAlign: 'left' }}>
        <LogoMark size={40} />
        <h1 style={{ textAlign: 'center' }}>Welcome back</h1>
        <p style={{ textAlign: 'center', color: 'var(--muted)' }}>An account with {email} already exists. Enter your password to log in.</p>
        <label>Password<input className="field" type="password" value={password} onChange={e => { setPassword(e.target.value); setLoginErr('') }} placeholder="Your password" /></label>
        {loginErr && <p className="err-text">{loginErr}</p>}
        <button className="btn dark" style={{ width: '100%' }} disabled={busy || !password} onClick={doLogin}>Log in</button>
        <p style={{ textAlign: 'center' }}><button onClick={() => { setLoginMode(false); setStep('email') }}>Use a different email</button></p>
      </div>
    )
    return (
      <div className="auth-page" style={{ textAlign: 'left' }}>
        <LogoMark size={40} />
        <h1 style={{ textAlign: 'center' }}>Tell us about you</h1>
        <p style={{ textAlign: 'center', color: 'var(--muted)' }}>Step {onStep} of 3</p>
        {onboardErr && <p className="err-text" style={{ textAlign: 'center' }}>{onboardErr}</p>}
        {onStep === 1 && <>
          <label>Name<input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" /></label>
          <label>Password<input className="field" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Create a password" /></label>
          <button className="btn dark" style={{ width: '100%' }} disabled={!name.trim() || password.length < 8} onClick={() => setOnStep(2)}>Continue</button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>Password must be at least 8 characters.</p>
        </>}
        {onStep === 2 && <>
          <label>Birthday<input className="field" type="date" value={birthday} onChange={e => setBirthday(e.target.value)} /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '12px 0' }}><input type="checkbox" checked={confirm18} onChange={e => setConfirm18(e.target.checked)} /> I confirm I am 18 or older</label>
          <button className="btn dark" style={{ width: '100%' }} disabled={!birthday || !confirm18} onClick={() => setOnStep(3)}>Continue</button>
          <p><button onClick={() => setOnStep(1)}>← Back</button></p>
        </>}
        {onStep === 3 && <>
          <label>Interests (optional)<input className="field" value={interests} onChange={e => setInterests(e.target.value)} placeholder="e.g. cars, cooking, coding" /></label>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>Separate interests with commas. You can skip this step.</p>
          <button className="btn dark" style={{ width: '100%' }} disabled={busy} onClick={finishOnboarding}>Start chatting</button>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={finishOnboarding}>Skip</button>
        </>}
      </div>
    )
  }
  return (
    <div className="auth-page">
      <LogoMark size={40} />
      <h1>Log in or sign up</h1>
      {notice && <p className="note">{notice}</p>}
      <button className="sso" onClick={() => sso('Google')}><GoogleIcon /> Continue with Google</button>
      <button className="sso" onClick={() => sso('Apple')}><AppleIcon /> Continue with Apple</button>
      <button className="sso" onClick={() => sso('Microsoft')}><MicrosoftIcon /> Continue with Microsoft</button>
      <div className="divider">OR</div>
      <form onSubmit={sendOtp} noValidate>
        <input className={`field ${emailErr ? 'err' : ''}`} type="email" value={email} onChange={e => { setEmail(e.target.value); setEmailErr('') }} placeholder="Email address" aria-label="Email address" />
        {emailErr && <p className="err-text">{emailErr}</p>}
        {waking && <p className="note">Waking up the server — this can take a few seconds…</p>}
        <button className="btn dark" style={{ width: '100%' }} disabled={busy || !emailValid} type="submit">Continue</button>
      </form>
      <p style={{ marginTop: 20, color: 'var(--muted)', fontSize: 13 }}>
        <a href="#terms">Terms</a> &nbsp;|&nbsp; <a href="#privacy">Privacy</a>
      </p>
      <p style={{ marginTop: 16, color: 'var(--muted)', fontSize: 13, lineHeight: 1.6 }}>
        Fulo.AI is a free, unlimited AI chat — ask anything, create images, use voice. Built by Sahil Khan (<a href="https://www.instagram.com/is4hiil" target="_blank" rel="noreferrer">@is4hiil</a>). <a href="/about.html">What is Fulo.AI?</a>
      </p>
      {!hideBack && <p><button onClick={onCancel}>← Back to Fulo.AI</button></p>}
    </div>
  )
}
