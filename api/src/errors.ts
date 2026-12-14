/** An error whose message is safe to show the user. */
export class HttpError extends Error {
  constructor(public status: 400 | 401 | 404 | 409 | 410 | 422 | 428 | 502 | 503, message: string) { super(message); }
}
