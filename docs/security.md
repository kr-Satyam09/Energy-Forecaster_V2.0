# Security checklist

Status of the backend against the 30-point audit list. "Tested" means an automated test in
`backend/tests/` checks it on every push.

| # | Risk | Status | How |
|---|---|---|---|
| 1 | Broken access control | Done, tested | Server-side `require_user` / `require_admin` on every protected route |
| 2 | IDOR / BOLA | Done, tested | Forecasts and feedback are checked against the signed-in user. Others' items return 404 |
| 3 | Exposed API keys | Done | No keys in code. Secrets come only from environment variables. Gitleaks runs on every push. Open-Meteo needs no key |
| 4 | Price manipulation | Not applicable | Free project, no payments |
| 5 | Negative quantity | Done, tested | All numbers have bounds (floor area 10–500,000 m², bill > 0, days 1–14, readings 0–10M kWh, appliance watts > 0, hours 0–24, months 1–12, at most 60 appliances) |
| 6 | Fake payment | Not applicable | No payments |
| 7 | Coupon abuse | Not applicable | No coupons |
| 8 | Privilege escalation | Done, tested | Role is never accepted from input. Admin comes only from a Google-verified email in `ADMIN_EMAILS`, or from `backend/scripts/make_admin.py`, which needs server access. No default admin account or password exists |
| 9 | Auth / OTP bypass | Done, tested | Argon2 password hashes, rate-limited login, the same error for wrong email and wrong password. No email reset link (so no reset tokens to steal or guess); a forgotten password is reset by the admin from the server side, at a hidden prompt. Every session ends after a password change or admin reset |
| 10 | Prompt injection | Not applicable | No AI/LLM features |
| 11 | XSS | Done, tested | React escapes all text. No `dangerouslySetInnerHTML`. Website CSP: scripts, styles and fonts only from our own origin, images only from us and Google profile photos. API sends `default-src 'none'`. The bill reader adds `'wasm-unsafe-eval'` (compiling its WebAssembly OCR engine; JavaScript `eval` stays blocked) and `worker-src 'self'` (its workers come from our origin, no `blob:` workers); all its files are served by us, never a CDN |
| 12 | Malicious file upload | Not applicable | No uploads. Profile pictures are the Google photo (Google's image host only) or a built-in generated design |
| 13 | Environment variable exposure | Done | `.env` gitignored, only `.env.example` committed, gitleaks in CI |
| 14 | SQL injection | Done | SQLAlchemy ORM with bound parameters only. No raw SQL strings |
| 15 | JWT vulnerabilities | Not applicable | No JWTs. Sessions are random tokens stored hashed in the database |
| 16 | Rate limit bypass / DoS | Done, tested | Per-IP limits on auth, forecast and geocode. 64 KB body limit. Weather results cached |
| 17 | Row-level security bypass | Done, tested | Every query filters by the signed-in user's ID |
| 18 | Predictable tokens | Done | `secrets.token_urlsafe` for sessions, CSRF, OAuth state, nonce and PKCE |
| 19 | CSRF | Done, tested | Signed double-submit token plus Origin check on every POST/PUT/PATCH/DELETE. SameSite=Lax cookies |
| 20 | CORS misconfiguration | Done | No CORS at all: site and API share one origin |
| 21 | SSRF | Done | The server only calls fixed Google and Open-Meteo URLs. User input is never turned into a URL |
| 22 | Insecure sessions | Done, tested | HttpOnly, Secure, SameSite cookies with the `__Host-` prefix in production. New token on every login. Logout deletes the session on the server |
| 23 | OAuth / SSO | Done, tested | Authorization code + PKCE (S256) + state + nonce. ID token signature/audience/issuer/expiry verified. No open redirect. Pre-account-takeover blocked |
| 24 | Prototype pollution | Done | The frontend never deep-merges server or user data into objects. Only fixed keys are read from responses |
| 25 | ReDoS | Done | One simple regex (control characters), with input length capped before it runs |
| 26 | WebSocket hijacking | Not applicable | No WebSockets |
| 27 | Template injection | Not applicable | No server-side templates |
| 28 | Dependency vulnerabilities | Done | `pip-audit` in CI. scikit-learn pinned to the training version |
| 29 | Mass assignment | Done, tested | Every request model uses `extra="forbid"`. Unknown fields are rejected |
| 30 | Security misconfiguration | Done, tested | Production refuses http, SQLite, or a short secret. Docs disabled in production. Security headers on. Errors never show stack traces |

## Data we store

- **Account:** email, optional display name, password hash (local accounts), Google user ID (Google accounts).
- **Forecasts and plans:** inputs and results, so users can see their history. Sign-in is required.
  Locations are rounded to about 100 m.
- **Profile picture:** a link to the Google photo (only `lh3.googleusercontent.com` is accepted), or the number of a built-in design.
- **Appliance plans:** the appliance list and result. Electricity rates for the bill are kept only in the user's browser.
- **Feedback:** rating, actual kWh, comment. Used for training only if the user ticks the opt-in box.
- Users can download all their data (`GET /api/account/export`) and delete their account with everything in it (`DELETE /api/account`).

## Logs

- One JSON line per API request: request ID, method, path, status and time taken. No query
  strings, emails, place names, coordinates, cookies or IP addresses.
- The HTTP client's own logs (which would contain weather URLs with coordinates) are turned down
  to warnings only.
- A test (`test_live_basics.py`) searches for a place and checks that the search, an IP address or a body never reach the log.

## Before going live

- Set `MODEL_SHA256` on Render to the model file's hash, so a swapped model file is refused.
- Run the Google dork searches from the cheat sheet against the live domain.
