/** A masthead rule over a sound wave: what was said, set in print. Keep in step with public/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="5 5 22 22" fill="none" stroke="currentColor" strokeLinecap="square" className={className} aria-hidden="true">
      <path d="M7 8h18" strokeWidth={2.4} />
      <path d="M7 11.2h18" strokeWidth={0.9} />
      <path d="M8 18v3M12 15.5v8M16 13.5v12M20 16.5v6M24 18v3" strokeWidth={2} />
    </svg>
  );
}
