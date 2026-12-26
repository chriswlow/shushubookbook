'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { translations, type Language } from '@/lib/translations'
import { extractDocxText } from '@/lib/docx-text'
import { withLineBreaks } from '@/lib/quote-text'
import { matchesQuery, highlightParts } from '@/lib/search'
import { BookCover } from './book-cover'
import { HighlightReview, PlayBooksImport } from './play-books'
import Logo from '@/components/logo'

type Book = { id: string; title: string; author: string; cover_url?: string | null; created_at: string }
type Quote = { id: string; text: string; page_number?: number; source: string; book_id: string; books?: { title: string } }
type Tab = 'books' | 'quotes' | 'settings'

function BookCombobox({ id, books, value, onChange, placeholder, noMatches, clearLabel }: {
  id: string
  books: Book[]
  value: string
  onChange: (id: string) => void
  placeholder: string
  noMatches: string
  clearLabel: string
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const selected = books.find(b => b.id === value)

  const filtered = books.filter(b =>
    !search ||
    b.title.toLowerCase().includes(search.toLowerCase()) ||
    b.author?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="relative">
      <input
        id={id}
        value={open ? search : (selected?.title ?? '')}
        onChange={e => { setSearch(e.target.value); setOpen(true) }}
        onFocus={() => { setSearch(''); setOpen(true) }}
        onKeyDown={e => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && open) {
            e.preventDefault()
            if (search && filtered[0]) { onChange(filtered[0].id); setSearch(''); setOpen(false) }
          }
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        className="input pr-12"
        autoComplete="off"
      />
      {selected && (
        <button
          type="button"
          onMouseDown={e => { e.preventDefault(); onChange(''); setSearch('') }}
          className="absolute right-0 top-0 w-12 h-12 text-soft hover:text-ink"
          aria-label={clearLabel}
        >✕</button>
      )}
      {open && (
        <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-white border border-edge rounded-lg shadow-lg max-h-64 overflow-y-auto">
          {filtered.slice(0, 10).map(book => (
            <button
              key={book.id}
              type="button"
              onMouseDown={() => { onChange(book.id); setSearch(''); setOpen(false) }}
              className="w-full min-h-[44px] flex items-center gap-3 text-left px-3.5 py-2 hover:bg-tint border-b border-line last:border-0"
            >
              <BookCover title={book.title} url={book.cover_url} size="sm" />
              <span className="min-w-0">
                <span className="font-semibold">{book.title}</span>
                {book.author && <span className="text-base text-soft ml-2">{book.author}</span>}
              </span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-3.5 py-2.5 text-soft">{noMatches}</div>
          )}
        </div>
      )}
    </div>
  )
}

function Highlighted({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, i) =>
        part.match
          ? <mark key={i} className="bg-marker text-ink rounded-sm shadow-[0_0_0_2px_#ffe14d]">{part.text}</mark>
          : part.text
      )}
    </>
  )
}

export default function DashboardPage() {
  const router = useRouter()
  const [supabase] = useState(createClient)
  const [lang, setLang] = useState<Language>('en')
  const t = translations[lang]

  const [user, setUser] = useState<any>(null)
  const [tab, setTab] = useState<Tab>('quotes')
  const [books, setBooks] = useState<Book[]>([])
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [loading, setLoading] = useState(true)

  // Forms
  const [showAddBook, setShowAddBook] = useState(false)
  const [quotePanel, setQuotePanel] = useState<'add' | 'import' | null>(null)
  const [bookTitle, setBookTitle] = useState('')
  const [bookAuthor, setBookAuthor] = useState('')
  const [quoteText, setQuoteText] = useState('')
  const [quotePage, setQuotePage] = useState('')
  const [quoteBookId, setQuoteBookId] = useState('')
  const [quoteSearch, setQuoteSearch] = useState('')
  const [quoteFilterBookId, setQuoteFilterBookId] = useState('')
  const [quoteSaved, setQuoteSaved] = useState(false)
  const [uploadBookId, setUploadBookId] = useState('')
  const [uploadAiLoading, setUploadAiLoading] = useState(false)
  const [uploadAiCount, setUploadAiCount] = useState<number | null>(null)
  const [uploadParsedQuotes, setUploadParsedQuotes] = useState<{ id: string; text: string; page: number | null; selected: boolean }[]>([])
  const [uploadConfirming, setUploadConfirming] = useState(false)
  const [reviewRefresh, setReviewRefresh] = useState(0)
  const [attentionCount, setAttentionCount] = useState(0)
  const [deletingQuoteId, setDeletingQuoteId] = useState<string | null>(null)
  const [editingQuote, setEditingQuote] = useState<{ id: string; text: string } | null>(null)
  const [quoteEditError, setQuoteEditError] = useState('')
  const [saving, setSaving] = useState(false)
  const [bookConfirmation, setBookConfirmation] = useState<{ found: boolean; title: string; author: string; description: string; cover_url?: string | null } | null>(null)
  const [confirmingBook, setConfirmingBook] = useState(false)
  const [bookSaveError, setBookSaveError] = useState('')
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null)
  const [bookSearch, setBookSearch] = useState('')

  // Settings
  const [frequency, setFrequency] = useState('daily')
  const [deliveryEmail, setDeliveryEmail] = useState('')
  const [deliveryHour, setDeliveryHour] = useState(8)
  const [quoteCount, setQuoteCount] = useState(4)
  const [paused, setPaused] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [testingEmail, setTestingEmail] = useState(false)
  const [testEmailResult, setTestEmailResult] = useState<{ ok: boolean; message: string } | null>(null)

  // Supabase returns at most 1,000 rows per request, and search has to cover them all.
  const fetchAllQuotes = useCallback(async (userId: string) => {
    const pageSize = 1000
    const all: Quote[] = []
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase.from('quotes').select('*, books(title)').eq('user_id', userId)
        .order('created_at', { ascending: false }).order('id').range(from, from + pageSize - 1)
      if (error || !data) return null
      all.push(...data)
      if (data.length < pageSize) return all
    }
  }, [supabase])

  const fetchData = useCallback(async (userId: string) => {
    const [{ data: booksData }, quotesData, { data: settingsData }, { count: toReview }] = await Promise.all([
      supabase.from('books').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      fetchAllQuotes(userId),
      supabase.from('user_settings').select('*').eq('user_id', userId).single(),
      supabase.from('play_books_items').select('id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('status', 'review').not('book_id', 'is', null),
    ])
    setAttentionCount(toReview ?? 0)
    if (booksData) setBooks(booksData)
    if (quotesData) setQuotes(quotesData)
    if (settingsData) {
      setFrequency(settingsData.frequency || 'daily')
      if (settingsData.delivery_email) setDeliveryEmail(settingsData.delivery_email)
      setDeliveryHour(settingsData.delivery_hour ?? 8)
      setQuoteCount(settingsData.quote_count ?? 4)
      setPaused(settingsData.paused ?? false)
    }
  }, [supabase, fetchAllQuotes])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const tabParam = params.get('tab') as Tab | null
    if (tabParam && ['books', 'quotes', 'settings'].includes(tabParam)) {
      setTab(tabParam)
    }
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) { router.push('/auth'); return }
      setUser(user)
      setDeliveryEmail(user.email || '')
      fetchData(user.id)
      setLoading(false)
    })
  }, [router, supabase, fetchData])

  // Looks up covers for books that have none yet, whichever way they were added.
  const coverLookups = useRef(new Set<string>())
  useEffect(() => {
    const missing = books.filter(b => b.cover_url == null && !coverLookups.current.has(b.id)).map(b => b.id)
    if (missing.length === 0) return
    missing.forEach(id => coverLookups.current.add(id))
    const lookUp = async () => {
      for (let i = 0; i < missing.length; i += 8) {
        const { data: { session } } = await supabase.auth.getSession()
        const res = await fetch('/api/book-covers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
          body: JSON.stringify({ bookIds: missing.slice(i, i + 8) }),
        })
        if (!res.ok) return
        const { covers } = await res.json()
        setBooks(current => current.map(b => covers[b.id] === undefined ? b : { ...b, cover_url: covers[b.id] }))
      }
    }
    lookUp().catch(err => console.error('Cover lookup failed:', err))
  }, [books, supabase])

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault()
    setConfirmingBook(true)
    try {
      const res = await fetch('/api/confirm-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: bookTitle, author: bookAuthor, lang })
      })
      const data = await res.json()
      setBookConfirmation(data)
    } catch {
      setBookConfirmation({ found: false, title: bookTitle, author: bookAuthor, description: '' })
    }
    setConfirmingBook(false)
  }

  const handleConfirmBook = async () => {
    const duplicate = books.some(b => b.title.toLowerCase() === bookConfirmation!.title.toLowerCase())
    if (duplicate) {
      setBookSaveError(t.dashboard.duplicateBook)
      return
    }
    setSaving(true)
    setBookSaveError('')
    const { error } = await supabase.from('books').insert({
      title: bookConfirmation!.title,
      author: bookConfirmation!.author,
      cover_url: bookConfirmation!.cover_url ?? null,
      user_id: user.id,
    })
    if (error) {
      console.error('Book insert error:', error)
      setBookSaveError(error.message)
      setSaving(false)
      return
    }
    setBookTitle(''); setBookAuthor(''); setShowAddBook(false); setBookConfirmation(null); setBookSaveError('')
    await fetchData(user.id)
    setSaving(false)
  }

  const handleDeleteBook = async (bookId: string) => {
    await supabase.from('books').delete().eq('id', bookId)
    setDeletingBookId(null)
    await fetchData(user.id)
  }

  const handleDeleteQuote = async (quoteId: string) => {
    await supabase.from('quotes').delete().eq('id', quoteId)
    setDeletingQuoteId(null)
    await fetchData(user.id)
  }

  const handleSaveQuoteEdit = async () => {
    if (!editingQuote || !editingQuote.text.trim()) return
    setSaving(true)
    setQuoteEditError('')
    const { error } = await supabase.from('quotes')
      .update({ text: withLineBreaks(editingQuote.text) })
      .eq('id', editingQuote.id)
    if (error) {
      setQuoteEditError(error.message)
      setSaving(false)
      return
    }
    await fetchData(user.id)
    setEditingQuote(null)
    setSaving(false)
  }

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    await supabase.from('quotes').insert({
      text: withLineBreaks(quoteText),
      page_number: quotePage ? parseInt(quotePage) : null,
      book_id: quoteBookId,
      user_id: user.id,
      source: 'manual'
    })
    setQuoteText('')
    setQuotePage('')
    setQuoteSaved(true)
    setQuoteSearch('')
    setQuoteFilterBookId(quoteBookId)
    setTimeout(() => setQuoteSaved(false), 2000)
    await fetchData(user.id)
    setSaving(false)
  }

  // Pausing takes effect right away, without waiting for "Save settings".
  const handleTogglePause = async () => {
    setSaving(true)
    setSettingsError('')
    const { error } = await supabase.from('user_settings')
      .upsert({ user_id: user.id, paused: !paused }, { onConflict: 'user_id' })
    if (error) setSettingsError(error.message)
    else setPaused(!paused)
    setSaving(false)
  }

  const handleSaveSettings = async () => {
    setSaving(true)
    setSettingsError('')
    const { error } = await supabase.from('user_settings').upsert({
      user_id: user.id, frequency, delivery_email: deliveryEmail, language: lang,
      delivery_hour: deliveryHour, quote_count: quoteCount, paused,
    }, { onConflict: 'user_id' })
    if (error) {
      console.error('Settings save error:', error)
      setSettingsError(error.message)
      setSaving(false)
      return
    }
    setSettingsSaved(true)
    setTimeout(() => setSettingsSaved(false), 3000)
    setSaving(false)
  }

  const handleTestEmail = async () => {
    setTestingEmail(true)
    setTestEmailResult(null)
    const { data: { session } } = await supabase.auth.getSession()
    try {
      const res = await fetch('/api/test-email', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session?.access_token}` },
      })
      const data = await res.json()
      if (data.error) {
        setTestEmailResult({ ok: false, message: `Error: ${data.error}` })
      } else {
        setTestEmailResult({ ok: true, message: `Sent to ${data.to} — check your inbox (and spam folder).` })
      }
    } catch (err: any) {
      setTestEmailResult({ ok: false, message: `Network error: ${err?.message || 'unknown'}` })
    }
    setTestingEmail(false)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push('/')
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !uploadBookId) return
    setUploadAiLoading(true)
    setUploadAiCount(null)

    let text: string
    if (file.name.endsWith('.docx')) {
      text = await extractDocxText({ arrayBuffer: await file.arrayBuffer() })
    } else {
      text = await file.text()
    }
    const { data: { session } } = await supabase.auth.getSession()

    try {
      const res = await fetch('/api/parse-highlights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ text }),
      })
      const data = await res.json()
      const rawQuotes: { text: string; page?: number }[] = data.quotes?.length > 0
        ? data.quotes
        : text.split('\n').filter((l: string) => l.trim().length > 20).map((l: string) => ({ text: l.trim() }))
      setUploadParsedQuotes(rawQuotes.map((q, i) => ({ id: String(i), text: q.text, page: q.page ?? null, selected: true })))
      setUploadConfirming(true)
    } catch {
      const lines = text.split('\n').filter(l => l.trim().length > 20)
      setUploadParsedQuotes(lines.map((l, i) => ({ id: String(i), text: l.trim(), page: null, selected: true })))
      setUploadConfirming(true)
    }
    setUploadAiLoading(false)
  }

  const handleConfirmUpload = async () => {
    const toSave = uploadParsedQuotes.filter(q => q.selected && q.text.trim())
    if (toSave.length === 0) return
    setSaving(true)
    await supabase.from('quotes').insert(toSave.map(q => ({
      text: withLineBreaks(q.text),
      page_number: q.page,
      user_id: user.id,
      book_id: uploadBookId,
      source: 'upload',
    })))
    setUploadAiCount(toSave.length)
    setUploadParsedQuotes([])
    setUploadConfirming(false)
    await fetchData(user.id)
    setSaving(false)
  }

  const goToQuotes = (bookId: string) => {
    setQuoteSearch('')
    setQuoteFilterBookId(bookId)
    setTab('quotes')
  }

  const openAddBook = (title = '') => {
    setBookTitle(title)
    setBookAuthor('')
    setBookConfirmation(null)
    setBookSaveError('')
    setShowAddBook(true)
  }

  const closeAddBook = () => {
    setShowAddBook(false)
    setBookConfirmation(null)
    setBookSaveError('')
  }

  const openAddQuote = () => {
    if (quoteFilterBookId) setQuoteBookId(quoteFilterBookId)
    setQuotePanel('add')
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center text-soft">{t.auth.loading}</div>
  )

  const query = quoteSearch.trim()
  const filterBook = books.find(b => b.id === quoteFilterBookId)
  const matchingByBook = new Map<string, Quote[]>()
  const bookById = new Map(books.map(b => [b.id, b]))
  for (const quote of quotes) {
    const book = bookById.get(quote.book_id)
    if (!matchesQuery(`${withLineBreaks(quote.text)}\n${book?.title ?? ''}\n${book?.author ?? ''}`, query)) continue
    matchingByBook.set(quote.book_id, [...(matchingByBook.get(quote.book_id) ?? []), quote])
  }
  const countFor = (bookId: string) => matchingByBook.get(bookId)?.length ?? 0
  const matchingTotal = books.reduce((sum, b) => sum + countFor(b.id), 0)
  const bookFilters = [
    { id: '', title: t.dashboard.allBooks, count: matchingTotal },
    ...books.filter(b => countFor(b.id) > 0 || b.id === quoteFilterBookId)
      .map(b => ({ id: b.id, title: b.title, count: countFor(b.id) })),
  ]
  const quoteGroups = books.filter(b => countFor(b.id) > 0 && (!quoteFilterBookId || b.id === quoteFilterBookId))
  const shownCount = quoteFilterBookId ? countFor(quoteFilterBookId) : matchingTotal

  const quoteTotals = new Map<string, number>()
  for (const quote of quotes) quoteTotals.set(quote.book_id, (quoteTotals.get(quote.book_id) ?? 0) + 1)
  const shownBooks = books.filter(b => matchesQuery(`${b.title}\n${b.author ?? ''}`, bookSearch))

  const tabs: { id: Tab; label: string }[] = [
    { id: 'quotes', label: t.dashboard.navQuotes },
    { id: 'books', label: t.dashboard.navBooks },
    { id: 'settings', label: t.dashboard.navDelivery },
  ]

  const choiceClass = (selected: boolean) =>
    `min-w-[48px] min-h-[48px] px-[18px] rounded-lg border font-semibold transition-colors ${
      selected ? 'bg-ink border-ink text-white' : 'bg-white border-edge hover:border-ink'
    }`

  const needBooksFirst = (
    <div className="flex flex-wrap items-center gap-4">
      <p>{t.dashboard.addBooksFirst}</p>
      <button type="button" onClick={() => { setTab('books'); openAddBook() }} className="btn-primary">{t.dashboard.addBook}</button>
    </div>
  )

  return (
    <div className="min-h-screen px-4 sm:px-8 pb-12" lang={lang === 'zh' ? 'zh-Hant' : 'en'}>
      <header className="max-w-[1120px] mx-auto pt-3.5 pb-5 md:pb-9 flex flex-wrap items-center justify-between gap-x-10 gap-y-1">
        <Logo />
        <nav className="order-3 w-full md:order-none md:w-auto md:flex-1 flex gap-6 md:gap-8">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`min-h-[44px] border-b-[3px] ${tab === id ? 'border-ink font-bold' : 'border-transparent hover:border-edge'}`}
            >
              {label}
              {id === 'quotes' && attentionCount > 0 && (
                <span
                  aria-label={t.dashboard.playBooks.attentionCount(attentionCount)}
                  className="ml-2 inline-block min-w-[24px] px-1.5 rounded-full bg-danger text-white text-sm font-bold leading-6 text-center"
                >{attentionCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <span className="hidden lg:block text-base text-soft">{user?.email}</span>
          <button onClick={() => setLang(lang === 'en' ? 'zh' : 'en')} className="btn-quiet">
            {lang === 'en' ? '中文' : 'EN'}
          </button>
          <button onClick={handleSignOut} className="btn-quiet">{t.nav.signOut}</button>
        </div>
      </header>

      <main className="max-w-[1120px] mx-auto">
        {/* Quotes */}
        {tab === 'quotes' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <h1 className="page-title">{t.dashboard.navQuotes}</h1>
              <div className="flex flex-wrap gap-3">
                <button onClick={openAddQuote} aria-expanded={quotePanel === 'add'} className="btn-primary">{t.dashboard.addQuote}</button>
                <button
                  onClick={() => setQuotePanel(quotePanel === 'import' ? null : 'import')}
                  aria-expanded={quotePanel === 'import'}
                  aria-label={t.dashboard.importHighlights}
                  className="btn-secondary"
                >
                  <span className="sm:hidden">{t.dashboard.importQuotes}</span>
                  <span className="hidden sm:inline">{t.dashboard.importHighlights}</span>
                </button>
              </div>
            </div>

            <HighlightReview
              supabase={supabase}
              userId={user.id}
              quotes={quotes}
              t={t.dashboard.playBooks}
              pageLabel={t.dashboard.pageShort}
              quoteLabel={t.dashboard.quoteText}
              refresh={reviewRefresh}
              onChange={() => fetchData(user.id)}
            />

            <div className="panel">
              <div role="search" className="flex items-center gap-3 px-4 md:px-7 border-b-2 border-ink focus-within:bg-tint">
                <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="flex-shrink-0">
                  <circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" />
                </svg>
                <input
                  value={quoteSearch}
                  onChange={e => setQuoteSearch(e.target.value)}
                  placeholder={t.dashboard.searchQuotes}
                  aria-label={t.dashboard.searchQuotes}
                  autoComplete="off"
                  className="flex-1 min-w-0 min-h-[64px] md:min-h-[76px] px-1 bg-transparent font-serif text-lg sm:text-xl md:text-2xl text-ellipsis focus-visible:outline-none"
                />
                {quoteSearch && (
                  <button onClick={() => setQuoteSearch('')} className="btn-quiet">{t.dashboard.clearSearch}</button>
                )}
              </div>

              <div className="md:flex">
                {/* Book filter: a menu on phones, a list beside the results on wider screens */}
                <div className="md:hidden flex items-center gap-3 px-5 py-3.5 border-b border-line">
                  <label htmlFor="quote-filter" className="font-semibold flex-shrink-0">{t.dashboard.book}</label>
                  <select id="quote-filter" value={quoteFilterBookId} onChange={e => setQuoteFilterBookId(e.target.value)} className="input min-w-0">
                    {bookFilters.map(f => <option key={f.id} value={f.id}>{f.title} ({f.count})</option>)}
                  </select>
                </div>
                <div role="group" aria-label={t.dashboard.filterByBook} className="hidden md:block w-60 flex-shrink-0 px-3 py-4 max-h-[80vh] overflow-y-auto">
                  {bookFilters.map(f => (
                    <button
                      key={f.id}
                      onClick={() => setQuoteFilterBookId(f.id)}
                      aria-pressed={quoteFilterBookId === f.id}
                      className={`w-full min-h-[46px] px-4 py-2 rounded-md flex items-center justify-between gap-3 text-left ${
                        quoteFilterBookId === f.id ? 'bg-selected font-bold' : 'hover:bg-tint'
                      }`}
                    >
                      <span className="min-w-0 break-words">{f.title}</span>
                      <span className="text-soft">{f.count}</span>
                    </button>
                  ))}
                </div>

                <div className="flex-1 min-w-0 md:border-l border-line">
                  {quotePanel === 'add' && (
                    <section className="px-5 md:px-8 py-6 bg-tint border-b border-line">
                      <h2 className="font-serif text-[21px] font-semibold mb-4">{t.dashboard.addQuote}</h2>
                      {books.length === 0 ? needBooksFirst : (
                        <form onSubmit={handleAddQuote} className="space-y-4">
                          <div>
                            <label htmlFor="quote-text" className="label">{t.dashboard.quoteText}</label>
                            <textarea
                              id="quote-text"
                              value={quoteText}
                              onChange={e => setQuoteText(e.target.value)}
                              rows={4}
                              className="input font-serif text-[19px] leading-relaxed resize-y"
                              autoFocus
                              required
                            />
                            <p className="text-base text-soft mt-1">{t.dashboard.lineBreakHint}</p>
                          </div>
                          <div className="flex flex-wrap gap-4">
                            <div className="flex-[1_1_220px]">
                              <label htmlFor="quote-book" className="label">{t.dashboard.book}</label>
                              <BookCombobox
                                id="quote-book"
                                books={books}
                                value={quoteBookId}
                                onChange={setQuoteBookId}
                                placeholder={t.dashboard.selectBook}
                                noMatches={t.dashboard.noMatchingBooks}
                                clearLabel={t.dashboard.clearSearch}
                              />
                            </div>
                            <div className="flex-[0_1_220px]">
                              <label htmlFor="quote-page" className="label">{t.dashboard.pageNumber}</label>
                              <input id="quote-page" type="number" value={quotePage} onChange={e => setQuotePage(e.target.value)} className="input" />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <button type="submit" disabled={saving || !quoteBookId} className="btn-primary">{t.dashboard.saveQuote}</button>
                            <button type="button" onClick={() => setQuotePanel(null)} className="btn-secondary">{t.dashboard.close}</button>
                            {quoteSaved && <span role="status" className="font-semibold text-success">{t.dashboard.quoteSaved}</span>}
                          </div>
                        </form>
                      )}
                    </section>
                  )}

                  {quotePanel === 'import' && (
                    <section className="px-5 md:px-8 py-6 bg-tint border-b border-line">
                      <h2 className="font-serif text-[21px] font-semibold mb-4">{t.dashboard.importHighlights}</h2>
                      <PlayBooksImport
                        supabase={supabase}
                        t={t.dashboard.playBooks}
                        lang={lang}
                        onChange={async () => { setReviewRefresh(n => n + 1); await fetchData(user.id) }}
                      />
                      <h3 className="font-semibold">{t.dashboard.playBooks.uploadInstead}</h3>
                      <p className="text-soft mt-1 mb-4">{t.dashboard.uploadHighlightsHint}</p>
                      {books.length === 0 ? needBooksFirst : uploadConfirming ? (
                        /* Review step */
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-x-4 mb-2">
                            <p className="font-semibold">
                              {uploadParsedQuotes.length} {t.dashboard.quotesFound}, {t.dashboard.reviewBeforeImport}
                            </p>
                            <div className="flex gap-2">
                              <button type="button" onClick={() => setUploadParsedQuotes(q => q.map(x => ({ ...x, selected: true })))} className="btn-quiet">{t.dashboard.selectAll}</button>
                              <button type="button" onClick={() => setUploadParsedQuotes(q => q.map(x => ({ ...x, selected: false })))} className="btn-quiet">{t.dashboard.deselectAll}</button>
                            </div>
                          </div>
                          <ul className="max-h-[32rem] overflow-y-auto mb-4 bg-white border border-edge rounded-lg divide-y divide-line">
                            {uploadParsedQuotes.map((q, i) => (
                              <li key={q.id} className="flex gap-3 p-3">
                                <input
                                  type="checkbox"
                                  checked={q.selected}
                                  onChange={() => setUploadParsedQuotes(prev => prev.map(x => x.id === q.id ? { ...x, selected: !x.selected } : x))}
                                  aria-label={`${t.dashboard.importQuotes} ${i + 1}`}
                                  className="mt-2 w-5 h-5 flex-shrink-0 accent-ink"
                                />
                                <div className="flex-1 min-w-0">
                                  <textarea
                                    value={q.text}
                                    onChange={e => setUploadParsedQuotes(prev => prev.map(x => x.id === q.id ? { ...x, text: e.target.value } : x))}
                                    aria-label={`${t.dashboard.quoteText} ${i + 1}`}
                                    className={`w-full px-2 py-1 rounded bg-transparent font-serif text-lg leading-relaxed resize-y ${q.selected ? '' : 'text-soft line-through'}`}
                                    rows={Math.max(2, Math.ceil(q.text.length / 60) + q.text.split('\n').length - 1)}
                                  />
                                  {q.page && <p className="px-2 text-base text-soft">{t.dashboard.pageShort} {q.page}</p>}
                                </div>
                              </li>
                            ))}
                          </ul>
                          <div className="flex flex-wrap gap-3">
                            <button
                              type="button"
                              onClick={handleConfirmUpload}
                              disabled={saving || uploadParsedQuotes.filter(q => q.selected).length === 0}
                              className="btn-primary"
                            >
                              {t.dashboard.importQuotes} {t.dashboard.quoteTotal(uploadParsedQuotes.filter(q => q.selected).length)}
                            </button>
                            <button type="button" onClick={() => { setUploadConfirming(false); setUploadParsedQuotes([]) }} className="btn-secondary">{t.dashboard.cancel}</button>
                          </div>
                        </div>
                      ) : (
                        /* File picker step */
                        <div className="space-y-4">
                          <div>
                            <label htmlFor="upload-book" className="label">{t.dashboard.book}</label>
                            <BookCombobox
                              id="upload-book"
                              books={books}
                              value={uploadBookId}
                              onChange={setUploadBookId}
                              placeholder={t.dashboard.selectBook}
                              noMatches={t.dashboard.noMatchingBooks}
                              clearLabel={t.dashboard.clearSearch}
                            />
                          </div>
                          <label className={`block border-2 border-dashed rounded-lg p-6 text-center bg-white focus-within:outline focus-within:outline-[3px] focus-within:outline-[#2f6bde] ${
                            uploadBookId && !uploadAiLoading ? 'border-edge cursor-pointer hover:border-ink' : 'border-line text-soft cursor-not-allowed'
                          }`}>
                            {uploadAiLoading ? t.dashboard.parsingHighlights : t.dashboard.dragDrop}
                            <input type="file" accept=".txt,.docx" onChange={handleUpload} className="sr-only" disabled={!uploadBookId || uploadAiLoading} />
                          </label>
                          <div className="flex flex-wrap items-center gap-3">
                            <button type="button" onClick={() => setQuotePanel(null)} className="btn-secondary">{t.dashboard.close}</button>
                            {uploadAiCount !== null && (
                              <p role="status" className="font-semibold text-success">{uploadAiCount} {t.dashboard.quotesImported}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  )}

                  <div className="px-5 md:px-8 pb-6">
                    {quotes.length === 0 ? (
                      <div className="py-10">
                        <p className="font-serif text-[21px]">{t.dashboard.noQuotes}</p>
                        {books.length > 0 && <p className="mt-2 max-w-[62ch] text-soft">{t.dashboard.webQuotesHint}</p>}
                      </div>
                    ) : (
                      <>
                        <p role="status" className="pt-5 text-soft">
                          {t.dashboard.quoteSummary(shownCount, query, filterBook?.title ?? '')}
                        </p>
                        {shownCount === 0 && (
                          <div className="py-8">
                            <p className="font-serif text-[21px]">{t.dashboard.noQuoteMatches(query, filterBook?.title ?? '')}</p>
                            {filterBook && !quoteTotals.has(filterBook.id) && (
                              <p className="mt-2 max-w-[62ch] text-soft">{t.dashboard.webQuotesHint}</p>
                            )}
                            <button onClick={() => goToQuotes('')} className="mt-4 btn-secondary">{t.dashboard.showAllQuotes}</button>
                          </div>
                        )}
                        {quoteGroups.map(book => (
                          <section key={book.id} className="pt-6">
                            <div className="mb-4 flex items-center gap-4">
                              <BookCover title={book.title} url={book.cover_url} />
                              <h2 className="min-w-0 text-lg font-bold leading-snug">
                                <Highlighted text={book.title} query={query} />{' '}
                                {book.author && (
                                  <span className="font-normal text-soft">{t.dashboard.by} <Highlighted text={book.author} query={query} /></span>
                                )}
                              </h2>
                            </div>
                            <ul>
                              {matchingByBook.get(book.id)!.map(quote => (
                                <li key={quote.id} className="border-t border-line pt-5 pb-2 md:pb-5">
                                  {editingQuote?.id === quote.id ? (
                                    <div>
                                      <textarea
                                        value={editingQuote.text}
                                        onChange={e => setEditingQuote({ id: quote.id, text: e.target.value })}
                                        className="input font-serif text-[19px] leading-relaxed resize-y"
                                        rows={Math.max(4, Math.ceil(editingQuote.text.length / 60) + editingQuote.text.split('\n').length)}
                                        aria-label={t.dashboard.quoteText}
                                        autoFocus
                                      />
                                      <p className="text-base text-soft mt-1 mb-3">{t.dashboard.lineBreakHint}</p>
                                      {quoteEditError && <p role="alert" className="error-note mb-3">{quoteEditError}</p>}
                                      <div className="flex flex-wrap gap-3">
                                        <button onClick={handleSaveQuoteEdit} disabled={saving || !editingQuote.text.trim()} className="btn-primary">{t.dashboard.saveQuote}</button>
                                        <button onClick={() => setEditingQuote(null)} className="btn-secondary">{t.dashboard.cancel}</button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap md:flex-nowrap items-center md:items-start md:gap-5">
                                      <p className="order-1 w-full md:order-2 md:w-auto md:flex-1 min-w-0 max-w-[62ch] font-serif text-[19px] md:text-xl !leading-[1.65] whitespace-pre-line break-words">
                                        <Highlighted text={withLineBreaks(quote.text)} query={query} />
                                      </p>
                                      <span className="order-2 md:order-1 md:w-14 flex-shrink-0 md:pt-[5px] text-base text-soft">
                                        {quote.page_number ? `${t.dashboard.pageShort} ${quote.page_number}` : ''}
                                      </span>
                                      <div className="order-3 ml-auto flex-shrink-0 flex md:-mt-1.5">
                                        {deletingQuoteId === quote.id ? (
                                          <>
                                            <button onClick={() => handleDeleteQuote(quote.id)} className="btn-danger">{t.dashboard.deleteQuote}</button>
                                            <button onClick={() => setDeletingQuoteId(null)} className="btn-quiet">{t.dashboard.keep}</button>
                                          </>
                                        ) : (
                                          <>
                                            <button
                                              onClick={() => { setEditingQuote({ id: quote.id, text: withLineBreaks(quote.text) }); setQuoteEditError(''); setDeletingQuoteId(null) }}
                                              className="btn-quiet"
                                            >{t.dashboard.editEntry}</button>
                                            <button onClick={() => setDeletingQuoteId(quote.id)} className="btn-quiet">{t.dashboard.deleteQuote}</button>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </section>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Books */}
        {tab === 'books' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <h1 className="page-title">{t.dashboard.navBooks}</h1>
              <button onClick={() => openAddBook()} aria-expanded={showAddBook} className="btn-primary">{t.dashboard.addBook}</button>
            </div>

            <div className="panel">
              {books.length > 0 && (
                <div className="px-5 md:px-7 border-b-2 border-ink focus-within:bg-tint">
                  <input
                    value={bookSearch}
                    onChange={e => setBookSearch(e.target.value)}
                    placeholder={t.dashboard.findBook}
                    aria-label={t.dashboard.findBook}
                    autoComplete="off"
                    className="w-full min-h-[64px] md:min-h-[76px] bg-transparent font-serif text-lg sm:text-xl md:text-2xl text-ellipsis focus-visible:outline-none"
                  />
                </div>
              )}

              {showAddBook && (
                <section className="px-5 md:px-7 py-6 bg-tint border-b border-line">
                  {!bookConfirmation ? (
                    <form onSubmit={handleAddBook} className="space-y-4">
                      <div className="flex flex-wrap gap-4">
                        <div className="flex-[1_1_240px]">
                          <label htmlFor="book-title" className="label">{t.dashboard.bookTitle}</label>
                          <input id="book-title" value={bookTitle} onChange={e => setBookTitle(e.target.value)} className="input" autoFocus required />
                        </div>
                        <div className="flex-[1_1_240px]">
                          <label htmlFor="book-author" className="label">{t.dashboard.bookAuthor}</label>
                          <input id="book-author" value={bookAuthor} onChange={e => setBookAuthor(e.target.value)} className="input" />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <button type="submit" disabled={confirmingBook} className="btn-primary">
                          {confirmingBook ? t.dashboard.confirmingBook : t.dashboard.addBook}
                        </button>
                        <button type="button" onClick={closeAddBook} className="btn-secondary">{t.dashboard.cancel}</button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-4">
                      <p className="font-semibold">{bookConfirmation.found ? t.dashboard.bookFound : t.dashboard.bookNotFound}</p>
                      <div className="flex gap-4">
                        <BookCover title={bookConfirmation.title} url={bookConfirmation.cover_url} size="lg" />
                        <div>
                          <p className="font-serif text-[21px] font-semibold leading-snug">{bookConfirmation.title}</p>
                          {bookConfirmation.author && <p className="text-soft mt-0.5">{bookConfirmation.author}</p>}
                          {bookConfirmation.description && <p className="mt-2 max-w-[62ch]">{bookConfirmation.description}</p>}
                        </div>
                      </div>
                      {bookSaveError && <p role="alert" className="error-note">{bookSaveError}</p>}
                      <div className="flex flex-wrap gap-3">
                        <button onClick={handleConfirmBook} disabled={saving} className="btn-primary">{t.dashboard.confirmAdd}</button>
                        <button onClick={() => { setBookConfirmation(null); setBookSaveError('') }} className="btn-secondary">{t.dashboard.editEntry}</button>
                        <button onClick={closeAddBook} className="btn-secondary">{t.dashboard.cancel}</button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {books.length > 0 && (
                <p role="status" className="px-5 md:px-7 pt-5 text-soft">
                  {t.dashboard.bookSummary(shownBooks.length, books.length)}
                </p>
              )}

              {books.length === 0 ? (
                <p className="px-5 md:px-7 py-10 font-serif text-[21px]">{t.dashboard.noBooks}</p>
              ) : shownBooks.length === 0 ? (
                <div className="px-5 md:px-7 py-8">
                  <p className="font-serif text-[21px] mb-4">{t.dashboard.bookNotInLibrary}</p>
                  <button onClick={() => openAddBook(bookSearch.trim())} className="btn-primary">{t.dashboard.addNamedBook(bookSearch.trim())}</button>
                </div>
              ) : (
                <ul className="px-5 md:px-7 divide-y divide-line">
                  {shownBooks.map(book => (
                    <li key={book.id} className="py-4">
                      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                        <BookCover title={book.title} url={book.cover_url} />
                        <div className="flex-[1_1_180px] min-w-0">
                          <h2 className="font-serif text-[21px] font-semibold leading-snug"><Highlighted text={book.title} query={bookSearch} /></h2>
                          {book.author && <p className="text-soft mt-0.5"><Highlighted text={book.author} query={bookSearch} /></p>}
                          {!quoteTotals.has(book.id) && <p className="mt-1 text-base text-soft">{t.dashboard.webQuotesShort}</p>}
                        </div>
                        <button onClick={() => goToQuotes(book.id)} className="min-h-[44px] underline underline-offset-4 hover:text-ink-hover">
                          {t.dashboard.quoteTotal(quoteTotals.get(book.id) ?? 0)}
                        </button>
                        {deletingBookId !== book.id && (
                          <button onClick={() => setDeletingBookId(book.id)} className="btn-quiet">{t.dashboard.deleteBook}</button>
                        )}
                      </div>
                      {deletingBookId === book.id && (
                        <div className="mt-3 error-note flex flex-wrap items-center gap-x-4">
                          <p className="flex-[1_1_260px]">{t.dashboard.confirmDeleteBook}</p>
                          <button onClick={() => handleDeleteBook(book.id)} className="btn-danger">{t.dashboard.deleteBook}</button>
                          <button onClick={() => setDeletingBookId(null)} className="btn-quiet">{t.dashboard.keep}</button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {/* Delivery */}
        {tab === 'settings' && (
          <>
            <h1 className="page-title mb-6">{t.dashboard.navDelivery}</h1>
            <div className="panel md:flex">
              <div className="flex-[2] min-w-0 p-5 md:p-8 space-y-7">
                <div className="max-w-[440px]">
                  <label htmlFor="delivery-email" className="label">{t.dashboard.deliveryEmail}</label>
                  <input id="delivery-email" value={deliveryEmail} onChange={e => setDeliveryEmail(e.target.value)} className="input" type="email" />
                </div>
                <div role="group" aria-labelledby="frequency-label">
                  <p id="frequency-label" className="label">{t.dashboard.frequency}</p>
                  <div className="flex flex-wrap gap-2">
                    {(['daily', 'weekly', 'monthly'] as const).map(f => (
                      <button key={f} onClick={() => setFrequency(f)} aria-pressed={frequency === f} className={choiceClass(frequency === f)}>
                        {t.dashboard[f]}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2.5 max-w-[56ch] text-soft">{t.dashboard.freeDeliveryNote}</p>
                </div>
                <div role="group" aria-labelledby="count-label">
                  <p id="count-label" className="label">{t.dashboard.quotesPerDrop}</p>
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button key={n} onClick={() => setQuoteCount(n)} aria-pressed={quoteCount === n} className={choiceClass(quoteCount === n)}>{n}</button>
                    ))}
                  </div>
                </div>
                <div role="group" aria-labelledby="language-label">
                  <p id="language-label" className="label">{t.dashboard.language}</p>
                  <div className="flex flex-wrap gap-2">
                    {(['en', 'zh'] as Language[]).map(l => (
                      <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={choiceClass(lang === l)}>
                        {l === 'en' ? 'English' : '中文'}
                      </button>
                    ))}
                  </div>
                </div>
                {settingsError && <p role="alert" className="error-note">{settingsError}</p>}
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={handleSaveSettings} disabled={saving} className="btn-primary">{t.dashboard.saveSettings}</button>
                  {settingsSaved && <span role="status" className="font-semibold text-success">{t.dashboard.settingsSaved}</span>}
                </div>
              </div>

              <div className="flex-1 min-w-0 p-5 md:p-8 bg-tint space-y-9">
                <section>
                  <h2 className="font-serif text-[21px] font-semibold">{paused ? t.dashboard.emailsPaused : t.dashboard.emailsOn}</h2>
                  <p className="mt-1 mb-4 text-soft">{paused ? t.dashboard.pauseEmailsHint : t.dashboard.emailsOnHint}</p>
                  <button onClick={handleTogglePause} disabled={saving} className="btn-secondary">
                    {paused ? t.dashboard.resumeEmails : t.dashboard.pauseEmails}
                  </button>
                </section>
                <section>
                  <h2 className="font-serif text-[21px] font-semibold">{t.dashboard.sendTestEmail}</h2>
                  <p className="mt-1 mb-4 text-soft">{t.dashboard.testEmailHint}</p>
                  <button onClick={handleTestEmail} disabled={testingEmail} className="btn-secondary">
                    {testingEmail ? t.dashboard.sendingTest : t.dashboard.sendTestEmail}
                  </button>
                  {testEmailResult && (
                    <p role="status" className={`mt-3 font-semibold ${testEmailResult.ok ? 'text-success' : 'text-danger'}`}>{testEmailResult.message}</p>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
