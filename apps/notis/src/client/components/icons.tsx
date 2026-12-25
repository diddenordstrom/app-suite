import type { ReactNode } from "react";

const icon = (d: ReactNode) => function Icon({ className = "size-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{d}</svg>;
};
export const MicIcon = icon(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>);
export const PenIcon = icon(<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />);
export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const SearchIcon = icon(<><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></>);
export const GearIcon = icon(<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>);
export const TrashIcon = icon(<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />);
export const LinkIcon = icon(<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const PictureIcon = icon(<><rect x="3.5" y="5" width="17" height="14" rx="1.500" /><circle cx="9" cy="10" r="1.600" /><path d="M4 17l5-4 3.500 3 3-2.500 5 4" /></>);
export const CalendarIcon = icon(<><rect x="4" y="5.500" width="16" height="14.500" rx="1.500" /><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4" /></>);
export const BellIcon = icon(<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4" />);
