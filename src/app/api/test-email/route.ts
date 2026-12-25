import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'
import { quoteKey } from '@/lib/quote-text'
import { renderQuoteEmail } from '@/lib/quote-email'
import nodemailer from 'nodemailer'

export async function POST(req: Request) {
  // Verify the user's session via Bearer token
  const authHeader = req.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const supabaseAuth = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  )
  const { data: { user } } = await supabaseAuth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Use service role for data access
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const [{ data: books }, { data: quotes }, { data: settings }] = await Promise.all([
    supabase.from('books').select('*').eq('user_id', user.id),
    supabase.from('quotes').select('*, books(title)').eq('user_id', user.id),
    supabase.from('user_settings').select('*').eq('user_id', user.id).single(),
  ])

  if (!books || books.length === 0) {
    return NextResponse.json({ error: 'Add at least one book before sending a test.' }, { status: 400 })
  }

  const deliveryEmail = settings?.delivery_email || user.email
  if (!deliveryEmail) return NextResponse.json({ error: 'No delivery email configured.' }, { status: 400 })

  const lang = settings?.language || 'en'
  const quoteCount = settings?.quote_count ?? 4
  const isZh = lang === 'zh'

  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  const transporter = nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: { user: process.env.BREVO_USER, pass: process.env.BREVO_SMTP_KEY },
  })

  const bookListText = books.map((b: any) => `${b.title}${b.author ? ` by ${b.author}` : ''}`).join(', ')
  const userQuotesText = quotes && quotes.length > 0
    ? `User's personal highlights:\n${quotes.map((q: any) => `- ${JSON.stringify(q.text)} (from: ${q.books?.title})`).join('\n')}`
    : ''

  const prompt = isZh
    ? `你是一個書摘策展人。用戶讀過這些書：${bookListText}。
${userQuotesText}

任務一——書摘：最多選 ${quoteCount} 句書摘。優先使用用戶的個人畫線，盡量多包含。若需補充，只能引用你 100% 確定是原文、確實出現在書中的句子——若不確定，寧可少選也不要捏造。
重要：如果某本書有中文版（繁體或簡體），請直接引用中文版的原文。只有在該書確實沒有中文版時，才可使用英文原文。
多樣性原則：盡量讓書摘來自不同的書，每本書最多選 1 句。只有在書的數量不足以填滿 ${quoteCount} 句時，才可從同一本書選多句。

任務二——選書推薦：根據用戶的書單，推薦一本他們尚未讀過、但可能會喜歡的書，附上一句推薦理由。

以 JSON 格式回傳：
{"quotes": [{"text": "...", "book": "...", "author": "...", "source": "personal 或 ai"}], "recommendation": {"title": "...", "author": "...", "reason": "..."}}`
    : `You are a thoughtful quote curator. The user has read these books: ${bookListText}.
${userQuotesText}

Task 1 — Quotes: Return up to ${quoteCount} quotes. Always include personal highlights first. For remaining slots, only include verbatim quotes you are 100% certain appear in these books — if unsure, skip the slot rather than risk fabricating. Return as many as you're confident about, up to ${quoteCount}.
Diversity rule: Spread quotes across as many different books as possible — ideally no more than 1 quote per book. Only pick multiple quotes from the same book if there are not enough books to fill all ${quoteCount} slots.

Task 2 — Book recommendation: Based on the user's reading list, recommend ONE book they haven't read yet that they'd likely enjoy. Give a one-sentence reason.

Return ONLY valid JSON:
{"quotes": [{"text": "...", "book": "...", "author": "...", "source": "personal or ai"}], "recommendation": {"title": "...", "author": "...", "reason": "..."}}`

  let quotesToSend: any[] = []
  let recommendation: any = null

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }]
    })
    const content = response.content[0]
    if (content.type === 'text') {
      const clean = content.text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)
      // The AI may drop line breaks when it echoes a highlight, so use the saved text.
      const savedTexts = new Map((quotes || []).map((q: any) => [quoteKey(q.text), q.text]))
      quotesToSend = (parsed.quotes || []).map((q: any) => ({ ...q, text: savedTexts.get(quoteKey(q.text)) ?? q.text }))
      recommendation = parsed.recommendation || null
    }
  } catch (err) {
    console.error('Claude error:', err)
    return NextResponse.json({ error: 'Failed to generate quotes.' }, { status: 500 })
  }

  if (quotesToSend.length === 0) {
    return NextResponse.json({ error: 'No quotes were generated.' }, { status: 500 })
  }

  const emailSubject = isZh ? '📖 [測試] 你的 ShuDrop 書摘' : '📖 [Test] Your ShuDrop'
  const needsMoreNote = quotesToSend.length < quoteCount

  const emailHtml = renderQuoteEmail({
    quotes: quotesToSend,
    recommendation,
    isZh,
    isTest: true,
    moreNote: !needsMoreNote ? null : isZh
      ? { text: '想要更多書摘？', linkText: '加入更多個人畫線' }
      : { text: 'Want more quotes?', linkText: 'Add highlights from your books' },
  })

  try {
    await transporter.sendMail({
      from: `ShuDrop <${process.env.BREVO_SENDER}>`,
      to: deliveryEmail,
      subject: emailSubject,
      html: emailHtml,
    })
    return NextResponse.json({ sent: true, to: deliveryEmail })
  } catch (err: any) {
    console.error('Email error:', err)
    return NextResponse.json({ error: err?.message || 'Failed to send email.' }, { status: 500 })
  }
}
