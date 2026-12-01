import { badRequest, preconditionRequired } from './errors.ts';

// If-Match: "3"  or  W/"3"  ->  3
export function parseIfMatch(header: string | undefined): number {
  if (!header) throw preconditionRequired('Send If-Match with the ETag you read.');
  const m = /^(?:W\/)?"(\d+)"$/.exec(header.trim());
  if (!m) throw badRequest('If-Match must look like "3".');
  return Number(m[1]);
}
