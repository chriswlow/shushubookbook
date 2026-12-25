'use client'

import { useState } from 'react'
import Link from 'next/link'
import { translations, type Language } from '@/lib/translations'

export default function HomePage() {
  const [lang, setLang] = useState<Language>('en')
  const t = translations[lang]

  return (
    <div className="min-h-screen" lang={lang === 'zh' ? 'zh-Hant' : 'en'}>
      <nav className="flex flex-wrap items-center justify-between gap-x-2 px-4 sm:px-8 py-4 max-w-[1184px] mx-auto">
        <span className="font-serif text-[25px] font-bold">ShuDrop</span>
        <div className="flex items-center sm:gap-3 whitespace-nowrap">
          <button onClick={() => setLang(lang === 'en' ? 'zh' : 'en')} className="btn-quiet">
            {lang === 'en' ? '中文' : 'EN'}
          </button>
          <Link href="/auth" className="btn-quiet">{t.nav.signIn}</Link>
          <Link href="/auth?mode=signup" className="btn-primary">{t.nav.signUp}</Link>
        </div>
      </nav>

      <main>
        <section className="max-w-[1184px] mx-auto px-4 sm:px-8 pt-12 pb-16 md:pt-20 md:pb-24 grid md:grid-cols-2 gap-12 items-center">
          <div>
            <h1 className="font-serif text-4xl md:text-[52px] font-semibold !leading-[1.15] mb-8">{t.hero.tagline}</h1>
            <Link href="/auth?mode=signup" className="btn-primary text-lg px-7 min-h-[56px]">{t.hero.cta}</Link>
            <p className="mt-5 text-soft max-w-[44ch]">
              {t.hero.subCta.split('@BenDanLife')[0]}
              <a href="https://www.instagram.com/bendanlife" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">@BenDanLife</a>
              {t.hero.subCta.split('@BenDanLife')[1]}
            </p>
          </div>

          <figure className="panel p-7 md:p-9" lang="en">
            <blockquote className="font-serif text-2xl md:text-[28px] !leading-normal">
              Not all those who <mark className="bg-marker text-ink rounded-sm shadow-[0_0_0_2px_#ffe14d]">wander</mark> are lost.
            </blockquote>
            <figcaption className="mt-5 text-soft">
              <span className="font-bold text-ink">The Fellowship of the Ring</span> by J.R.R. Tolkien
            </figcaption>
          </figure>
        </section>

        <section className="bg-white border-t-2 border-ink py-16 md:py-20">
          <div className="max-w-[1184px] mx-auto px-4 sm:px-8">
            <h2 className="page-title mb-10">{t.features.title}</h2>
            <ol className="grid md:grid-cols-3 gap-10">
              {[t.features.one, t.features.two, t.features.three].map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span aria-hidden="true" className="font-serif text-3xl font-semibold leading-none">{i + 1}</span>
                  <div>
                    <h3 className="font-serif text-[21px] font-semibold leading-snug mb-1.5">{step.title}</h3>
                    <p className="text-soft">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="py-10 px-4 text-center text-soft bg-white border-t border-line">
        <span className="font-serif font-bold text-ink">ShuDrop</span> {t.hero.powered}
      </footer>
    </div>
  )
}
