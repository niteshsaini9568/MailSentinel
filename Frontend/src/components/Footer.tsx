import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import Brand from './Brand'
const groups = [
  { title: 'Pages', links: [['/', 'Home'], ['/#features', 'Features'], ['/#how-it-works', 'How it works'], ['/#faq', 'FAQ']] },
  { title: 'Explore', links: [['/demo', 'PhishTrace demo'], ['/#features', 'Email classification'], ['/#features', 'Replies & drafts']] },
  { title: 'Workspace', links: [['/dashboard', 'Your dashboard'], ['/dashboard', 'Classification rules'], ['/dashboard', 'Account settings']] },
  { title: 'Get started', links: [['/login', 'Connect Gmail'], ['/login', 'Sign in'], ['/#faq', 'Common questions'], ['/privacy', 'Privacy policy']] },
]
export default function Footer() {
  return <>
    <section className="site-container final-cta">
      <h2 className="section-heading">Transform Your Inbox<br />with MailSentinel</h2>
      <div><p>Let your inbox do more of the routine work. Organise new messages, choose how to respond, and review the evidence behind suspicious email.</p><div className="button-row"><Link href="/login" className="button button-primary">Get started <ArrowUpRight size={16} /></Link><Link href="/demo" className="button button-secondary">Try the demo</Link></div></div>
    </section>
    <footer className="site-container site-footer">
      <div className="footer-columns">{groups.map(group => <div key={group.title}><h3>{group.title}</h3><ul>{group.links.map(([href, label]) => <li key={label}><Link href={href}>{label}</Link></li>)}</ul></div>)}
        <div><h3>A thoughtful inbox</h3><p>Automation for the everyday.<br />Evidence for the unexpected.</p><a href="/design-license.txt" className="design-credit">Design credits</a></div>
      </div>
      <div className="footer-bottom"><Brand /><p>&copy; {new Date().getFullYear()} MailSentinel.</p><span className="mono-label">Built for Gmail</span></div>
    </footer>
  </>
}
