/** Pil's mark: a dart as a line icon in the signature colour (stroke is currentColor). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="none" stroke="var(--signature)" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 23 L23 9" strokeWidth="3.2" />
      <path d="M23 9 L27 5" strokeWidth="1.8" />
      <path d="M9 23 L5 27 M9 23 L5 19 M9 23 L13 27" strokeWidth="1.8" />
    </svg>
  );
}
