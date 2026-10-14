'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Menu, X } from 'lucide-react'
import Brand from './Brand'

export default function Navbar() {
  const [open, setOpen] = useState(false)
  return <header className="site-header">
    <nav className="site-container header-inner" aria-label="Main navigation">
      <Brand />
      <div className="desktop-nav">
        <Link href="/#features">Features</Link><Link href="/#how-it-works">How it works</Link><Link href="/#faq">FAQ</Link><Link href="/demo">PhishTrace demo</Link>
      </div>
      <div className="header-actions"><Link href="/login" className="button button-secondary button-small">Open dashboard <ArrowUpRight size={14} /></Link>
        <button className="menu-toggle button button-secondary" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <X size={18} /> : <Menu size={18} />}</button>
      </div>
      {open && <div id="mobile-navigation" className="mobile-navigation">
        {[['/#features', 'Features'], ['/#how-it-works', 'How it works'], ['/#faq', 'FAQ'], ['/demo', 'PhishTrace demo']].map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)}>{label}</Link>)}
      </div>}
    </nav>
  </header>
}
