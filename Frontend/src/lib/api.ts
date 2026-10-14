// ─── Backend connection ────────────────────────────────────────────────────
// Where the frontend finds the Express backend. Resolution order:
//
//   1. NEXT_PUBLIC_API_BASE: an explicit absolute origin always wins. Set it
//      in .env.local for dev, or in vercel.json / the Vercel dashboard to talk
//      to the backend cross-origin (the backend's CORS allowlist must contain
//      this frontend's origin).
//   2. Production with no env set: the empty string, i.e. same-origin
//      relative requests. The `rewrites` in vercel.json proxy /api, /auth,
//      /mail and /all-mails through to the backend, so no CORS is involved and
//      cookies stay first-party.
//   3. Local dev fallback: the port index.js listens on.
//
// NEXT_PUBLIC_* values are inlined at build time, so a change needs a rebuild.
// Resolution is deliberately independent of `window` to keep the value
// identical on the server and the client (no hydration mismatch).

const EXPLICIT_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? '').trim().replace(/\/+$/, '')

export const API_BASE: string =
  EXPLICIT_BASE ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:2002')

// Human-readable form for the settings panel, where '' would render blank.
export const API_BASE_LABEL: string = API_BASE || 'Same origin (proxied to backend)'

// Join the base with a path, tolerating a missing or present leading slash.
export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`
}

let csrfToken = ''
export function setCsrfToken(value: string) { csrfToken = value }

export function apiFetch(input: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (init.method && !['GET', 'HEAD', 'OPTIONS'].includes(init.method.toUpperCase())) {
    headers.set('X-CSRF-Token', csrfToken)
  }
  return fetch(input, { ...init, headers, credentials: 'include', cache: 'no-store' })
}
