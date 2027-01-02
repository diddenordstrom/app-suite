import type { ReactNode } from "react";

const icon = (d: ReactNode) => function Icon({ className = "size-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{d}</svg>;
};
/** Filled when it is a favourite. */
export const HeartIcon = ({ on, className = "size-6" }: { on: boolean; className?: string }) => (
  <svg viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" className={className} aria-hidden="true"><path d="M12 20C6 15.8 3.5 12.6 3.5 9.2A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8.5 1.8C20.5 12.6 18 15.8 12 20z" /></svg>
);
export const BackIcon = icon(<path d="M15 5l-7 7 7 7" />);
export const NextIcon = icon(<path d="M9 5l7 7-7 7" />);
export const CloseIcon = icon(<path d="M7 7l10 10M17 7L7 17" />);
export const SearchIcon = icon(<><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></>);
export const GearIcon = icon(<><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>);
export const PenIcon = icon(<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const MinusIcon = icon(<path d="M5 12h14" />);
export const CheckIcon = icon(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const MoveIcon = icon(<path d="M8 4v15M4.5 15.5L8 19l3.5-3.5M16 20V5M12.5 8.5L16 5l3.5 3.5" />);
export const TonightIcon = icon(<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-7M17 14c-1.8 0-2.5-1.8-2.5-4.5S15.5 3 17 3z" />);
export const WeekIcon = icon(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>);
export const ShopIcon = icon(<><path d="M5 9h14l-1.3 10.5H6.3z" /><path d="M8.5 9L11 3.5M15.5 9L13 3.5" /></>);
export const BookIcon = icon(<path d="M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2zM12 6.5V20" />);
