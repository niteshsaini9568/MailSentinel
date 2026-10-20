"use client"
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, ShieldX } from 'lucide-react'
import Brand from '@/components/Brand'

const messages: Record<string, string> = {
  state: 'This sign-in attempt expired or its browser session was lost. Start a fresh sign-in below and finish in the same browser.',
  denied: 'Google access was cancelled. Try again when you are ready to connect your Gmail account.',
  code: 'Google did not return a sign-in code. Please start a fresh sign-in.',
  token: 'We could not complete authorization with Google. Please try signing in again.',
  profile: 'We could not confirm your Google account. Please try signing in again.',
  database: 'We could not save your account. Please try again shortly.',
  session: 'We could not save your browser session. Allow cookies for this site and try again.',
  refresh: 'Google did not grant background access. Please reconnect and approve the requested Gmail access.',
  permissions: 'Gmail access was not granted. Sign in again and approve the Gmail permission to connect your inbox.',
}

const defaultMessage = 'We could not finish connecting your account. Start a fresh Google sign-in below.'

function ErrorMessage() {
  const reason = useSearchParams().get('reason')
  return <p role="status">{reason && typeof messages[reason] === 'string' ? messages[reason] : defaultMessage}</p>
}

export default function AuthErrorPage() {
  return <main className="site-container auth-shell reference-grid">
    <header className="auth-header"><Brand /></header>
    <div className="auth-content"><section className="auth-card">
      <ShieldX size={36} strokeWidth={1} className="mx-auto mb-8" aria-hidden="true" />
      <h1>Let&apos;s reconnect.</h1>
      <Suspense fallback={<p role="status">{defaultMessage}</p>}><ErrorMessage /></Suspense>
      <Link href="/login" className="button button-primary">Sign in again <ArrowUpRight size={16} /></Link>
      <Link href="/" className="button button-secondary"><ArrowLeft size={16} /> Back to home</Link>
    </section></div>
  </main>
}
