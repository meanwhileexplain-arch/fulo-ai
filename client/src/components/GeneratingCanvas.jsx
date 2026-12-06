import React from 'react'
import SnakeGame from './SnakeGame.jsx'

// ChatGPT's image-generation state: "Making the first draft" over a dotted
// grid canvas with animated blue dots — one of them has two eyes, like
// ChatGPT's. Below it, a playable snake game runs while the image is
// being made, so the wait is fun instead of a dead spinner. When the
// image finishes, `paused` stops the snake and the parent swaps this
// whole block for the result.
const DOTS = [
  { left: '16%', top: '56%', size: 36, delay: '0s', eyes: false },
  { left: '60%', top: '38%', size: 15, delay: '0.5s', eyes: false },
  { left: '66%', top: '48%', size: 21, delay: '1s', eyes: false },
  { left: '69%', top: '59%', size: 25, delay: '1.4s', eyes: false },
  { left: '72%', top: '70%', size: 32, delay: '0.8s', eyes: true },
]

export default function GeneratingCanvas({ label, paused }) {
  return (
    <div className="making-wrap">
      <p className="making-label">{label}</p>
      <div className="making-canvas" aria-label={label}>
        {DOTS.map((d, i) => (
          <span key={i} className="making-dot" style={{ left: d.left, top: d.top, width: d.size, height: d.size, animationDelay: d.delay }}>
            {d.eyes && (<><i className="eye" /><i className="eye" /></>)}
          </span>
        ))}
      </div>
      <SnakeGame paused={paused} />
      <p className="making-hint">While your image is being made — play Snake! Arrow keys on desktop, or the buttons below on mobile.</p>
    </div>
  )
}
