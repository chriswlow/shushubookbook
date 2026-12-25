import { looseKey } from '@/lib/quote-text'

const words = (author: string | null | undefined) =>
  (author || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1)

// True unless both authors are known and share no name.
export function authorFits(a: string | null | undefined, b: string | null | undefined): boolean {
  const known = words(a)
  const given = words(b)
  return known.length === 0 || given.length === 0 || given.some(w => known.includes(w))
}

// Book databases often drop a leading article: "Value of Others".
const titleKey = (title: string) => looseKey(title.replace(/^\s*(the|an?)\s+/i, ''))

export const sameFullTitle = (a: string, b: string) => titleKey(a) === titleKey(b)

// A title cut off at each place where a subtitle could start, shortest first.
// Play Books can write a comma there, as in "Roll the Calls, A Memoir".
export const shorterTitles = (title: string) =>
  Array.from(title.matchAll(/[:：,，(（]| [-–—] /g), m => title.slice(0, m.index).trim()).filter(Boolean)

// "Think Again" and "Think Again: The Power of Knowing What You Don't Know"
// match, but two different subtitles are two different books, such as volumes
// of a series.
export function sameMainTitle(a: string, b: string): boolean {
  const isShorter = (short: string, long: string) =>
    titleKey(short) !== '' && shorterTitles(long).some(t => titleKey(t) === titleKey(short))
  return titleKey(a) === titleKey(b) || isShorter(a, b) || isShorter(b, a)
}
