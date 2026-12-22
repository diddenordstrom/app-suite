type P = { className?: string };
const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** Small line icons for the Fartlek and Kvitt pages, drawn like ../icons.tsx. */
export const Gift = ({ className }: P) => (
  <svg {...base} className={className}>
    <path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13" />
    <path d="M12 7C10.5 4 7 4 7 5.8 7 7 9 7 12 7Zm0 0c1.5-3 5-3 5-1.2C17 7 15 7 12 7Z" />
  </svg>
);
export const Code = ({ className }: P) => (
  <svg {...base} className={className}><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" /></svg>
);
export const ArrowLeft = ({ className }: P) => (
  <svg {...base} strokeWidth={2.2} className={className}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
);
export const Chevron = ({ className }: P) => (
  <svg {...base} strokeWidth={2.2} className={className}><path d="m6 9 6 6 6-6" /></svg>
);
export const Plus = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 4v16M4 12h16" /></svg>
);
export const Menu = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 8h16M4 16h16" /></svg>
);
export const Moon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
);
export const Sun = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
);
export const Star = ({ className }: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}><path d="m12 1.8 3.1 6.7 7.3.8-5.5 4.9 1.6 7.2-6.5-3.7-6.5 3.7L7.1 14.2 1.6 9.3l7.3-.8z" /></svg>
);
/** A paper note with a folded corner: the logo of Lapp Store. */
export const Note = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 4h16v10l-6 6H4zM20 14h-6v6M8 9h8M8 13h3" /></svg>
);
