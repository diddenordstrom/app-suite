/**
 * Preload for a Fartlek server that should think it is another day (see README.md in src/client/fartlek-demo):
 *   FAKE_NOW=2027-03-04T13:10:00Z NODE_OPTIONS="--require <this file>" npx tsx src/server/index.ts
 * The demo's dates are relative to today, so the day decides what its screens show.
 */
/* global process */
const Real = Date;
const offset = Real.parse(process.env.FAKE_NOW) - Real.now();
if (Number.isNaN(offset)) throw new Error("FAKE_NOW must be an ISO date and time");
globalThis.Date = class extends Real {
  constructor(...args) { if (args.length) super(...args); else super(Real.now() + offset); }
  static now() { return Real.now() + offset; }
};
