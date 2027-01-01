/** Three stars joined over a hill, one of them lit. Keep in step with public/stjarnklart-icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path d="M8 17l7-5 9 4" stroke="var(--sky-line)" strokeWidth={1.4} strokeLinecap="round" />
      <circle cx="8" cy="17" r="1.7" fill="var(--sky-line)" /><circle cx="24" cy="16" r="1.7" fill="var(--sky-line)" />
      <path d="M15 5.5l1.4 5.1 5.1 1.4-5.1 1.4L15 18.5l-1.4-5.1L8.5 12l5.1-1.4z" fill="var(--signature)" />
      <path d="M2 27c6-5 11-4 15-2s9 1 13-2v9H2z" fill="var(--hill-near)" />
    </svg>
  );
}
