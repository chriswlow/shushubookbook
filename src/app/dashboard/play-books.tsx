'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Language, Translations } from '@/lib/translations'
import { keysOverlap, looseKey, withLineBreaks } from '@/lib/quote-text'
import type { SyncResult } from '@/lib/play-books-sync'

type Labels = Translations['dashboard']['playBooks']
type Connection = { folder_name: string | null; last_synced_at: string | null; last_error: string | null }
type ReviewItem = { id: string; book_id: string; text: string; page_number: number | null; reason: string | null; books: { title: string } | null }

async function callApi(supabase: SupabaseClient, method: 'GET' | 'POST', body?: object) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/play-books', {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: body && JSON.stringify(body),
  })
  return res.json()
}

export function PlayBooksImport({ supabase, t, lang, onChange }: {
  supabase: SupabaseClient
  t: Labels
  lang: Language
  onChange: () => Promise<void>
}) {
  const [email, setEmail] = useState<string | null>(null)
  const [connection, setConnection] = useState<Connection | null>(null)
  const [ready, setReady] = useState(false)
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<'connect' | 'check' | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<SyncResult | null>(null)

  const loadConnection = useCallback(async () => {
    const { data } = await supabase.from('play_books_connections').select('folder_name, last_synced_at, last_error').maybeSingle()
    setConnection(data)
    return data
  }, [supabase])

  useEffect(() => {
    Promise.all([callApi(supabase, 'GET'), loadConnection()])
      .then(([data]) => { setEmail(data.email ?? null); setReady(true) })
      .catch(() => {})
  }, [supabase, loadConnection])

  // A large first import takes several rounds, because each request has a time limit.
  const check = async () => {
    setBusy('check')
    setError('')
    setResult(null)
    const total: SyncResult = { imported: 0, toReview: 0, bookmarksSkipped: 0, booksAdded: [], unreadable: [], remaining: 0 }
    try {
      for (let left = Infinity; left > 0;) {
        const round = await callApi(supabase, 'POST', {})
        if (round.error) { setError(round.error); break }
        total.imported += round.imported
        total.toReview += round.toReview
        total.bookmarksSkipped += round.bookmarksSkipped
        total.booksAdded.push(...round.booksAdded)
        total.unreadable = Array.from(new Set([...total.unreadable, ...round.unreadable]))
        if (round.remaining >= left) break
        left = round.remaining
      }
      setResult(total)
    } catch {
      setError('other')
    }
    await Promise.all([loadConnection(), onChange()])
    setBusy(null)
  }

  const connect = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy('connect')
    setError('')
    try {
      const data = await callApi(supabase, 'POST', { folder: link })
      if (data.connected) {
        setLink('')
        await loadConnection()
        await check()
        return
      }
      setError(data.error || 'other')
    } catch {
      setError('other')
    }
    setBusy(null)
  }

  const disconnect = async () => {
    const { error } = await supabase.from('play_books_connections').delete().not('user_id', 'is', null)
    if (error) { setError('other'); return }
    setResult(null)
    setError('')
    setConnection(null)
  }

  // Hidden until the server has a Google address to share the folder with.
  if (!ready || !email) return null

  const shownError = error || (busy || result ? '' : connection?.last_error)

  return (
    <div className="pb-6 mb-6 border-b border-line">
      <h3 className="font-semibold">{t.title}</h3>
      <p className="text-soft mt-1 mb-4 max-w-[62ch]">{t.intro}</p>
      {connection ? (
        <div className="space-y-3">
          <div>
            <p className="font-semibold">{t.connectedTo(connection.folder_name || 'Google Drive')}</p>
            <p className="text-soft">
              {connection.last_synced_at
                ? t.lastChecked(new Date(connection.last_synced_at).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en', { dateStyle: 'medium', timeStyle: 'short' }))
                : t.neverChecked}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={check} disabled={busy !== null} className="btn-primary">{busy ? t.checking : t.checkNow}</button>
            <button type="button" onClick={disconnect} disabled={busy !== null} className="btn-quiet">{t.disconnect}</button>
          </div>
          <p className="text-base text-soft">{t.disconnectHint}</p>
        </div>
      ) : (
        <form onSubmit={connect}>
          <ol className="list-decimal pl-6 space-y-4 max-w-[62ch]">
            <li>{t.step1}</li>
            <li>
              {t.step2}
              <div className="mt-2 flex flex-wrap items-center gap-x-3">
                <code className="px-2 py-1 bg-white border border-line rounded text-base break-all">{email}</code>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(email).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }, () => {})}
                  className="btn-quiet"
                >{copied ? t.copied : t.copy}</button>
              </div>
            </li>
            <li>
              {t.step3}
              <input
                value={link}
                onChange={e => setLink(e.target.value)}
                aria-label={t.folderLink}
                placeholder="https://drive.google.com/drive/folders/..."
                className="input mt-2"
                autoComplete="off"
                required
              />
            </li>
          </ol>
          <button type="submit" disabled={busy !== null || !link.trim()} className="btn-primary mt-4">{busy ? t.connecting : t.connect}</button>
        </form>
      )}
      {shownError && <p role="alert" className="error-note mt-4">{t.errors[shownError] ?? t.errors.other}</p>}
      {result && !error && (
        <div role="status" className="mt-4">
          <p className="font-semibold text-success">{t.result(result.imported, result.booksAdded.length, result.bookmarksSkipped)}</p>
          {result.toReview > 0 && <p>{t.attentionCount(result.toReview)}</p>}
          {result.unreadable.length > 0 && <p className="text-danger">{t.unreadable(result.unreadable.join(', '))}</p>}
        </div>
      )}
    </div>
  )
}

// Imported highlights that looked wrong. Nothing here is saved as a quote or
// emailed until the user keeps it.
export function HighlightReview({ supabase, userId, quotes, t, pageLabel, quoteLabel, refresh, onChange }: {
  supabase: SupabaseClient
  userId: string
  quotes: { book_id: string; text: string }[]
  t: Labels
  pageLabel: string
  quoteLabel: string
  refresh: number
  onChange: () => Promise<void>
}) {
  const [items, setItems] = useState<ReviewItem[]>([])
  const [savingId, setSavingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('play_books_items').select('id, book_id, text, page_number, reason, books(title)')
      .eq('status', 'review').not('book_id', 'is', null).order('created_at').order('id')
      .then(({ data }) => { if (data) setItems(data as any) })
  }, [supabase, refresh])

  if (items.length === 0) return null

  const settle = async (item: ReviewItem, keep: boolean) => {
    setSavingId(item.id)
    setError('')
    // Claim it first, so that it can't be added twice from two open windows.
    const { data, error: claimError } = await supabase.from('play_books_items')
      .update({ status: keep ? 'imported' : 'dismissed' }).eq('id', item.id).eq('status', 'review').select('id')
    let failed = claimError
    if (!failed && keep && data?.length) {
      const { error: saveError } = await supabase.from('quotes').insert({
        user_id: userId, book_id: item.book_id, text: withLineBreaks(item.text), page_number: item.page_number, source: 'play_books',
      })
      if (saveError) {
        failed = saveError
        await supabase.from('play_books_items').update({ status: 'review' }).eq('id', item.id)
      }
    }
    if (failed) setError(failed.message)
    else {
      setItems(prev => prev.filter(x => x.id !== item.id))
      await onChange()
    }
    setSavingId(null)
  }

  const savedOverlap = (item: ReviewItem) => {
    if (item.reason !== 'similar') return undefined
    const key = looseKey(item.text)
    return quotes.find(q => q.book_id === item.book_id && keysOverlap(looseKey(q.text), key))?.text
  }

  return (
    <section aria-labelledby="attention-title" className="panel mb-8">
      <div className="px-5 md:px-7 py-4 bg-ink text-white">
        <h2 id="attention-title" className="font-serif text-2xl font-semibold flex items-center gap-3">
          {t.attention}
          <span className="min-w-[30px] px-2 rounded-full bg-white text-ink font-sans text-base font-bold leading-[30px] text-center">{items.length}</span>
        </h2>
        <p className="mt-1 max-w-[70ch]">{t.reviewHint}</p>
      </div>
      {error && <p role="alert" className="error-note m-4">{error}</p>}
      <ul className="max-h-[36rem] overflow-y-auto divide-y divide-line">
        {items.map(item => (
          <li key={item.id} className="px-5 md:px-7 py-5">
            <p className="font-semibold">
              {item.books?.title}
              {item.page_number !== null && <span className="font-normal text-soft">, {pageLabel} {item.page_number}</span>}
            </p>
            {item.reason && <p className="text-soft">{t.reasons[item.reason] ?? ''}</p>}
            {savedOverlap(item) && (
              <div className="mt-2 pl-4 border-l-2 border-edge">
                <p className="text-base text-soft">{t.alreadySaved}</p>
                <p className="font-serif text-lg leading-relaxed whitespace-pre-line">{savedOverlap(item)}</p>
              </div>
            )}
            <textarea
              value={item.text}
              onChange={e => setItems(prev => prev.map(x => x.id === item.id ? { ...x, text: e.target.value } : x))}
              aria-label={`${quoteLabel}, ${item.books?.title ?? ''}`}
              rows={Math.max(2, Math.ceil(item.text.length / 32) + item.text.split('\n').length - 1)}
              className="input mt-3 font-serif text-[19px] leading-relaxed resize-y"
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => settle(item, true)} disabled={savingId !== null || !item.text.trim()} className="btn-primary">{t.keepQuote}</button>
              <button type="button" onClick={() => settle(item, false)} disabled={savingId !== null} className="btn-secondary">{t.leaveOut}</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
