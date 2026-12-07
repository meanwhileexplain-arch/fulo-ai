import React, { useEffect, useRef } from 'react'
import { renderMarkdown } from '../markdown.js'

// Renders an assistant reply as markdown (bold, lists, code, headings).
// The HTML is built from escaped text only, so model output is safe.
// Code blocks get a Copy button like ChatGPT's: injected after render
// (the HTML string cannot carry handlers), guarded so streaming re-renders
// never add a second button to the same block.
export default function Markdown({ text }) {
  const ref = useRef(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    root.querySelectorAll('pre').forEach((pre) => {
      if (pre.querySelector('.code-copy')) return
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'code-copy'
      btn.textContent = 'Copy'
      btn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(pre.querySelector('code')?.textContent || '') } catch {}
        btn.textContent = 'Copied'
        setTimeout(() => { btn.textContent = 'Copy' }, 1500)
      })
      pre.appendChild(btn)
    })
  })
  return <div ref={ref} dangerouslySetInnerHTML={{ __html: renderMarkdown(text || '') }} />
}
