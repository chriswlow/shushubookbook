import { createHash } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DriveError, downloadDocx, readFolder, type DriveDoc } from '@/lib/google-drive'
import { parsePlayNotes, readDocxLines } from '@/lib/play-books-notes'
import { findProblem, formatQuotes, type ReviewReason } from '@/lib/quote-checks'
import { keysOverlap, looseKey } from '@/lib/quote-text'

export type SyncError = 'not_shared' | 'empty' | 'google'
export type SyncResult = {
  imported: number
  toReview: number
  bookmarksSkipped: number
  booksAdded: string[]
  unreadable: string[]
  remaining: number // documents left for the next run because time ran out
  error?: SyncError
}

type Book = { id: string; title: string; author: string | null }

const must = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message)
  return data
}

export const syncErrorFor = (err: unknown): SyncError => err instanceof DriveError ? err.reason : 'google'

// "Think Again" and "Think Again: The Power of Knowing What You Don't Know"
// are the same book, unless the authors differ. Play Books can write a comma
// where the subtitle starts, as in "Roll the Calls, A Memoir".
export function findBook(books: Book[], title: string, author: string): Book | undefined {
  const mainTitle = (t: string) => looseKey(t.split(/[:：,，(（]| [-–—] /)[0])
  const words = (a: string | null) => (a || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1)
  const authorFits = (b: Book) => {
    const known = words(b.author)
    const given = words(author)
    return known.length === 0 || given.length === 0 || given.some(w => known.includes(w))
  }
  const candidates = books.filter(authorFits)
  const exact = candidates.find(b => looseKey(b.title) === looseKey(title))
  if (exact) return exact
  const sameMain = candidates.filter(b => {
    if (mainTitle(b.title) !== mainTitle(title)) return false
    // Two different subtitles are two different books, such as volumes of a series.
    return looseKey(b.title) === mainTitle(b.title) || looseKey(title) === mainTitle(title)
  })
  return sameMain.length === 1 ? sameMain[0] : undefined
}

const itemKey = (looseText: string) => createHash('sha256').update(looseText).digest('hex')

async function allRows(page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>): Promise<any[]> {
  const size = 1000 // the most Supabase returns per request
  const rows: any[] = []
  for (let from = 0; ; from += size) {
    const data = must(await page(from, from + size - 1)) || []
    rows.push(...data)
    if (data.length < size) return rows
  }
}

async function syncDoc(supabase: SupabaseClient, userId: string, doc: DriveDoc, data: Uint8Array, result: SyncResult) {
  const notes = parsePlayNotes(await readDocxLines(data), doc.name)
  if (!notes) return // some other document in the folder
  if (notes.highlights.length === 0) {
    if (notes.bookmarksSkipped === 0) result.unreadable.push(doc.name)
    result.bookmarksSkipped += notes.bookmarksSkipped
    return
  }

  // Everything seen before stays out, including quotes the user has since
  // edited, deleted or turned down.
  const seen = new Set((await allRows((from, to) => supabase.from('play_books_items').select('item_key')
    .eq('user_id', userId).eq('file_id', doc.id).order('id').range(from, to))).map(r => r.item_key))
  const fresh = new Map<string, (typeof notes.highlights)[number]>()
  for (const h of notes.highlights) {
    const key = looseKey(h.text)
    if (key && !seen.has(itemKey(key)) && !fresh.has(key)) fresh.set(key, h)
  }
  result.bookmarksSkipped += notes.bookmarksSkipped
  if (fresh.size === 0) return

  const books: Book[] = await allRows((from, to) => supabase.from('books').select('id, title, author')
    .eq('user_id', userId).order('id').range(from, to))
  let book = findBook(books, notes.title, notes.author)
  if (!book) {
    book = must(await supabase.from('books')
      .insert({ user_id: userId, title: notes.title, author: notes.author || null })
      .select('id, title, author').single()) as Book
    result.booksAdded.push(book.title)
  }

  const savedKeys = (await allRows((from, to) => supabase.from('quotes').select('text')
    .eq('user_id', userId).eq('book_id', book!.id).order('id').range(from, to))).map(q => looseKey(q.text))

  const entries = Array.from(fresh.entries())
  const texts = await formatQuotes(entries.map(([, h]) => h.text))
  const items: { item_key: string; status: 'imported' | 'review'; reason: ReviewReason | null; text: string; page_number: number | null; isNew: boolean }[] =
    entries.map(([key, h], i) => {
      const alreadySaved = savedKeys.includes(key)
      const overlaps = savedKeys.some(k => keysOverlap(k, key))
      const reason = alreadySaved ? null : h.unsure ? 'unsure' : overlaps ? 'similar' : findProblem(texts[i])
      return { item_key: itemKey(key), status: reason ? 'review' : 'imported', reason, text: texts[i], page_number: h.page, isNew: !alreadySaved }
    })

  // Quotes go in first: if the next step fails, the next run finds them in the
  // library and doesn't add them twice.
  const toImport = items.filter(i => i.status === 'imported' && i.isNew)
  if (toImport.length > 0) {
    must(await supabase.from('quotes').insert(toImport.map(i => ({
      user_id: userId, book_id: book!.id, text: i.text, page_number: i.page_number, source: 'play_books',
    }))))
  }
  must(await supabase.from('play_books_items').upsert(items.map(i => ({
    user_id: userId, file_id: doc.id, book_id: book!.id, item_key: i.item_key, status: i.status, reason: i.reason,
    text: i.status === 'review' ? i.text : null, page_number: i.page_number,
  })), { onConflict: 'user_id,file_id,item_key', ignoreDuplicates: true }))
  result.imported += toImport.length
  result.toReview += items.filter(i => i.status === 'review').length
}

const DOWNLOADS_AT_ONCE = 5

// Reads the documents in the folder and imports the highlights not seen before,
// starting with the documents checked longest ago. Stops starting new ones at
// the deadline. A run that continues an earlier one passes when that began, to
// skip the documents already checked.
export async function syncPlayBooks(supabase: SupabaseClient, userId: string, folderId: string, deadline: number, since = Date.now()): Promise<SyncResult> {
  const result: SyncResult = { imported: 0, toReview: 0, bookmarksSkipped: 0, booksAdded: [], unreadable: [], remaining: 0 }
  try {
    const { docs } = await readFolder(folderId)
    if (docs.length === 0) result.error = 'empty'
    const checked = new Map((await allRows((from, to) => supabase.from('play_books_files').select('file_id, checked_at:modified_time')
      .eq('user_id', userId).order('file_id').range(from, to))).map(r => [r.file_id, Date.parse(r.checked_at)]))
    const lastChecked = (doc: DriveDoc) => checked.get(doc.id) ?? 0
    const due = docs.filter(d => lastChecked(d) < since).sort((a, b) => lastChecked(a) - lastChecked(b))

    let done = 0
    let failed = 0
    while (done < due.length && Date.now() < deadline) {
      const batch = due.slice(done, done + DOWNLOADS_AT_ONCE)
      const downloads = await Promise.allSettled(batch.map(doc => downloadDocx(doc.id)))
      // One at a time, so that two documents of the same book don't both add it.
      for (let i = 0; i < batch.length && Date.now() < deadline; i++) {
        const doc = batch[i]
        const download = downloads[i]
        try {
          if (download.status === 'rejected') throw download.reason
          await syncDoc(supabase, userId, doc, download.value, result)
        } catch (err: any) {
          // One bad document must not hold up the others. It is tried again next time.
          console.error(`Play Books import failed for document ${doc.id}:`, err?.message || err)
          result.unreadable.push(doc.name)
          failed++
        }
        must(await supabase.from('play_books_files')
          .upsert({ user_id: userId, file_id: doc.id, modified_time: new Date().toISOString() }, { onConflict: 'user_id,file_id' }))
        done++
      }
    }
    result.remaining = due.length - done
    if (done > 0 && failed === done) result.error = 'google'
  } catch (err: any) {
    console.error('Play Books import failed for user', userId, ':', err?.message || err)
    result.error = syncErrorFor(err)
  }
  const { error } = await supabase.from('play_books_connections').update({
    last_synced_at: new Date().toISOString(),
    last_error: result.error ?? null,
  }).eq('user_id', userId)
  if (error) console.error('Could not save the import status:', error.message)
  return result
}
