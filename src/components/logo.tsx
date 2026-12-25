// The mark is a book whose opening quote marks are two falling drops.
// Keep the shapes in step with src/app/icon.svg, the browser tab icon.
export default function Logo() {
  return (
    <span className="inline-flex items-center gap-1.5 sm:gap-2.5 font-serif text-[21px] sm:text-[25px] font-bold">
      <svg viewBox="6 2 52 60" className="h-[26px] sm:h-[30px] w-auto shrink-0" aria-hidden="true">
        <path fill="#14213d" d="M14 2H54A4 4 0 0 1 58 6V58A4 4 0 0 1 54 62H14A8 8 0 0 1 6 54V10A8 8 0 0 1 14 2Z" />
        <path fill="#fff" d="M15.5 49H58V56H15.5A3.5 3.5 0 0 1 15.5 49Z" />
        <path fill="#ffe14d" d="M28.14 14.91C18.59 19.47 13.2 26.95 13.2 34A8.3 8.3 0 1 0 29.8 34C29.8 27.77 23.57 24.87 28.14 14.91ZM48.94 14.91C39.39 19.47 34 26.95 34 34A8.3 8.3 0 1 0 50.6 34C50.6 27.77 44.38 24.87 48.94 14.91Z" />
      </svg>
      ShuDrop
    </span>
  )
}
