import React from 'react'

// Fulo.AI logo: a clean geometric "F" mark in the app's blue accent.
// Bold F built from a vertical stem and two horizontal bars, on a
// rounded-square tile, with a small spark cut at the top right.
export function LogoMark({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="Fulo.AI logo" role="img">
      <rect x="2" y="2" width="44" height="44" rx="11" fill="#2563eb" />
      <path d="M15 11h19v6.5H21.5v6H31v6.5H21.5V37H15V11z" fill="#fff" />
      <path d="M38 6l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z" fill="#bfdbfe" />
    </svg>
  )
}

export function Logo({ size = 32 }) {
  return (
    <span className="logo" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <LogoMark size={size} />
      <span style={{ fontWeight: 700, fontSize: size * 0.62, letterSpacing: '-0.02em' }}>Fulo.AI</span>
    </span>
  )
}
