/** A bowl on a masthead rule, steaming. Keep in step with public/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="5 5 22 22" fill="none" stroke="currentColor" strokeLinecap="square" className={className} aria-hidden="true">
      <path d="M7 16h18" strokeWidth={2.4} />
      <path d="M8.5 17.5a7.5 7.5 0 0 0 15 0z" fill="currentColor" stroke="none" />
      <path d="M12 12V9.5M16 12V7.5M20 12V9.5" strokeWidth={1.6} />
    </svg>
  );
}
