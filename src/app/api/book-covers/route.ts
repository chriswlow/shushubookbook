import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { findCover } from '@/lib/book-cover'

export const maxDuration = 60

const MAX_BOOKS = 8
const AT_ONCE = 2 // Open Library drops connections when asked for more

// Finds and saves covers for the caller's books that were never looked up.
export async function POST(req: Request) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '')
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  )
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bookIds } = await req.json().catch(() => ({}))
  if (!Array.isArray(bookIds) || bookIds.length === 0) return NextResponse.json({ covers: {} })

  const { data: books, error } = await supabase.from('books').select('id, title, author')
    .eq('user_id', user.id).is('cover_url', null).in('id', bookIds.slice(0, MAX_BOOKS))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const covers: Record<string, string> = {}
  const queue = [...(books || [])]
  const lookUp = async (book: { id: string; title: string; author: string | null }) => {
    const cover = await findCover(book.title, book.author)
    if (cover === null) return // left empty, so the next visit tries again
    const { error } = await supabase.from('books').update({ cover_url: cover }).eq('id', book.id).eq('user_id', user.id)
    if (error) console.error('Could not save a cover:', error.message)
    covers[book.id] = cover
  }
  const work = async () => {
    for (let book = queue.shift(); book; book = queue.shift()) await lookUp(book)
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
  return NextResponse.json({ covers })
}
