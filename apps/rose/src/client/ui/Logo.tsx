/** A cairn, the stones that mark a trail. Keep in step with public/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="currentColor" className={className} aria-hidden="true">
      <path d="M1.5 24.5l1-4.5 3.5-1.5 3 1.5.8 4.5z" /><path d="M11 24.5l.5-5 3.5-1 3 1.5.5 4.5z" /><path d="M19.7 24.5l.6-4.3 3-1.7 2.7 2 .8 4z" /><path d="M5.5 17l1.5-4 4-1 2.2 1.5-.4 3.5z" /><path d="M14.2 17l.6-4 3.7-1.3 3.5 2 .8 3.3z" /><path d="M10.2 10.5l1-4.5 3-2.3 3.2 2.6.9 4.2z" />
    </svg>
  );
}
