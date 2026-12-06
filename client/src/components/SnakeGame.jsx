import React, { useEffect, useRef, useState } from 'react'
import { COLS, ROWS, createGame, step, setDirection } from '../lib/snake.js'

// Playable Snake, shown while an image is generating so the wait is fun
// instead of a dead spinner. Canvas rendering, arrow keys / WASD on
// desktop and on-screen touch buttons on mobile. Score, game over and
// restart included. `paused` stops the snake (used when the image is
// done and the result is shown).
const CELL = 20
const W = COLS * CELL
const H = ROWS * CELL
const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

export default function SnakeGame({ paused }) {
  const canvasRef = useRef(null)
  const stateRef = useRef(null)
  const pausedRef = useRef(paused)
  const [, force] = useState(0)
  if (!stateRef.current) stateRef.current = createGame()
  pausedRef.current = paused

  const draw = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const s = stateRef.current
    ctx.fillStyle = '#101010'
    ctx.fillRect(0, 0, W, H)
    // Dotted grid, like the ChatGPT making canvas.
    ctx.fillStyle = 'rgba(255,255,255,0.16)'
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        ctx.beginPath()
        ctx.arc(x * CELL + CELL / 2, y * CELL + CELL / 2, 1.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    if (s.food) {
      ctx.fillStyle = '#ff5a5a'
      ctx.beginPath()
      ctx.arc(s.food.x * CELL + CELL / 2, s.food.y * CELL + CELL / 2, 7, 0, Math.PI * 2)
      ctx.fill()
    }
    s.snake.forEach((seg, i) => {
      ctx.fillStyle = i === 0 ? '#4ade80' : '#22c55e'
      const x = seg.x * CELL + 2
      const y = seg.y * CELL + 2
      const w = CELL - 4
      if (ctx.roundRect) {
        ctx.beginPath()
        ctx.roundRect(x, y, w, w, 5)
        ctx.fill()
      } else {
        ctx.fillRect(x, y, w, w)
      }
    })
  }

  useEffect(() => {
    draw()
    const id = setInterval(() => {
      if (pausedRef.current) return
      const s = stateRef.current
      if (s.over) return
      stateRef.current = step(s)
      draw()
      force((n) => n + 1)
    }, 150)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' }
      const d = map[e.key]
      if (!d) return
      e.preventDefault()
      if (pausedRef.current) return
      stateRef.current = setDirection(stateRef.current, DIRS[d])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const turn = (d) => { stateRef.current = setDirection(stateRef.current, DIRS[d]) }
  const restart = () => { stateRef.current = createGame(); draw(); force((n) => n + 1) }
  const s = stateRef.current

  return (
    <div className="snake-wrap">
      <div className="snake-head">
        <b>Snake — play while you wait</b>
        <span className="snake-score">Score: {s.score}</span>
      </div>
      <canvas ref={canvasRef} className="snake-canvas" width={W} height={H} aria-label="Snake game" />
      {s.over ? (
        <div className="snake-over">
          <b>{s.won ? 'You win! The board is full.' : 'Game over!'}</b> Score: {s.score}
          <div style={{ marginTop: 8 }}>
            <button className="btn dark" onClick={restart}>Play again</button>
          </div>
        </div>
      ) : (
        <div className="snake-dpad" role="group" aria-label="Snake controls">
          <span />
          <button type="button" aria-label="Up" onPointerDown={() => turn('up')}>▲</button>
          <span />
          <button type="button" aria-label="Left" onPointerDown={() => turn('left')}>◀</button>
          <button type="button" aria-label="Down" onPointerDown={() => turn('down')}>▼</button>
          <button type="button" aria-label="Right" onPointerDown={() => turn('right')}>▶</button>
        </div>
      )}
    </div>
  )
}
