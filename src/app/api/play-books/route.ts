import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { driveEmail, driveToken, folderIdFrom, getFolder } from '@/lib/google-drive'
import { syncErrorFor, syncPlayBooks } from '@/lib/play-books-sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const serviceClient = () => createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { global: { fetch: (url: RequestInfo | URL, init?: RequestInit) => fetch(url, { ...init, cache: 'no-store' }) } }
)

async function signedInUser(req: Request) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '')
  if (!token) return null
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const { data: { user } } = await supabase.auth.getUser(token)
  return user
}

// The address to share the Drive folder with.
export async function GET(req: Request) {
  if (!await signedInUser(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  return NextResponse.json({ email: driveEmail() })
}

// With a folder link, connects that folder. Without one, checks for new highlights.
export async function POST(req: Request) {
  const started = Date.now()
  const user = await signedInUser(req)
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const supabase = serviceClient()
  const { folder } = await req.json().catch(() => ({}))

  if (folder !== undefined) {
    const folderId = typeof folder === 'string' ? folderIdFrom(folder) : null
    if (!folderId) return NextResponse.json({ error: 'bad_link' }, { status: 400 })
    let found
    try {
      found = await getFolder(await driveToken(), folderId)
    } catch (err: any) {
      console.error('Could not open the Drive folder:', err?.message || err)
      return NextResponse.json({ error: syncErrorFor(err) }, { status: 400 })
    }
    if (!found) return NextResponse.json({ error: 'not_folder' }, { status: 400 })
    const { error } = await supabase.from('play_books_connections').upsert({
      user_id: user.id, folder_id: found.id, folder_name: found.name, last_synced_at: null, last_error: null,
    }, { onConflict: 'user_id' })
    if (error) {
      console.error('Could not save the Drive folder:', error.message)
      // 23505: the folder already belongs to another ShuDrop account.
      return NextResponse.json({ error: error.code === '23505' ? 'folder_taken' : 'save_failed' }, { status: 400 })
    }
    return NextResponse.json({ connected: true })
  }

  const { data: connection } = await supabase.from('play_books_connections').select('folder_id').eq('user_id', user.id).maybeSingle()
  if (!connection) return NextResponse.json({ error: 'not_connected' }, { status: 400 })
  return NextResponse.json(await syncPlayBooks(supabase, user.id, connection.folder_id, started + 25_000))
}
