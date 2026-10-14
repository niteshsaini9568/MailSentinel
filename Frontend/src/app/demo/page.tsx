'use client'
import { useState } from 'react'
import Link from 'next/link'
import Brand from '@/components/Brand'
import { ArrowUpRight, ScanLine } from 'lucide-react'
import { AssessmentPanel, type Assessment } from '@/components/PhishTrace'

export default function DemoPage() {
  const [subject, setSubject] = useState('Urgent account verification')
  const [body, setBody] = useState('Reply with your campus password immediately or your account will be closed.')
  const [assessment, setAssessment] = useState<Assessment>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  async function assess() {
    setBusy(true); setNotice(''); setAssessment(undefined)
    try {
      const res = await fetch('http://localhost:2003/api/fixtures/assess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject, body }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Assessment failed')
      setAssessment(data.phishTrace)
    } catch (err) { setNotice(err instanceof Error ? `${err.message}. Start the local fixture server with npm run demo in Backend.` : 'Could not reach the fixture server') }
    finally { setBusy(false) }
  }
  return <main className="site-container min-h-screen">
    <header className="dashboard-bar"><Brand /><Link href="/login" className="button button-primary button-small">Connect Gmail <ArrowUpRight size={14} /></Link></header>
    <div className="px-5 py-12 md:px-12 md:py-20">
      <p className="mono-label mb-4">PHISHTRACE / SYNTHETIC WORKSPACE</p>
      <h1 className="section-heading">Follow the evidence.</h1>
      <p className="section-description mb-10">Try the same assessment service used for incoming mail, with a synthetic message of your own.</p>
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="app-panel space-y-6">
          <h2 className="text-xl font-normal tracking-tight">Write a sample message</h2>
          <label className="block text-sm">Subject<input value={subject} maxLength={500} onChange={e => setSubject(e.target.value)} className="form-input mt-2" /></label>
          <label className="block text-sm">Synthetic email text<textarea value={body} maxLength={12000} onChange={e => setBody(e.target.value)} rows={8} className="form-input mt-2 resize-y" /></label>
          <button disabled={busy} onClick={assess} className="button button-primary">{busy ? 'Assessing...' : 'Assess message'}<ScanLine size={16} /></button>
          {notice && <p role="status" className="text-sm text-amber-300">{notice}</p>}
          <p className="text-sm text-muted-foreground leading-relaxed">Use synthetic text only. If the local fixture server has a Groq key, text is sent to Groq. Without it, AI coverage is unavailable. Nothing is saved or sent as email.</p>
        </section>
        <section className="app-panel" aria-live="polite"><h2 className="text-xl font-normal tracking-tight mb-6">Assessment &amp; evidence</h2>
          {assessment ? <AssessmentPanel assessment={assessment} offline /> : <div className="empty-state"><ScanLine size={36} strokeWidth={1} /><h3>A finding should have a reason.</h3><p>Run an assessment to see the rule and AI findings, their source excerpts, and any coverage gaps.</p></div>}
        </section>
      </div>
    </div>
  </main>
}
