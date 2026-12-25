import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createHash, timingSafeEqual } from 'crypto'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 500
const MIN_TOKEN_LENGTH = 24

const digest = (value: string) => createHash('sha256').update(value).digest()

// Read-only export of ONE user's own highlights, for the video script agent.
// The service role key bypasses row level security, so the user filter below is
// what keeps other users' quotes private. The account comes from the server's
// environment and never from the request.
export async function GET(req: Request) {
  const token = process.env.QUOTES_EXPORT_TOKEN
  const email = process.env.QUOTES_EXPORT_EMAIL?.trim().toLowerCase()
  // A short key could be guessed, so treat it as not configured.
  if (!token || token.length < MIN_TOKEN_LENGTH || !email) {
    return NextResponse.json({ error: 'Export is not configured' }, { status: 503 })
  }

  const authHeader = req.headers.get('authorization') || ''
  if (!timingSafeEqual(digest(authHeader), digest(`Bearer ${token}`))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Optional ?since=<ISO date> returns only highlights added after that time.
  const since = new URL(req.url).searchParams.get('since')
  if (since && Number.isNaN(Date.parse(since))) {
    return NextResponse.json({ error: 'Invalid since date' }, { status: 400 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url: RequestInfo | URL, init?: RequestInit) => fetch(url, { ...init, cache: 'no-store' }) } }
  )

  // Find the account by its sign-in email.
  let userId: string | undefined
  for (let page = 1; !userId; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE_SIZE })
    if (error) {
      console.error('Quote export user lookup failed:', error.message)
      return NextResponse.json({ error: 'Could not look up the account' }, { status: 500 })
    }
    const users: { id: string; email?: string }[] = data.users
    userId = users.find((u) => u.email?.toLowerCase() === email)?.id
    if (users.length < PAGE_SIZE) break
  }
  if (!userId) {
    return NextResponse.json({ error: 'No account uses the configured email' }, { status: 404 })
  }

  // Supabase caps the rows per request, so read in pages.
  const rows: any[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase
      .from('quotes')
      .select('id, text, page_number, source, created_at, books(title, author)')
      .eq('user_id', userId)
      .in('source', ['manual', 'upload'])
    if (since) query = query.gt('created_at', new Date(since).toISOString())

    const { data, error } = await query
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) {
      console.error('Quote export failed:', error.message)
      return NextResponse.json({ error: 'Could not read quotes' }, { status: 500 })
    }
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) break
  }

  const quotes = rows.map((q) => ({
    id: q.id,
    text: q.text,
    page: q.page_number,
    source: q.source,
    created_at: q.created_at,
    book: q.books?.title ?? null,
    author: q.books?.author ?? null,
  }))

  return NextResponse.json({ count: quotes.length, quotes }, { headers: { 'Cache-Control': 'no-store' } })
}
