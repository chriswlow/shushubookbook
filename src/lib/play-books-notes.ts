import JSZip from 'jszip'
import { DOMParser } from '@xmldom/xmldom'
import { looseKey, withLineBreaks } from '@/lib/quote-text'

// Reads the Google Doc that Play Books keeps for each book (downloaded as
// .docx). Google doesn't document its layout. What real documents look like:
//   - a header with the title, the author and usually the publisher
//   - sometimes a section "Annotations by color", which lists every highlight
//     an extra time
//   - a section "All your annotations" with a count such as
//     "86 notes/highlights • 1 bookmark", "2 notes/highlights" or "1 bookmark"
//   - each saved item ends with its date and then its page number
//   - highlighted passages keep their highlighter color; notes and chapter
//     names have none; bookmarks have no text at all
//   - a highlight that runs over two screens is listed as two items
// When a document doesn't fit, the quotes are marked "unsure" so that a person
// checks them, instead of guessing.

export type NoteLine = { text: string; colored: boolean; inTable: boolean; heading: boolean }
export type PlayHighlight = { text: string; page: number | null; unsure: boolean }
export type PlayNotes = {
  title: string
  author: string
  highlights: PlayHighlight[]
  bookmarksSkipped: number
  missing: boolean // the document counts highlights, but none could be read
}

const elementsOf = (node: any): any[] =>
  Array.from(node?.childNodes || []).filter((n: any) => n.nodeType === 1)
const childOf = (node: any, name: string) => elementsOf(node).find(n => n.nodeName === name)

function isColored(run: any): boolean {
  const props = childOf(run, 'w:rPr')
  const highlight = childOf(props, 'w:highlight')?.getAttribute('w:val')
  if (highlight && !['none', 'white'].includes(highlight)) return true
  const fill = childOf(props, 'w:shd')?.getAttribute('w:fill')
  return !!fill && !['auto', 'ffffff'].includes(fill.toLowerCase())
}

export async function readDocxLines(data: ArrayBuffer | Uint8Array): Promise<NoteLine[]> {
  const zip = await JSZip.loadAsync(data)
  const xml = await zip.file('word/document.xml')?.async('string')
  if (!xml) throw new Error('Not a Word document')
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const lines: NoteLine[] = []

  const readParagraph = (paragraph: any, inTable: boolean) => {
    let text = ''
    let colored = false
    const visit = (node: any) => {
      for (const child of elementsOf(node)) {
        if (child.nodeName === 'w:r') {
          let runText = ''
          for (const part of elementsOf(child)) {
            if (part.nodeName === 'w:t') runText += part.textContent
            else if (part.nodeName === 'w:tab') runText += '\t'
            else if (part.nodeName === 'w:br' || part.nodeName === 'w:cr') runText += '\n'
          }
          if (runText.trim() && isColored(child)) colored = true
          text += runText
        } else if (child.nodeName !== 'w:pPr') {
          visit(child) // links and other wrappers around runs
        }
      }
    }
    visit(paragraph)
    const style = childOf(childOf(paragraph, 'w:pPr'), 'w:pStyle')?.getAttribute('w:val') || ''
    if (text.trim()) lines.push({ text: text.trim(), colored, inTable, heading: /^(heading|title|subtitle)/i.test(style) })
  }
  const visitBlocks = (node: any, inTable: boolean) => {
    for (const child of elementsOf(node)) {
      if (child.nodeName === 'w:p') readParagraph(child, inTable)
      else visitBlocks(child, inTable || child.nodeName === 'w:tbl')
    }
  }
  visitBlocks(childOf(doc.documentElement, 'w:body'), false)
  return lines
}

// "May 30, 2020", "30 May 2020", "2020年5月30日", "2020-05-30", "30/05/2020"
const DATE = /^(?:\p{L}+\.? \d{1,2},? \d{4}|\d{1,2}\.? (?:de )?\p{L}+\.?,? (?:de )?\d{4}|\d{4} ?年 ?\d{1,2} ?月 ?\d{1,2} ?日|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})$/u
const DATE_THEN_PAGE = /^(.*\d.*?)\s*[\t\n]\s*(\S{1,8})$/
const PAGE = /^(?:p\.? ?)?(\d{1,5}|[ivxlcdm]{1,8})$/i
const HIGHLIGHT_COUNT = /(\d+)\s*notes?\s*\/\s*highlights?/i
const BOOKMARK_COUNT = /(\d+)\s*bookmarks?/i
const COUNT_LINE = /^\d+\s*(?:notes?\s*\/\s*highlights?|bookmarks?)(?:\s*•\s*\d+\s*bookmarks?)?$/i

// A line break in the middle of a sentence is only wrapping, so join it.
const ENDS_SENTENCE = /[.!?…:;,"”’)\]。！？；：，」』）—–-]$/
export function joinWrappedLines(text: string): string {
  const joined: string[] = []
  // Play Books puts all items of a list on one line.
  for (const line of withLineBreaks(text).replace(/\s*•\s*/g, '\n• ').split('\n').map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim()).filter(Boolean)) {
    const previous = joined[joined.length - 1]
    if (previous && !ENDS_SENTENCE.test(previous) && /^\p{Ll}/u.test(line)) joined[joined.length - 1] = `${previous} ${line}`
    else joined.push(line)
  }
  return joined.join('\n')
}

// True when an item is the rest of a highlight that began on the screen before:
// the first part stops in the middle of a sentence and the second part goes on
// in lowercase. Both parts have the same page number, because Play Books counts
// the pages of the printed book.
function continues(
  before: string, first: { date: string; page: number | null },
  text: string, second: { date: string; page: number | null },
): boolean {
  return first.date === second.date && first.page !== null && first.page === second.page && !/[.!?…。！？][”"’')\]]*$/.test(before) && /^[\p{Ll}(]/u.test(text)
}

// "Harris, Russ" becomes "Russ Harris". A list of full names stays as it is.
const cleanAuthor = (author: string) =>
  author.replace(/[;,\s]+$/, '').replace(/^([^\s,]+), ([^,;]+)$/, '$2 $1')

// Some store titles repeat themselves: "Outlive -0, Outlive".
const cleanTitle = (title: string) => title.replace(/^(.+) -\d+, \1$/, '$1')

const titleFromFileName = (name: string) =>
  name.replace(/\.docx$/i, '').match(/^Notes from\s+(.+)$/i)?.[1].replace(/^["“”']+|["“”']+$/g, '').trim() || ''

// Returns null when the document isn't a Play Books notes document.
export function parsePlayNotes(allLines: NoteLine[], fileName: string): PlayNotes | null {
  // Only the last section counts: it has everything once, in reading order.
  const countsAt = allLines.reduce((last, l, i) => !l.colored && COUNT_LINE.test(l.text) ? i : last, -1)
  const lines = allLines.slice(countsAt + 1)

  // Split into entries, each closed by its date and page number.
  const entries: { lines: NoteLine[]; date: string; page: number | null }[] = []
  let open: NoteLine[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const combined = line.text.match(DATE_THEN_PAGE)
    const sameLinePage = combined && DATE.test(combined[1].trim()) ? combined[2].match(PAGE)?.[1] : undefined
    if (line.colored || !(DATE.test(line.text) || sameLinePage)) { open.push(line); continue }
    const nextPage = sameLinePage ?? (lines[i + 1] && !lines[i + 1].colored ? lines[i + 1].text.match(PAGE)?.[1] : undefined)
    if (nextPage && !sameLinePage) i++
    entries.push({ lines: open, date: sameLinePage ? combined![1].trim() : line.text, page: nextPage && /^\d+$/.test(nextPage) ? parseInt(nextPage) : null })
    open = []
  }

  const fromName = cleanTitle(titleFromFileName(fileName))
  // The wording depends on the account's language, so colored text with a date
  // and a page number also counts.
  if (countsAt < 0 && !fromName && !entries.some(e => e.page !== null && e.lines.some(l => l.colored))) return null

  // Without a count line the header sits in front of the first entry, and only
  // colored text can be told apart from it.
  if (countsAt < 0 && entries[0]) entries[0].lines = entries[0].lines.filter(l => l.colored)

  const counts = countsAt >= 0 ? allLines[countsAt].text : ''
  const highlightCount = counts ? parseInt(counts.match(HIGHLIGHT_COUNT)?.[1] ?? '0') : null
  const bookmarkCount = counts ? parseInt(counts.match(BOOKMARK_COUNT)?.[1] ?? '0') : null

  const colored: PlayHighlight[] = []
  const plain: PlayHighlight[] = []
  let coloredCount = 0
  let previous: (typeof entries)[number] | null = null
  for (const entry of entries) {
    const marked = entry.lines.filter(l => l.colored)
    if (marked.length > 0) {
      coloredCount++
      const text = joinWrappedLines(marked.map(l => l.text).join('\n'))
      const before = colored[colored.length - 1]
      if (previous && before && !entry.lines.some(l => l.heading) && continues(before.text, previous, text, entry)) {
        before.text = `${before.text} ${text}`
      } else {
        colored.push({ text, page: entry.page, unsure: false })
      }
      previous = entry
      continue
    }
    previous = null
    // Chapter names and the "last synced" line come between entries.
    const hasTable = entry.lines.some(l => l.inTable)
    const text = entry.lines
      .filter(l => !l.heading && (!hasTable || l.inTable) && !/last synced/i.test(l.text))
      .map(l => l.text).join('\n')
    if (text) plain.push({ text: joinWrappedLines(text), page: entry.page, unsure: true })
  }

  // More colored items than highlights means color isn't telling them apart.
  if (highlightCount !== null && coloredCount > highlightCount) colored.forEach(h => { h.unsure = true })
  // Items with no color are bookmarks if the header counts that many of them.
  const plainAreBookmarks = bookmarkCount !== null && plain.length <= bookmarkCount && (colored.length > 0 || highlightCount === 0)

  const title = cleanTitle(allLines[0]?.text.split('\n')[0] || '')
  const secondLine = allLines[1] && !allLines[1].colored && !allLines[1].heading ? allLines[1].text.split('\n')[0] : ''
  return {
    title: fromName && !looseKey(title).includes(looseKey(fromName)) ? fromName : title,
    author: secondLine.length <= 120 && !/play books/i.test(secondLine) ? cleanAuthor(secondLine) : '',
    highlights: plainAreBookmarks ? colored : [...colored, ...plain],
    bookmarksSkipped: bookmarkCount ?? 0,
    missing: highlightCount !== null && highlightCount > 0 && colored.length === 0 && plain.length === 0,
  }
}
