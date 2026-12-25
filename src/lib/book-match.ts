import { looseKey } from '@/lib/quote-text'

const mainTitleOf = (title: string) => title.split(/[:：(（]| [-–—] /)[0].trim()
const words = (author: string | null | undefined) =>
  (author || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1)

export const mainTitle = (title: string) => mainTitleOf(title) || title.trim()

// True unless both authors are known and share no name.
export function authorFits(a: string | null | undefined, b: string | null | undefined): boolean {
  const known = words(a)
  const given = words(b)
  return known.length === 0 || given.length === 0 || given.some(w => known.includes(w))
}

// Book databases often drop a leading article: "Value of Others".
const titleKey = (title: string) => looseKey(title.replace(/^\s*(the|an?)\s+/i, ''))

export const sameFullTitle = (a: string, b: string) => titleKey(a) === titleKey(b)

// "Think Again" and "Think Again: The Power of Knowing What You Don't Know"
// match, but two different subtitles are two different books, such as volumes
// of a series.
export function sameMainTitle(a: string, b: string): boolean {
  const main = titleKey(mainTitle(a))
  if (!main || main !== titleKey(mainTitle(b))) return false
  return titleKey(a) === main || titleKey(b) === main
}
