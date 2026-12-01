# ADR 0004: CSRF protection with an Origin check and SameSite cookies

- Status: accepted
- Date: week 3

## Context

Cookie authentication needs protection against cross-site request forgery: another site makes the victim's browser send a state-changing request with the victim's cookie.

## Options

1. Synchronizer or double-submit token: the server issues a token; the client echoes it in a header.
2. Origin check: browsers send the `Origin` header on every cross-origin request and on same-origin POST/PATCH/DELETE. Scripts cannot change it.
3. SameSite cookies alone.

## Decision

`SameSite=Lax` session cookie AND an Origin allowlist check on every unsafe method (`POST`, `PATCH`, `PUT`, `DELETE`). A cookie request without `Origin` must have `Sec-Fetch-Site: same-origin`, else 403.

## Reasons

- No token plumbing in the web app (no extra request, no token in forms, no cache problems).
- Two independent layers: Lax blocks the cookie on cross-site sub-requests; the Origin check blocks what Lax lets through (same-site but cross-origin sub-domains, older browsers).
- OWASP lists Origin verification as a valid primary defense when combined with SameSite.

## Consequences

- Non-browser clients that use the cookie must send `Origin` (our tests do).
- If we ever serve the API to many dynamic origins, we would switch to double-submit tokens.
