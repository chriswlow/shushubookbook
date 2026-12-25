import { authorFits, sameFullTitle, sameMainTitle, shorterTitles } from '@/lib/book-match'

const mainTitle = (title: string) => title.split(/[:：(（]| [-–—] /)[0].trim() || title.trim()

type Candidate = { title: string; author: string; cover: string }

const getJson = async (url: string, attempts = 2): Promise<any> => {
  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
    return await res.json()
  } catch (err) {
    if (attempts <= 1) throw err
    await new Promise(resolve => setTimeout(resolve, 700))
    return getJson(url, attempts - 1)
  }
}

async function openLibrary(query: string): Promise<Candidate[]> {
  const params = new URLSearchParams({ q: query, fields: 'title,subtitle,author_name,cover_i', limit: '20' })
  const data = await getJson(`https://openlibrary.org/search.json?${params}`)
  return (data.docs || []).filter((d: any) => d.cover_i > 0).map((d: any) => ({
    title: d.subtitle ? `${d.title}: ${d.subtitle}` : d.title || '',
    author: (d.author_name || []).join(' '),
    cover: `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`,
  }))
}

async function googleBooks(title: string, author: string): Promise<Candidate[]> {
  const params = new URLSearchParams({
    q: `intitle:${mainTitle(title)}${author ? ` inauthor:${author}` : ''}`,
    fields: 'items/volumeInfo(title,subtitle,authors,imageLinks/thumbnail)',
    maxResults: '10',
  })
  // Works without a key, but on a quota shared with everyone else.
  if (process.env.GOOGLE_BOOKS_API_KEY) params.set('key', process.env.GOOGLE_BOOKS_API_KEY)
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, 1)
  return (data.items || []).map((i: any) => i.volumeInfo).filter((v: any) => v?.imageLinks?.thumbnail).map((v: any) => ({
    title: v.subtitle ? `${v.title}: ${v.subtitle}` : v.title || '',
    author: (v.authors || []).join(' '),
    cover: v.imageLinks.thumbnail.replace('http://', 'https://'),
  }))
}

// The cover's address, '' when no source has one, or null when a source could
// not be reached and it is worth trying again later.
export async function findCover(title: string, author: string | null): Promise<string | null> {
  const sources = [
    () => openLibrary(`${mainTitle(title)} ${author || ''}`.trim()),
    // The author may be written differently there, such as with a middle initial.
    ...(author ? [() => openLibrary(shorterTitles(title)[0] ?? title)] : []),
    () => googleBooks(title, author || ''),
  ]
  let unreachable = false
  for (const source of sources) {
    try {
      const candidates = (await source()).filter(c => authorFits(c.author, author))
      const match = candidates.find(c => sameFullTitle(c.title, title)) ?? candidates.find(c => sameMainTitle(c.title, title))
      if (match) return match.cover
    } catch (err: any) {
      console.error('Cover lookup failed:', err?.message || err)
      unreachable = true
    }
  }
  return unreachable ? null : ''
}
