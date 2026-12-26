/** Thrown from handlers; the app's onError turns it into `{ error }` with the status. */
export class ApiError extends Error {
  // 424 and not 502 when another server lets us down: Cloudflare replaces a 502 with a page of its own.
  constructor(public status: 400 | 403 | 404 | 409 | 413 | 424, message: string) {
    super(message);
  }
}
export const bad = (msg: string) => new ApiError(400, msg);
