// ─── Backend connection ────────────────────────────────────────────────────
// Requests go to this app's own origin; next.config.ts proxies /auth and /api to the backend
// (BACKEND_URL). NEXT_PUBLIC_API_BASE can still point at a backend directly (needs CORS and
// CROSS_SITE_COOKIES=true on the backend), but the proxy is the supported setup.
export const API_BASE: string = (process.env.NEXT_PUBLIC_API_BASE ?? '').trim().replace(/\/+$/, '')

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
