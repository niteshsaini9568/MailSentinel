'use client'

import { useEffect, useState } from 'react'
import { apiFetch, apiUrl } from '@/lib/api'
import type { Notify } from './ModelProviders'

export interface Assessment {
  status: 'suspicious' | 'review_needed' | 'no_major_indicators_found' | 'not_assessed'
  coverage: 'complete' | 'partial' | 'unavailable'
  findings: { kind: string; origin: 'rule' | 'llm'; explanation: string; evidence: { sourceId: string; quote: string }[] }[]
  ruleStatus: string; llmStatus: string; unavailableChecks: string[]; truncationReasons: string[]
  assessedAt: string; model: string | null
}
const STATUS = {
  suspicious: 'Suspicious: review evidence', review_needed: 'Review needed',
  no_major_indicators_found: 'No major indicators found', not_assessed: 'Not assessed',
}
export function AssessmentPanel({ assessment, messageId, onRetry, offline = false, notify }: {
  assessment?: Assessment; messageId?: string; onRetry?: () => void; offline?: boolean; notify?: Notify
}) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  function report(message: string, type: 'success' | 'error') { if (notify) notify(message, type); else setNotice(message) }
  const status = assessment?.status || 'not_assessed'
  async function action(kind: 'retry' | 'feedback', feedback?: string) {
    setBusy(true); setNotice('')
    try {
      const res = await apiFetch(apiUrl(`/api/phishtrace/messages/${encodeURIComponent(messageId!)}/${kind}`), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(feedback ? { feedback } : {}),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Request failed')
      report(kind === 'feedback' ? 'Feedback saved. It does not change policy or train a model.' : 'Assessment updated.', 'success')
      if (kind === 'retry') onRetry?.()
    } catch (err) { report(err instanceof Error ? err.message : 'Request failed', 'error') }
    finally { setBusy(false) }
  }
  return (
    <details className="mt-2 rounded-md border border-zinc-700 p-3 text-xs text-zinc-300">
      <summary className={`cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-zinc-400 ${status === 'suspicious' ? 'text-rose-300' : status === 'review_needed' ? 'text-amber-300' : 'text-zinc-300'}`}>
        PhishTrace: {STATUS[status]}{assessment && ` · ${assessment.coverage} coverage`}
      </summary>
      <div className="mt-3 space-y-3">
        <p>Advisory assessment. No finding guarantees safety. PhishTrace does not open links or change mailbox actions.</p>
        {offline && <p className="text-amber-300">Synthetic demo. AI runs only when the local server has a configured Groq key.</p>}
        {assessment ? <>
          <p>Rules: {assessment.ruleStatus} · AI: {assessment.llmStatus}{assessment.model && ` (${assessment.model})`}</p>
          <p>Assessed: {new Date(assessment.assessedAt).toLocaleString()}</p>
          {assessment.findings.map((f, i) => <div key={i} className="border-l-2 border-amber-500 pl-3">
            <p className="font-medium">{f.explanation} <span className="text-zinc-400">[{f.origin === 'llm' ? 'AI' : 'Rule'}]</span></p>
            {f.evidence.map((e, j) => <blockquote key={j} className="mt-1 whitespace-pre-wrap break-all text-zinc-400">{e.sourceId}: “{e.quote}”</blockquote>)}
          </div>)}
          {assessment.truncationReasons.length > 0 && <p className="text-amber-300">Coverage gaps: {assessment.truncationReasons.join(', ')}</p>}
          <p className="text-zinc-400">Unavailable checks: {assessment.unavailableChecks.join('; ')}</p>
        </> : <p>This message has no stored assessment. Enable PhishTrace in Settings, then request an assessment explicitly.</p>}
        {messageId && <div className="flex flex-wrap gap-3">
          <button disabled={busy} onClick={() => action('retry')} className="rounded border border-zinc-600 px-3 py-2 disabled:opacity-50">{busy ? 'Working…' : 'Retry assessment'}</button>
          <button disabled={busy} onClick={() => action('feedback', 'incorrect_warning')} className="rounded border border-zinc-600 px-3 py-2 disabled:opacity-50">Incorrect warning</button>
          <button disabled={busy} onClick={() => action('feedback', 'missed_warning')} className="rounded border border-zinc-600 px-3 py-2 disabled:opacity-50">Missed warning</button>
          <button disabled={busy} onClick={() => action('feedback', 'helpful')} className="rounded border border-zinc-600 px-3 py-2 disabled:opacity-50">Helpful</button>
        </div>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </details>
  )
}

interface Organisation { id: string; name: string; aliases: string[]; domains: { domain: string; allowSubdomains: boolean }[] }
export function PhishTraceSettings({ notify }: { notify: Notify }) {
  const [enabled, setEnabled] = useState(false)
  const [organisations, setOrganisations] = useState<Organisation[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [aliases, setAliases] = useState('')
  const [domains, setDomains] = useState('')
  const [subdomains, setSubdomains] = useState(false)
  useEffect(() => {
    let active = true
    apiFetch(apiUrl('/api/phishtrace/settings')).then(async res => {
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not load settings')
      if (active) { setEnabled(data.settings.enabled); setOrganisations(data.settings.organisations); setLoaded(true) }
    }).catch(err => { if (active) notify(err.message, 'error') })
    return () => { active = false }
  }, [notify])
  async function save() {
    setBusy(true)
    try {
      const res = await apiFetch(apiUrl('/api/phishtrace/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, organisations }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save settings')
      setOrganisations(data.settings.organisations); notify('Settings saved. Applies to new messages and explicit retries.')
    } catch (err) { notify(err instanceof Error ? err.message : 'Could not save settings', 'error') }
    finally { setBusy(false) }
  }
  const input = 'block mt-2 rounded-md border border-zinc-700 bg-[#191919] p-3 text-sm text-zinc-200 w-full'
  return <section className="app-panel space-y-4">
    <h2 className="font-medium text-white">PhishTrace settings</h2>
    <p className="text-sm text-zinc-400">When enabled, bounded email text and relevant headers/link text go to your selected model provider for AI assessment. OAuth tokens, session secrets and attachments are excluded. Evidence excerpts are stored with your email log. Checks are advisory.</p>
    <label className="flex gap-3 text-sm"><input type="checkbox" disabled={!loaded || busy} checked={enabled} onChange={e => setEnabled(e.target.checked)} />Enable assessment of new incoming mail and allow processing by my selected provider</label>
    <p className="text-sm text-zinc-400">Trusted organisations are set by you. Third-party senders must be listed explicitly. Subdomains are allowed only when selected.</p>
    {organisations.map(org => <div key={org.id} className="rounded border border-zinc-700 p-3 text-sm">
      <p>{org.name}{org.aliases.length > 0 && ` (${org.aliases.join(', ')})`}</p>
      <p className="break-all text-zinc-400">{org.domains.map(d => `${d.domain}${d.allowSubdomains ? ' + subdomains' : ' (exact)'}`).join(', ')}</p>
      <button disabled={busy} onClick={() => setOrganisations(v => v.filter(o => o.id !== org.id))} className="mt-2 text-rose-300">Remove {org.name}</button>
    </div>)}
    <fieldset disabled={!loaded || busy} className="space-y-4">
      <legend className="text-sm mb-4">Add trusted organisation</legend>
      <label className="block text-sm">Organisation name<input className={input} maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="block text-sm">Aliases (comma separated)<input className={input} value={aliases} onChange={e => setAliases(e.target.value)} /></label>
      <label className="block text-sm">Approved domains (comma separated, e.g. college.edu)<input className={input} value={domains} onChange={e => setDomains(e.target.value)} /></label>
      <label className="flex gap-3 text-sm"><input type="checkbox" checked={subdomains} onChange={e => setSubdomains(e.target.checked)} />Also trust subdomains of these domains</label>
      <div className="button-row">
      <button type="button" className="button button-secondary button-small" onClick={() => {
        if (!name.trim() || !domains.trim()) { notify('Enter an organisation name and approved domains', 'error'); return }
        setOrganisations(v => [...v, { id: crypto.randomUUID(), name: name.trim(), aliases: aliases.split(',').map(v => v.trim()).filter(Boolean), domains: domains.split(',').map(v => ({ domain: v.trim(), allowSubdomains: subdomains })) }])
        setName(''); setAliases(''); setDomains(''); notify('Organisation added locally. Save settings to apply.', 'info')
      }}>Add organisation</button>
      <button disabled={!loaded || busy} onClick={save} className="button button-primary button-small disabled:opacity-50">{busy ? 'Saving…' : 'Save PhishTrace settings'}</button>
      </div>
    </fieldset>
  </section>
}
