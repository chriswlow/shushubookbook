const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Straight and curly quote marks match each other, and any run of whitespace
// (including a line break) matches a space.
const toPattern = (s: string) =>
  escapeRegExp(s).replace(/['‘’]/g, "['‘’]").replace(/["“”]/g, '["“”]').replace(/\s+/g, '\\s+')

const wordsOf = (query: string) => query.trim().split(/\s+/).filter(Boolean)

// True when every word of the query appears somewhere in the text.
export function matchesQuery(text: string, query: string): boolean {
  return wordsOf(query).every(word => new RegExp(toPattern(word), 'i').test(text))
}

// Splits text into matching and non-matching parts. Marks the whole phrase if
// it is there, otherwise each word.
export function highlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const words = wordsOf(query)
  if (words.length === 0) return [{ text, match: false }]
  const phrase = toPattern(query.trim())
  const pattern = new RegExp(phrase, 'i').test(text)
    ? phrase
    : words.sort((a, b) => b.length - a.length).map(toPattern).join('|')
  return text
    .split(new RegExp(`(${pattern})`, 'gi'))
    .map((part, i) => ({ text: part, match: i % 2 === 1 }))
    .filter(part => part.text)
}
