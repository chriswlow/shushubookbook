'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { translations, type Language } from '@/lib/translations'

function AuthPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [lang, setLang] = useState<Language>('en')
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState('')
  const t = translations[lang]
  const supabase = createClient()

  useEffect(() => {
    if (searchParams.get('mode') === 'signup') setMode('signup')
  }, [searchParams])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    if (mode === 'signup') {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) setError(error.message)
      else setSuccess('Check your email to confirm your account!')
    } else if (mode === 'forgot') {
      const redirectTo = `${window.location.origin}/auth/reset-password`
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) setError(error.message)
      else setSuccess(t.auth.resetEmailSent)
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError(error.message)
      else router.push('/dashboard')
    }
    setLoading(false)
  }

  const switchToForgot = () => {
    setMode('forgot')
    setError('')
    setSuccess('')
  }

  const switchToSignIn = () => {
    setMode('signin')
    setError('')
    setSuccess('')
  }

  return (
    <div className="min-h-screen flex flex-col">
      <nav className="flex items-center justify-between px-6 py-5 max-w-5xl mx-auto w-full">
        <Link href="/" className="font-serif text-[25px] font-bold">ShuDrop</Link>
        <button
          onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
          className="btn-quiet"
        >
          {lang === 'en' ? '中文' : 'EN'}
        </button>
      </nav>

      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-6">
            <h1 className="page-title mb-2">
              {mode === 'forgot' ? t.auth.forgotPassword : mode === 'signin' ? t.auth.signIn : t.auth.signUp}
            </h1>
            {mode !== 'forgot' && (
              <p className="text-soft">
                {mode === 'signin' ? t.auth.noAccount : t.auth.hasAccount}{' '}
                <button
                  onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
                  className="text-ink underline underline-offset-4"
                >
                  {mode === 'signin' ? t.auth.signUp : t.auth.signIn}
                </button>
              </p>
            )}
          </div>

          {success ? (
            <div className="panel p-6 space-y-4">
              <p>{success}</p>
              {mode === 'forgot' && (
                <button
                  onClick={switchToSignIn}
                  className="underline underline-offset-4"
                >
                  {t.auth.backToSignIn}
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="panel p-6 space-y-4">
              {error && (
                <div role="alert" className="error-note">
                  {error}
                </div>
              )}
              <div>
                <label htmlFor="email" className="label">
                  {t.auth.email}
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="input"
                  required
                />
              </div>
              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="password" className="font-semibold">
                      {t.auth.password}
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={switchToForgot}
                        className="btn-quiet"
                      >
                        {t.auth.forgotPassword}
                      </button>
                    )}
                  </div>
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="input"
                    required
                    minLength={6}
                  />
                </div>
              )}
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading
                  ? t.auth.loading
                  : mode === 'forgot'
                  ? t.auth.sendResetLink
                  : mode === 'signin'
                  ? t.auth.signIn
                  : t.auth.signUp}
              </button>
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={switchToSignIn}
                  className="btn-quiet w-full justify-center"
                >
                  {t.auth.backToSignIn}
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export default function AuthPage() {
  return (
    <Suspense>
      <AuthPageContent />
    </Suspense>
  )
}
