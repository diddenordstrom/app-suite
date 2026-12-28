/**
 * Whose turn it is to choose. A club has a queue of members and the month that belongs to the first of them; the
 * others get the months after. When a month has passed, its member goes last. Pure, so it can be tested without a clock.
 */

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** A club started late in a month gets its first book for the next one. */
export const firstMonth = (today: string) => (Number(today.slice(8)) >= 20 ? addMonths(today.slice(0, 7), 1) : today.slice(0, 7));

/** Move the queue on until its first month is this month or later. */
export function settle(queue: number[], turnMonth: string, thisMonth: string): { queue: number[]; turnMonth: string } {
  let q = queue;
  let m = turnMonth;
  while (m < thisMonth) {
    if (q.length) q = [...q.slice(1), q[0]];
    m = addMonths(m, 1);
  }
  return { queue: q, turnMonth: m };
}

export const monthOf = (queue: number[], turnMonth: string, id: number) => addMonths(turnMonth, queue.indexOf(id));
