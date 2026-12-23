/** The Fartlek screens the /fartlek page shows. No Fartlek imports here: the page needs only the names. */
export const SCREENS = ["today", "week", "month", "blocks", "race", "progress", "load", "reps", "same", "muscles", "fuel", "pace", "spice"] as const;
export type ScreenId = (typeof SCREENS)[number];

/** What a screen tells the page around it once it has drawn. */
export const READY = "fartlek-demo-ready";

export const screenUrl = (id: ScreenId, theme?: "dark") => `/fartlek-demo.html?screen=${id}${theme ? `&theme=${theme}` : ""}`;
