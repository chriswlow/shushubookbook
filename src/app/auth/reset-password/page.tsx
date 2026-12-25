'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { translations, type Language } from '@/lib/translations'

function ResetPasswordContent() {
  const router = useRouter()
  const [lang, setLang] = useState<Language>('en')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const t = translations[lang]
  const supabase = createClient()

  useEffect(() => {
    // Supabase processes the recovery token from the URL hash automatically
    // via the onAuthStateChange listener in the client
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        // User is now in password recovery mode — form is ready
      }
    })
    return () => subscription.unsubscribe()
  }, [supabase])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError(t.auth.passwordMismatch)
      return
    }

    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setError(error.message)
    } else {
      setSuccess(true)
      setTimeout(() => router.push('/dashboard'), 2000)
    }
    setLoading(false)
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
              {t.auth.resetPassword}
            </h1>
          </div>

          {success ? (
            <div className="panel p-6">
              {t.auth.passwordUpdated}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="panel p-6 space-y-4">
              {error && (
                <div role="alert" className="error-note">
                  {error}
                </div>
              )}
              <div>
                <label htmlFor="new-password" className="label">
                  {t.auth.newPassword}
                </label>
                <input
                  id="new-password"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="input"
                  required
                  minLength={6}
                />
              </div>
              <div>
                <label htmlFor="confirm-password" className="label">
                  {t.auth.confirmPassword}
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="input"
                  required
                  minLength={6}
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? t.auth.loading : t.auth.resetPassword}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordContent />
    </Suspense>
  )
}
