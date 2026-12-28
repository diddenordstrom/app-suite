import type { ReactNode } from "react";

const icon = (children: ReactNode) => function Icon({ className = "size-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
};
export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const UpIcon = icon(<path d="M12 19V5M6 11l6-6 6 6" />);
export const PhotoIcon = icon(<><rect x="3.5" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M4 17l5-4 3.5 2.5L16 12l4.5 4" /></>);
export const SearchIcon = icon(<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>);
export const CheckIcon = icon(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const UndoIcon = icon(<path d="M8 5L4 9l4 4M4.5 9H14a5 5 0 010 10h-4" />);
export const LockIcon = icon(<><rect x="5.5" y="11" width="13" height="9" rx="2.5" /><path d="M8.5 11V8a3.5 3.5 0 017 0v3" /></>);
export const UnlockIcon = icon(<><rect x="5.5" y="11" width="13" height="9" rx="2.5" /><path d="M8.5 11V7.5a3.5 3.5 0 016.7-1.4" /></>);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />);
