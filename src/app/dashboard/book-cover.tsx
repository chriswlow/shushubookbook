'use client'

import { useState } from 'react'

const sizes = {
  sm: 'w-8 h-12 text-[0px]',
  md: 'w-[60px] h-[90px] text-[10px] p-1.5',
  lg: 'w-[72px] h-[108px] text-[11px] p-2',
}

// Decorative: the title is always written next to it. Books without a cover
// get a plain one, so that lists stay aligned.
export function BookCover({ title, url, size = 'md' }: { title: string; url?: string | null; size?: keyof typeof sizes }) {
  const [brokenUrl, setBrokenUrl] = useState('')
  const frame = `${sizes[size]} flex-shrink-0 rounded-sm`

  if (url && url !== brokenUrl) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setBrokenUrl(url)}
        className={`${frame} !p-0 object-cover bg-selected ring-1 ring-ink/15`}
      />
    )
  }
  return (
    <span aria-hidden="true" className={`${frame} block overflow-hidden bg-ink border-l-4 border-edge text-white font-serif font-semibold leading-tight break-words`}>
      <span className="line-clamp-5">{title.split(/[:：]/)[0]}</span>
    </span>
  )
}
