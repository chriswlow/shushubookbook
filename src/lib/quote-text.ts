// Quotes are stored as plain text, with "\n" for line breaks.

// Treat a typed "<br>" the same as pressing Enter.
export function withLineBreaks(text: string): string {
  return (text || '').replace(/\r\n?/g, '\n').replace(/\s*<br\s*\/?>\s*/gi, '\n').trim()
}

export function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// Uses <br> because some email clients ignore "white-space: pre-line".
export function quoteToHtml(text: string): string {
  return escapeHtml(withLineBreaks(text)).replace(/\n/g, '<br>')
}

// Key for matching a quote despite differences in whitespace (including line
// breaks), casing or quote mark style.
export function quoteKey(text: string): string {
  return withLineBreaks(text).toLowerCase().replace(/[“”„‟"'‘’`]/g, '').replace(/\s+/g, ' ').trim()
}

// Letters and digits only, so the same passage matches however it was cleaned up.
export const looseKey = (text: string) => (text || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '')

// True when one passage is part of the other. Takes looseKey values.
export const keysOverlap = (a: string, b: string) =>
  a.length >= 20 && b.length >= 20 && (a.includes(b) || b.includes(a))
