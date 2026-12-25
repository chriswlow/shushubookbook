import JSZip from 'jszip'
import { DOMParser } from '@xmldom/xmldom'
import { withLineBreaks } from '@/lib/quote-text'

// Reads the Google Doc that Play Books keeps for each book (downloaded as
// .docx). Google doesn't document its layout. What we rely on:
//   - a header with the title, the author and a count such as
//     "86 notes/highlights • 1 bookmark"
//   - each saved item ends with its date and then its page number
//   - highlighted passages keep their highlighter color; bookmarks, notes and
//     chapter names have none
// When a document doesn't fit, the quotes are marked "unsure" so that a person
// checks them, instead of guessing.

export type NoteLine = { text: string; colored: boolean; inTable: boolean; heading: boolean }
export type PlayHighlight = { text: string; page: number | null; unsure: boolean }
export type PlayNotes = {
  title: string
  author: string
  highlights: PlayHighlight[]
  bookmarksSkipped: number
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

// A line break in the middle of a sentence is only wrapping, so join it.
const ENDS_SENTENCE = /[.!?…:;,"”’)\]。！？；：，」』）—–-]$/
export function joinWrappedLines(text: string): string {
  const joined: string[] = []
  for (const line of withLineBreaks(text).split('\n').map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim()).filter(Boolean)) {
    const previous = joined[joined.length - 1]
    if (previous && !ENDS_SENTENCE.test(previous) && /^\p{Ll}/u.test(line)) joined[joined.length - 1] = `${previous} ${line}`
    else joined.push(line)
  }
  return joined.join('\n')
}

const titleFromFileName = (name: string) =>
  name.replace(/\.docx$/i, '').match(/^Notes from\s+(.+)$/i)?.[1].replace(/^["“”']+|["“”']+$/g, '').trim() || ''

// Returns null when the document isn't a Play Books notes document.
export function parsePlayNotes(lines: NoteLine[], fileName: string): PlayNotes | null {
  // Split into entries, each closed by its date and page number.
  const entries: { lines: NoteLine[]; page: number | null }[] = []
  let open: NoteLine[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const combined = line.text.match(DATE_THEN_PAGE)
    const sameLinePage = combined && DATE.test(combined[1].trim()) ? combined[2].match(PAGE)?.[1] : undefined
    if (line.colored || !(DATE.test(line.text) || sameLinePage)) { open.push(line); continue }
    const nextPage = sameLinePage ?? (lines[i + 1] && !lines[i + 1].colored ? lines[i + 1].text.match(PAGE)?.[1] : undefined)
    if (nextPage && !sameLinePage) i++
    entries.push({ lines: open, page: nextPage && /^\d+$/.test(nextPage) ? parseInt(nextPage) : null })
    open = []
  }

  const countsAt = lines.findIndex(l => !l.colored && HIGHLIGHT_COUNT.test(l.text))
  const fromName = titleFromFileName(fileName)
  // The wording depends on the account's language, so colored text with a date
  // and a page number also counts.
  if (countsAt < 0 && !fromName && !entries.some(e => e.page !== null && e.lines.some(l => l.colored))) return null

  // The header sits in front of the first entry, so take it off that entry.
  // Without a count line, only colored text can be told apart from the header.
  const header = countsAt >= 0 ? lines.slice(0, countsAt + 1) : lines.slice(0, Math.max(0, lines.findIndex(l => l.colored)))
  if (entries[0]) entries[0].lines = entries[0].lines.filter(l => !header.includes(l))

  const counts = countsAt >= 0 ? lines[countsAt].text : ''
  const highlightCount = counts ? parseInt(counts.match(HIGHLIGHT_COUNT)![1]) : null
  const bookmarkCount = counts ? parseInt(counts.match(BOOKMARK_COUNT)?.[1] ?? '0') : null

  const colored: PlayHighlight[] = []
  const plain: PlayHighlight[] = []
  for (const entry of entries) {
    const marked = entry.lines.filter(l => l.colored)
    if (marked.length > 0) {
      colored.push({ text: joinWrappedLines(marked.map(l => l.text).join('\n')), page: entry.page, unsure: false })
      continue
    }
    // Chapter names and the "last synced" line come between entries.
    const hasTable = entry.lines.some(l => l.inTable)
    const text = entry.lines
      .filter(l => !l.heading && (!hasTable || l.inTable) && !/last synced/i.test(l.text))
      .map(l => l.text).join('\n')
    if (text) plain.push({ text: joinWrappedLines(text), page: entry.page, unsure: true })
  }

  // More colored items than highlights means color isn't telling them apart.
  if (highlightCount !== null && colored.length > highlightCount) colored.forEach(h => { h.unsure = true })
  // Items with no color are bookmarks if the header counts that many of them.
  const plainAreBookmarks = bookmarkCount !== null && plain.length <= bookmarkCount && (colored.length > 0 || highlightCount === 0)

  const title = lines[0]?.text.split('\n')[0] || ''
  const secondLine = lines[1] && header.includes(lines[1]) && lines[1] !== lines[countsAt] ? lines[1].text.split('\n')[0] : ''
  return {
    title: fromName && !title.toLowerCase().includes(fromName.toLowerCase().replace(/…$|\.\.\.$/, '')) ? fromName : title,
    author: secondLine.length <= 120 && !/play books/i.test(secondLine) ? secondLine : '',
    highlights: plainAreBookmarks ? colored : [...colored, ...plain],
    bookmarksSkipped: plainAreBookmarks ? plain.length : 0,
  }
}
