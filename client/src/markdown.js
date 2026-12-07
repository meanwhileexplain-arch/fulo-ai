// Minimal safe markdown for assistant replies — bold, italic, headings,
// lists, tables, code blocks, inline code, links. HTML is escaped first,
// so model output can never inject markup. Pure functions (no React) so
// they can be unit-tested in Node. Partial input (mid-stream) degrades
// gracefully: an unclosed fence renders the rest as code, unclosed
// markers stay literal, and a table without its separator line yet
// renders as a plain paragraph until the separator arrives.
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inline(md) {
  let out = escapeHtml(md)
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/(^|[^*\w])\*([^*]+)\*/g, '$1<em>$2</em>')
  out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
  return out
}

function isTableStart(lines, i) {
  // A pipe table starts with a header row followed by a separator row
  // (| --- | --- |). Both lines must be present, or a half-streamed
  // header stays a plain paragraph.
  if (i + 1 >= lines.length) return false
  if (!/^\|.*\|$/.test(lines[i].trim())) return false
  const sep = lines[i + 1].trim()
  return /^\|[\s:|-]+\|$/.test(sep) && sep.includes('-')
}

function parseTableRow(line) {
  return line.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()))
}

function renderMarkdown(text) {
  const src = String(text || '')
  const lines = src.split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    // Fenced code block — an unclosed fence swallows the rest as code.
    if (/^```/.test(line)) {
      const buf = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++ }
      i++ // skip closing fence (or end of input)
      blocks.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`)
      continue
    }
    // Pipe table — header + separator, then data rows.
    if (isTableStart(lines, i)) {
      const head = parseTableRow(line)
      i += 2
      const rows = []
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { rows.push(parseTableRow(lines[i])); i++ }
      blocks.push(`<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
      continue
    }
    // Headings
    const h = line.match(/^(#{1,4})\s+(.*)$/)
    if (h) {
      const level = Math.min(h[1].length + 2, 6)
      blocks.push(`<h${level}>${inline(h[2])}</h${level}>`)
      i++
      continue
    }
    // Unordered list — consecutive "- ", "* " or "• " lines.
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*[-*•]\s+/, ''))}</li>`)
        i++
      }
      blocks.push(`<ul>${items.join('')}</ul>`)
      continue
    }
    // Ordered list — consecutive "1. " lines.
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${inline(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`)
        i++
      }
      blocks.push(`<ol>${items.join('')}</ol>`)
      continue
    }
    // Blank line — paragraph break.
    if (!line.trim()) { i++; continue }
    // Paragraph — consecutive plain lines, joined with <br/>.
    const para = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i]) &&
      !isTableStart(lines, i) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      para.push(lines[i])
      i++
    }
    blocks.push(`<p>${para.map(inline).join('<br/>')}</p>`)
  }
  return `<div class="md">${blocks.join('')}</div>`
}

export { renderMarkdown, escapeHtml, inline }
