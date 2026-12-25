// The mark is an open book with a drop cut out of the middle.
// Keep the shape in step with src/app/icon.svg, the browser tab icon.
export default function Logo() {
  return (
    <span className="inline-flex items-center gap-1.5 sm:gap-2.5 font-serif text-xl sm:text-[25px] font-bold">
      <svg viewBox="2 9 60 49" className="h-[19px] sm:h-[27px] w-auto shrink-0" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M2 11C14 8.5 25.5 10 32 16C38.5 10 50 8.5 62 11V53C50 50.5 38.5 52 32 58C25.5 52 14 50.5 2 53ZM32 21.5C32 21.5 21.5 32 21.5 39.2A10.5 10.5 0 0 0 42.5 39.2C42.5 32 32 21.5 32 21.5Z" />
      </svg>
      ShuDrop
    </span>
  )
}
