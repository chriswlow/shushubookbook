import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { syncPlayBooks } from '@/lib/play-books-sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Daily job. Runs before prepare-quotes so new highlights can go in the next email.
export async function GET(req: Request) {
  const deadline = Date.now() + 25_000
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { global: { fetch: (url: RequestInfo | URL, init?: RequestInit) => fetch(url, { ...init, cache: 'no-store' }) } }
  )
  // Whoever waited longest goes first, so running out of time never skips the same person twice.
  const { data: connections, error } = await supabase.from('play_books_connections')
    .select('user_id, folder_id').order('last_synced_at', { ascending: true, nullsFirst: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let imported = 0
  let toReview = 0
  for (const connection of connections || []) {
    if (Date.now() > deadline) break
    const result = await syncPlayBooks(supabase, connection.user_id, connection.folder_id, deadline)
    imported += result.imported
    toReview += result.toReview
  }
  return NextResponse.json({ imported, toReview })
}
