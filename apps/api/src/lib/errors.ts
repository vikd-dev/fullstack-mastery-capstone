// One error class for every "expected" failure.
// The error handler turns it into an RFC 9457 problem+json response.
export class AppError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail: string | undefined;

  constructor(status: number, title: string, detail?: string, type?: string) {
    super(detail ?? title);
    this.name = 'AppError';
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.type = type ?? `https://taskflow.example.com/problems/${slug(title)}`;
  }
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export const badRequest = (detail?: string) => new AppError(400, 'Bad Request', detail);
export const unauthorized = (detail?: string) => new AppError(401, 'Unauthorized', detail);
export const forbidden = (detail?: string) => new AppError(403, 'Forbidden', detail);
export const notFound = (detail?: string) => new AppError(404, 'Not Found', detail);
export const conflict = (detail?: string) => new AppError(409, 'Conflict', detail);
export const preconditionFailed = (detail?: string) =>
  new AppError(412, 'Precondition Failed', detail);
export const unprocessable = (detail?: string) =>
  new AppError(422, 'Unprocessable Content', detail);
export const preconditionRequired = (detail?: string) =>
  new AppError(428, 'Precondition Required', detail);
