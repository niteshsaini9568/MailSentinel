import Link from 'next/link'
import Image from 'next/image'
import { ArrowUpRight, FlaskConical, Mail, ShieldCheck, Tag, FileText } from 'lucide-react'

export default function Hero() {
  return <>
    <section className="site-container hero reference-grid" aria-labelledby="hero-title">
      <Image src="/images/gradient-noise-purple-azure-light.png" alt="" width={1004} height={900} priority className="hero-glow" />
      <div className="hero-content">
        <Link href="/#features" className="button button-secondary announcement">Meet PhishTrace. Follow the evidence. <ArrowUpRight size={14} /></Link>
        <div className="hero-copy">
          <h1 id="hero-title">The Future of<br />Your Inbox Starts Here</h1>
          <p>Say goodbye to manual sorting and repetitive replies. MailSentinel brings intelligent organisation, thoughtful automation, and evidence-based phishing review to your Gmail inbox.</p>
        </div>
        <div className="button-row">
          <Link href="/demo" className="button button-secondary">Explore PhishTrace <FlaskConical size={16} /></Link>
          <Link href="/login" className="button button-primary">Connect Gmail <ArrowUpRight size={16} /></Link>
        </div>
      </div>
    </section>
    <section className="site-container capability-strip" aria-label="Core capabilities">
      <p>One connected inbox. Less busywork. More clarity.</p>
      <div className="capability-list">{[[Mail, 'Gmail connected'], [Tag, 'Custom labels'], [FileText, 'Replies & drafts'], [ShieldCheck, 'PhishTrace']].map(([Icon, label]) => {
        const CapabilityIcon = Icon as typeof Mail
        return <span key={label as string}><CapabilityIcon size={23} strokeWidth={1.25} />{label as string}</span>
      })}</div>
    </section>
  </>
}
