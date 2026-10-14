import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, ShieldX } from 'lucide-react'
import Brand from '@/components/Brand'

export default function AuthErrorPage() {
  return <main className="site-container auth-shell reference-grid">
    <header className="auth-header"><Brand /></header>
    <div className="auth-content"><section className="auth-card">
      <ShieldX size={36} strokeWidth={1} className="mx-auto mb-8" aria-hidden="true" />
      <h1>Let&apos;s reconnect.</h1>
      <p>Sign in with Google to open your workspace. Your session may have expired, or this browser may not have a connected account yet.</p>
      <Link href="/login" className="button button-primary">Sign in again <ArrowUpRight size={16} /></Link>
      <Link href="/" className="button button-secondary"><ArrowLeft size={16} /> Back to home</Link>
    </section></div>
  </main>
}
