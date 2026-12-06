import React from 'react'
import { renderMarkdown } from '../markdown.js'

// Renders an assistant reply as markdown (bold, lists, code, headings).
// The HTML is built from escaped text only, so model output is safe.
export default function Markdown({ text }) {
  return <div dangerouslySetInnerHTML={{ __html: renderMarkdown(text || '') }} />
}
