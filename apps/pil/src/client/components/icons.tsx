import type { ReactNode } from "react";

function Icon({ children, className = "size-5" }: { children: ReactNode; className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

export const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const PencilIcon = () => <Icon><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></Icon>;
export const ArchiveIcon = () => <Icon><path d="M4 7h16v3H4zM6 10v9h12v-9M10 14h4" /></Icon>;
export const RestoreIcon = () => <Icon><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" /></Icon>;
export const ChevronIcon = ({ open }: { open: boolean }) => <Icon className={`size-5 transition-transform ${open ? "rotate-90" : ""}`}><path d="M9 6l6 6-6 6" /></Icon>;
export const QrIcon = () => (
  <Icon className="size-[18px]"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2" /></Icon>
);
export const ArrowUpIcon = () => <Icon><path d="M12 19V5M6 11l6-6 6 6" /></Icon>;
export const ArrowDownIcon = () => <Icon><path d="M12 5v14M6 13l6 6 6-6" /></Icon>;
export const CloseIcon = () => <Icon><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const BackIcon = () => <Icon className="size-[18px]"><path d="M15 6l-6 6 6 6" /></Icon>;
export const TrainingIcon = () => <Icon><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7" /><path d="M20 4v4.7h-4.7" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3" /><path d="M4 20v-4.7h4.7" /></Icon>;
/** A small phone: a player following the match on their own phone. */
export const PhoneIcon = ({ className = "size-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="6.5" y="2.5" width="11" height="19" rx="3" fill="currentColor" fillOpacity="0.2" /><path d="M10.5 18h3" />
  </svg>
);
