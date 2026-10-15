"use client"
import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Loader2, ShieldCheck } from 'lucide-react'
import { apiUrl } from '@/lib/api'
import Brand from '@/components/Brand'

const GoogleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
  </svg>
)


export default function LoginPage() {
  const [loading, setLoading] = useState(false)
  function handleGoogle() { setLoading(true); window.location.href = apiUrl('/auth/google') }
  return <main className="auth-shell site-container reference-grid">
    <header className="auth-header"><Brand /><Link href="/demo" className="button button-secondary button-small">Try PhishTrace <ArrowUpRight size={14} /></Link></header>
    <div className="auth-content"><section className="auth-card">
      <ShieldCheck size={36} strokeWidth={1} className="mx-auto mb-8" aria-hidden="true" />
      <h1>Your inbox.<br />A little more intelligent.</h1>
      <p>Connect Gmail to organise new messages, automate everyday replies, and review the evidence behind suspicious mail.</p>
      <button className="button button-primary" onClick={handleGoogle} disabled={loading}>
        {loading ? <Loader2 size={18} className="animate-spin" /> : <GoogleIcon />}{loading ? 'Connecting to Google...' : 'Continue with Google'}<ArrowUpRight size={16} />
      </button>
      <div className="auth-note space-y-3">
        <p>Google handles sign-in. MailSentinel uses the permissions you grant to read mail, apply labels, save drafts, and send configured replies. Your Google password is never requested by MailSentinel.</p>
        <p>PhishTrace is off by default. You can enable it in Settings after reviewing how bounded email content is processed by your selected model provider.</p>
        <p>Classification sends bounded email content to your selected AI provider once you configure its API key. Read our <Link href="/privacy" className="underline underline-offset-4">Privacy policy</Link> for data use, storage, and deletion details before connecting Gmail.</p>
      </div>
    </section></div>
    <footer className="auth-footer">Your account. Your categories. Your response rules.</footer>
  </main>
}
