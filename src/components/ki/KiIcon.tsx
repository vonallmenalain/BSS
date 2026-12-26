/** Sprechblase mit Funken – dasselbe Zeichen wie im «Manager». */
export function KiIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H9l-4 2.5V17a7.5 7.5 0 0 1-1-3.5V12a7.5 7.5 0 0 1 7.5-7.5h1"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 2.5c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3Z"
        fill="currentColor"
      />
    </svg>
  )
}
