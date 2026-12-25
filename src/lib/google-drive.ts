// Reads a Drive folder that is shared as "Anyone with the link". No Google
// account or key is involved, so ShuDrop sees only what the link opens.
//
// Google has no official way to list such a folder without a key. This uses
// the page Google serves for embedding a folder in a website, so the list can
// stop working if Google changes that page.

export type DriveDoc = { id: string; name: string }

export class DriveError extends Error {
  constructor(public reason: 'not_shared' | 'google', message: string) { super(message) }
}

export function folderIdFrom(link: string): string | null {
  const value = link.trim()
  return value.match(/\/folders\/([\w-]{10,})/)?.[1] ?? value.match(/[?&]id=([\w-]{10,})/)?.[1] ?? value.match(/^[\w-]{10,}$/)?.[0] ?? null
}

const get = (url: string, redirect: RequestRedirect) =>
  fetch(url, { cache: 'no-store', redirect, signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en' } })

const htmlToText = (html: string) => html
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .trim()

export async function readFolder(folderId: string): Promise<{ name: string; docs: DriveDoc[] }> {
  const res = await get(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}`, 'manual')
  if (res.status === 429 || res.status >= 500) throw new DriveError('google', `Drive answered ${res.status} for the folder`)
  // A private folder leads to a sign-in page or an error.
  if (res.status !== 200) throw new DriveError('not_shared', `Drive answered ${res.status} for the folder`)
  const html = await res.text()
  const docs = new Map<string, DriveDoc>()
  for (const [, attributes, content] of Array.from(html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi))) {
    const id = attributes.match(/https:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([\w-]{20,})/)?.[1]
    if (id) docs.set(id, { id, name: htmlToText(content) })
  }
  return { name: htmlToText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''), docs: Array.from(docs.values()) }
}

export async function downloadDocx(fileId: string): Promise<Uint8Array> {
  const res = await get(`https://docs.google.com/document/d/${encodeURIComponent(fileId)}/export?format=docx`, 'follow')
  if (!res.ok) throw new DriveError('google', `Drive answered ${res.status} for document ${fileId}`)
  const data = new Uint8Array(await res.arrayBuffer())
  // Word files are zip files. Anything else is a sign-in or "too many requests" page.
  if (data[0] !== 0x50 || data[1] !== 0x4b) throw new DriveError('google', `Document ${fileId} did not download`)
  return data
}
