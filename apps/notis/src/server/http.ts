/** Thrown from handlers; the app's onError turns it into `{ error }` with the status. */
export class ApiError extends Error {
  constructor(public status: 400 | 404 | 409 | 413, message: string) {
    super(message);
  }
}
