import { createHash } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DriveError, downloadDocx, driveToken, getFolder, listDocs } from '@/lib/google-drive'
import { parsePlayNotes, readDocxLines } from '@/lib/play-books-notes'
import { findProblem, formatQuotes, looseKey, type ReviewReason } from '@/lib/quote-checks'

export type SyncError = 'not_shared' | 'not_folder' | 'google'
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

export function syncErrorFor(err: unknown): SyncError {
  return err instanceof DriveError && (err.status === 403 || err.status === 404) ? 'not_shared' : 'google'
}

// "Think Again" and "Think Again: The Power of Knowing What You Don't Know"
// are the same book, unless the authors differ.
export function findBook(books: Book[], title: string, author: string): Book | undefined {
  const mainTitle = (t: string) => looseKey(t.split(/[:：(（]| [-–—] /)[0])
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

async function syncDoc(supabase: SupabaseClient, userId: string, token: string, doc: { id: string; name: string }, result: SyncResult) {
  const notes = parsePlayNotes(await readDocxLines(await downloadDocx(token, doc.id)), doc.name)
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
      const overlaps = savedKeys.some(k => k.length >= 20 && key.length >= 20 && (k.includes(key) || key.includes(k)))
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

// Imports what changed since the last run. Stops starting new documents at the
// deadline; the rest are picked up next time.
export async function syncPlayBooks(supabase: SupabaseClient, userId: string, folderId: string, deadline: number): Promise<SyncResult> {
  const result: SyncResult = { imported: 0, toReview: 0, bookmarksSkipped: 0, booksAdded: [], unreadable: [], remaining: 0 }
  try {
    const token = await driveToken()
    if (!await getFolder(token, folderId)) result.error = 'not_folder'
    else {
      const docs = await listDocs(token, folderId)
      const known = new Map((await allRows((from, to) => supabase.from('play_books_files').select('file_id, modified_time')
        .eq('user_id', userId).order('file_id').range(from, to))).map(r => [r.file_id, Date.parse(r.modified_time)]))
      const changed = docs.filter(d => known.get(d.id) !== Date.parse(d.modifiedTime))
      for (let i = 0; i < changed.length; i++) {
        if (Date.now() > deadline) { result.remaining = changed.length - i; break }
        const doc = changed[i]
        try {
          await syncDoc(supabase, userId, token, doc, result)
          must(await supabase.from('play_books_files')
            .upsert({ user_id: userId, file_id: doc.id, modified_time: doc.modifiedTime }, { onConflict: 'user_id,file_id' }))
        } catch (err: any) {
          // One bad document must not hold up the others. It is tried again next time.
          console.error(`Play Books import failed for document ${doc.id}:`, err?.message || err)
          result.unreadable.push(doc.name)
        }
      }
    }
  } catch (err: any) {
    console.error('Play Books import failed for user', userId, ':', err?.message || err)
    result.error = syncErrorFor(err)
  }
  const { error } = await supabase.from('play_books_connections').update({
    last_synced_at: new Date().toISOString(),
    last_error: result.error ?? (result.unreadable.length > 0 ? 'unreadable' : null),
  }).eq('user_id', userId)
  if (error) console.error('Could not save the import status:', error.message)
  return result
}
