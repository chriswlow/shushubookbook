import { createSign } from 'crypto'

// ShuDrop reads Drive as its own Google service account. It can open only the
// folders that people share with its email address.

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export type DriveDoc = { id: string; name: string; modifiedTime: string }

export class DriveError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function credentials(): { client_email: string; private_key: string } | null {
  try {
    const key = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_KEY || '')
    return key.client_email && key.private_key ? key : null
  } catch {
    return null
  }
}

export const driveEmail = (): string | null => credentials()?.client_email ?? null

export function folderIdFrom(link: string): string | null {
  const value = link.trim()
  return value.match(/\/folders\/([\w-]{10,})/)?.[1] ?? value.match(/[?&]id=([\w-]{10,})/)?.[1] ?? value.match(/^[\w-]{10,}$/)?.[0] ?? null
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

export async function driveToken(): Promise<string> {
  const key = credentials()
  if (!key) throw new DriveError(500, 'GOOGLE_SERVICE_ACCOUNT_KEY is missing or not valid JSON')
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    cache: 'no-store',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) throw new DriveError(500, `Google sign-in failed: ${data.error_description || data.error || res.status}`)
  return data.access_token
}

async function driveGet(token: string, path: string): Promise<Response> {
  const res = await fetch(`${DRIVE}${path}`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new DriveError(res.status, data.error?.message || `Google Drive answered ${res.status}`)
  }
  return res
}

export async function getFolder(token: string, folderId: string): Promise<{ id: string; name: string } | null> {
  const res = await driveGet(token, `/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed&supportsAllDrives=true`)
  const file = await res.json()
  return file.mimeType === 'application/vnd.google-apps.folder' && !file.trashed ? { id: file.id, name: file.name } : null
}

export async function listDocs(token: string, folderId: string): Promise<DriveDoc[]> {
  const docs: DriveDoc[] = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and mimeType = 'application/vnd.google-apps.document' and trashed = false`,
      fields: 'nextPageToken,files(id,name,modifiedTime)',
      orderBy: 'modifiedTime',
      pageSize: '200',
      ...(pageToken ? { pageToken } : {}),
    })
    const data = await (await driveGet(token, `?${params}`)).json()
    docs.push(...(data.files || []))
    pageToken = data.nextPageToken || ''
  } while (pageToken)
  return docs
}

export async function downloadDocx(token: string, fileId: string): Promise<ArrayBuffer> {
  return (await driveGet(token, `/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(DOCX)}`)).arrayBuffer()
}
