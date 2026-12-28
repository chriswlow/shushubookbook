import { escapeHtml, quoteToHtml } from '@/lib/quote-text'

const APP_URL = 'https://shushubookbook.vercel.app/dashboard'

const INK = '#14213d'
const SOFT = '#4a5770'
const LINE = '#cbd3df'
const GROUND = '#eaeff5'
const TINT = '#f4f7fa'
const MARKER = '#ffe14d'

const SERIF = `Literata, Georgia, 'Noto Serif TC', 'Songti TC', serif`
const SANS = `'Atkinson Hyperlegible Next', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, 'PingFang TC', 'Microsoft JhengHei', sans-serif`

type EmailQuote = { text: string; book?: string; author?: string; source?: string }
type Recommendation = { title: string; author?: string; reason?: string }

const byline = (author: string | undefined, isZh: boolean) =>
  author ? ` <span style="font-weight:400;color:${SOFT}">${isZh ? '' : 'by '}${escapeHtml(author)}</span>` : ''

// Styles are inline and the layout uses tables because email apps (Outlook
// above all) ignore much of what a browser supports.
export function renderQuoteEmail({ quotes, recommendation, moreNote, isZh, isTest = false }: {
  quotes: EmailQuote[]
  recommendation?: Recommendation | null
  moreNote?: { text: string; linkText: string } | null
  isZh: boolean
  isTest?: boolean
}): string {
  const row = (content: string, style = '') =>
    `<tr><td style="padding:20px 20px 18px;${style}">${content}</td></tr>`

  const quoteRows = quotes.map((q, i) => row(`
          <div style="font-family:${SERIF};font-size:16px;line-height:1.6;color:${INK}">${quoteToHtml(q.text)}</div>
          <div style="margin-top:10px;font-size:14px;line-height:1.5;font-weight:700;color:${INK}">${escapeHtml(q.book || '')}${byline(q.author, isZh)}</div>
          ${q.source === 'personal' ? `<div style="margin-top:6px;font-size:13px;line-height:1.5;color:${INK}"><span style="background-color:${MARKER};padding:1px 5px">${isZh ? '我的畫線' : 'My highlight'}</span></div>` : ''}`,
    i > 0 ? `border-top:1px solid ${LINE};` : '')).join('')

  const noteRow = moreNote ? row(`
          <div style="font-size:14px;line-height:1.55;color:${SOFT}">${escapeHtml(moreNote.text)} <a href="${APP_URL}" style="color:${INK};font-weight:700">${escapeHtml(moreNote.linkText)}</a></div>`,
    `border-top:1px solid ${LINE};`) : ''

  const recommendationRow = recommendation?.title ? row(`
          <div style="font-size:14px;line-height:1.5;color:${SOFT}">${isZh ? '下一本可以讀' : 'You might like to read next'}</div>
          <div style="margin-top:4px;font-family:${SERIF};font-size:16px;line-height:1.45;font-weight:700;color:${INK}">${escapeHtml(recommendation.title)}</div>
          ${recommendation.author ? `<div style="font-size:14px;line-height:1.5;color:${SOFT}">${isZh ? '' : 'by '}${escapeHtml(recommendation.author)}</div>` : ''}
          <div style="margin-top:6px;font-size:14px;line-height:1.55;color:${INK}">${escapeHtml(recommendation.reason || '')}</div>`,
    `border-top:1px solid ${LINE};background-color:${TINT};`) : ''

  // Shown by inboxes next to the subject line.
  const preview = escapeHtml(Array.from((quotes[0]?.text || '').replace(/\s+/g, ' ')).slice(0, 120).join(''))

  return `<!DOCTYPE html>
<html lang="${isZh ? 'zh-Hant' : 'en'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>ShuDrop</title>
</head>
<body style="margin:0;padding:0;-webkit-text-size-adjust:100%;text-size-adjust:100%;background-color:${GROUND};color:${INK};font-family:${SANS}">
  <div style="display:none;max-height:0;overflow:hidden">${preview}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${GROUND};font-family:${SANS}">
    <tr><td align="center" style="padding:20px 12px 28px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;text-align:left">
        ${isTest ? `<tr><td style="padding:0 4px 12px;font-size:14px;line-height:1.5;font-weight:700;color:${INK}">${isZh ? '這是一封測試郵件，並非正式寄送。' : 'This is a test email, not your scheduled drop.'}</td></tr>` : ''}
        <tr><td style="padding:0 4px 12px;font-family:${SERIF};font-size:18px;line-height:1.3;font-weight:700;color:${INK}">ShuDrop</td></tr>
        <tr><td>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff;border:1px solid ${LINE};border-radius:10px;border-collapse:separate;overflow:hidden">
            ${quoteRows}${noteRow}${recommendationRow}
          </table>
        </td></tr>
        <tr><td style="padding:16px 4px 0;font-size:13px;line-height:1.6;color:${SOFT}">
          ${isZh ? '由 AI 策展。' : 'Curated by AI.'}
          <a href="${APP_URL}?tab=settings" style="color:${INK}">${isZh ? '更改寄送設定或暫停' : 'Change delivery settings or pause'}</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}
