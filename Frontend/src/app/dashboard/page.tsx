'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Inbox, Tag, Settings, LogOut, Plus, Trash2, RefreshCw, Check, X, KeyRound, Loader2, Activity, ShieldCheck, ArrowUpRight } from 'lucide-react'
import Brand from '@/components/Brand'
import ModelProviders, { type Notify } from '@/components/ModelProviders'
import { API_BASE, apiFetch, setCsrfToken } from '@/lib/api'
import { AssessmentPanel, PhishTraceSettings, type Assessment } from '@/components/PhishTrace'

// ─── Types ─────────────────────────────────────────────────────────────────
interface EmailLog {
  id: string; from: string; subject: string; label: string
  labelColor: string; autoReplied: boolean; savedToDraft: boolean
  snippet: string; processedAt: string; phishTrace?: Assessment; processingState?: string; actionError?: string
}
interface CustomLabel {
  id: string; name: string; description: string; enhancedPrompt: string
  color: string; autoReply: boolean; replyText: string
  gmailLabelId: string | null; createdAt: string
}
type ActiveView = 'inbox' | 'labels' | 'providers' | 'settings'
interface ToastItem { id: number; msg: string; type: 'success' | 'error' | 'info' }

// ─── Constants ─────────────────────────────────────────────────────────────
const COLOR_PALETTE = [
  { hex: '#3b82f6', label: 'Blue'    },
  { hex: '#8b5cf6', label: 'Violet'  },
  { hex: '#10b981', label: 'Emerald' },
  { hex: '#f59e0b', label: 'Amber'   },
  { hex: '#f97316', label: 'Orange'  },
  { hex: '#fb7185', label: 'Rose'    },
]

// ─── Helpers ───────────────────────────────────────────────────────────────
function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1)  return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

// Generates smooth cubic bezier curves for graph plots
function smoothLinePath(data: number[], w = 320, h = 120) {
  if (data.length < 2) return ''
  const max = Math.max(...data, 1)
  const points = data.map((v, i) => ({
    x: (i / (data.length - 1)) * w,
    y: h - (v / max) * (h - 30) - 15
  }))
  
  let path = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]
    const p1 = points[i + 1]
    const cpX = (p0.x + p1.x) / 2
    path += ` C ${cpX} ${p0.y}, ${cpX} ${p1.y}, ${p1.x} ${p1.y}`
  }
  return path
}

// ─── Shield Logo ───────────────────────────────────────────────────────────
function Toggle({ checked, onChange, label }: {
  checked: boolean; onChange: (v: boolean) => void; label?: string
}) {
  return (
    <label className="flex items-center gap-3 cursor-pointer select-none group">
      <div className="relative w-9 h-[20px] flex-shrink-0">
        <input type="checkbox" aria-label={label || 'Send automatic replies'} className="sr-only peer" checked={checked}
          onChange={e => onChange(e.target.checked)} />
        <div className="absolute inset-0 rounded-full bg-zinc-800 border border-zinc-700/80
          peer-checked:bg-zinc-500/20 peer-checked:border-zinc-400/40 transition-all duration-300" />
        <div className="absolute top-[3px] left-[3px] w-3.5 h-3.5 rounded-full bg-zinc-400
          transition-all duration-300 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-checked:translate-x-[16px] peer-checked:bg-zinc-100 group-hover:scale-105" />
      </div>
      {label && <span className="text-[12px] text-zinc-400 font-normal font-sans group-hover:text-zinc-400 transition-colors">{label}</span>}
    </label>
  )
}

// ─── Toast (Shadowless) ─────────────────────────────────────────────────────
function ToastContainer({ toasts, remove }: { toasts: ToastItem[]; remove: (id: number) => void }) {
  return (
    <div aria-live="polite" className="toast-stack">
      {toasts.map(t => (
        <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'} className={`toast-card toast-${t.type}`}>
          {t.type === 'success' && <Check size={13} strokeWidth={2.5} className="shrink-0 text-emerald-300" />}
          {t.type === 'error'   && <X size={13} strokeWidth={2.5} className="shrink-0 text-rose-300" />}
          {t.type === 'info'    && <Activity size={13} className="shrink-0 text-zinc-400" />}
          <span className="flex-1 text-zinc-200">{t.msg}</span>
          <button aria-label="Dismiss notification" onClick={() => remove(t.id)} className="opacity-40 hover:opacity-80 transition-opacity p-0.5 text-zinc-400">
            <X size={11} strokeWidth={2.5} />
          </button>
        </div>
      ))}
    </div>
  )
}

// ─── Label Card (Reduced Curves, Shadowless) ────────────────────────────────
function LabelCard({ label, onDelete, onToggleReply, deleting, index }: {
  label: CustomLabel; onDelete: (id: string) => void
  onToggleReply: (id: string, v: boolean) => void; deleting: boolean; index: number
}) {
  return (
    <div className="group relative bg-[#191919] border border-[#66666633] border-dashed rounded-md overflow-hidden hover:border-zinc-800 hover:-translate-y-[2px] transition-all duration-300"
      style={{ animationDelay: `${index * 0.05}s` }}>
      {/* Color line at top */}
      <div className="h-[2px] w-full" style={{ backgroundColor: label.color }} />
      
      <div className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-zinc-800 bg-zinc-950/20"
              style={{ borderColor: `${label.color}30` }}>
              <Tag size={13} style={{ color: label.color }} strokeWidth={2.5} />
            </div>
            <div>
              <p className="text-[13px] font-medium text-zinc-200 leading-tight">{label.name}</p>
              <p className="text-[9px] text-zinc-400 font-medium mt-0.5">
                {new Date(label.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
            </div>
          </div>
          <button
            onClick={() => onDelete(label.id)} disabled={deleting} aria-label={`Delete ${label.name}`}
            className="opacity-70 hover:opacity-100 focus-visible:opacity-100 flex items-center justify-center w-7 h-7 rounded-lg
              text-zinc-400 hover:text-rose-300 hover:bg-rose-950/20 border border-zinc-800 hover:border-rose-900/30
              transition-all duration-200 disabled:opacity-40 shrink-0">
            {deleting
              ? <Loader2 size={12} className="animate-spin" />
              : <Trash2 size={12} strokeWidth={2} />}
          </button>
        </div>

        <p className="text-[11.5px] text-zinc-400 leading-relaxed mb-4 min-h-[50px]
          overflow-hidden" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
          {label.enhancedPrompt || label.description}
        </p>

        <div className="flex items-center justify-between pt-3 border-t border-zinc-800">
          <Toggle checked={label.autoReply} onChange={v => onToggleReply(label.id, v)}
            label={label.autoReply ? 'Auto-reply' : 'Draft'} />
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-medium border tracking-wider uppercase"
            style={{ background: `${label.color}0a`, color: label.color, borderColor: `${label.color}15` }}>
            {label.autoReply ? 'instant' : 'draft'}
          </span>
        </div>
      </div>
    </div>
  )
}

// ─── Add Label Form (Blue Accent Theme - Reduced Curves, Shadowless) ────────
function AddLabelForm({ email, onCreated, onCancel, notify }: {
  email: string; onCreated: () => void; onCancel: () => void; notify: Notify
}) {
  const [name, setName]               = useState('')
  const [description, setDescription] = useState('')
  const [replyText, setReplyText]     = useState('')
  const [autoReply, setAutoReply]     = useState(false)
  const [color, setColor]             = useState('#3b82f6')
  const [loading, setLoading]         = useState(false)

  const handleCreate = async () => {
    if (!name.trim() || !description.trim()) { notify('Label Name and Description are required.', 'error'); return }
    setLoading(true)
    try {
      const res = await apiFetch(`${API_BASE}/api/labels/${encodeURIComponent(email)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, color, autoReply, replyText }),
      })
      if (!res.ok) throw new Error((await res.json()).error || 'Failed')
      onCreated()
    } catch (e: unknown) {
      notify(e instanceof Error ? e.message : 'Something went wrong', 'error')
    } finally { setLoading(false) }
  }

  const inputCls = `w-full text-[13px] text-zinc-200 bg-[#121212] border border-zinc-900
    rounded-lg px-4 py-3 outline-none placeholder:text-zinc-400
    focus:border-zinc-400 focus:ring-2 focus:ring-zinc-500/10 transition-all duration-200 font-normal`

  return (
    <div className="bg-[#191919] border border-zinc-700 border-dashed rounded-md mb-6 relative overflow-hidden animate-fade-up">
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-zinc-500/20 via-zinc-500/40 to-zinc-500/20" />
      <div className="p-6">
        {/* Title */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-8 h-8 rounded-md flex items-center justify-center shrink-0
            bg-zinc-500/10 border border-zinc-500/15">
            <Plus size={14} className="text-zinc-200" strokeWidth={2.5} />
          </div>
          <span className="text-[15px] font-medium text-zinc-200">New classification label</span>
        </div>

        {/* Name + Color */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-500 mb-2">
              Label Name <span className="text-rose-300">*</span>
            </p>
            <input aria-label="Label name" required className={inputCls} value={name}
              onChange={e => setName(e.target.value)} placeholder="e.g. Sales Lead, Meeting Request..." />
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400 mb-2">Accent Color</p>
            <div className="flex items-center gap-3 h-[46px] px-1">
              {COLOR_PALETTE.map(c => (
                <button key={c.hex} title={c.label} aria-label={`${c.label} label colour`} aria-pressed={color === c.hex} onClick={() => setColor(c.hex)}
                  className="rounded-full border-none cursor-pointer shrink-0 transition-all duration-150 relative"
                  style={{
                    width: color === c.hex ? 26 : 20,
                    height: color === c.hex ? 26 : 20,
                    backgroundColor: c.hex,
                  }}>
                  {color === c.hex && (
                    <span className="absolute inset-0 rounded-full border-2 border-white/40 scale-110" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Description */}
        <div className="mb-5">
          <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-500 mb-2">
            Classification Criteria / Description <span className="text-rose-300">*</span>
            <span className="normal-case tracking-normal font-medium text-zinc-400 ml-2">(AI will automatically optimize this prompt)</span>
          </p>
          <textarea aria-label="Classification description" required className={inputCls} value={description}
            onChange={e => setDescription(e.target.value)} rows={3}
            placeholder="Describe what kind of emails match this category, like: Emails from people asking to book a sales demo or pricing inquiries"
            style={{ resize: 'none' }} />
        </div>

        {/* Reply text */}
        <div className="mb-5">
          <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-500 mb-2">Reply guidance (optional)</p>
          <textarea aria-label="Reply guidance" className={inputCls} value={replyText}
            onChange={e => setReplyText(e.target.value)} rows={2}
            placeholder="Your selected model writes the reply. Add guidance, e.g. use a friendly tone and ask for missing details."
            style={{ resize: 'none' }} />
        </div>

        {/* Auto Reply toggle config */}
        <div className="flex items-center justify-between px-4 py-4 rounded-md mb-6
          bg-zinc-950 border border-zinc-900">
          <div>
            <p className="text-[12.5px] font-medium text-zinc-200 mb-0.5">
              {autoReply ? 'Send AI-generated reply' : 'Save AI-generated draft to Gmail'}
            </p>
            <p className="text-[11px] text-zinc-500 font-medium">
              {autoReply
                ? 'Your selected model writes a reply and sends it to the original sender'
                : 'Your selected model writes a reply and saves it in Gmail drafts for review'}
            </p>
          </div>
          <Toggle checked={autoReply} onChange={setAutoReply} />
        </div>

        {/* Form control actions (Shadowless) */}
        <div className="flex items-center justify-end gap-3">
          <button onClick={onCancel}
            className="text-[12px] font-medium text-zinc-400 px-4 py-2.5 rounded-md
              border border-zinc-800 bg-[#191919] hover:bg-zinc-900 hover:text-zinc-200
              hover:border-zinc-700 transition-all duration-200 cursor-pointer">
            Cancel
          </button>
          <button onClick={handleCreate}
            disabled={loading || !name.trim() || !description.trim()}
            className="text-[12px] font-medium text-white px-5 py-2.5 rounded-md
              bg-zinc-100 !text-zinc-900 hover:bg-zinc-200
              disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none
              flex items-center gap-2 transition-all duration-200 cursor-pointer font-medium">
            {loading
              ? <><Loader2 size={13} className="animate-spin text-white" />Saving...</>
              : <><Plus size={13} strokeWidth={2.5} />Create label</>}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Settings Section (Reduced Curves, Shadowless) ──────────────────────────
export default function DashboardPage() {
  const router = useRouter()

  const [email,         setEmail]         = useState<string | null>(null)
  const [authChecked,   setAuthChecked]   = useState(false)
  const [activeView,    setActiveView]    = useState<ActiveView>('inbox')
  const [emails,        setEmails]        = useState<EmailLog[]>([])
  const [labels,        setLabels]        = useState<CustomLabel[]>([])
  const [loadingEmails, setLoadingEmails] = useState(false)
  const [loadingLabels, setLoadingLabels] = useState(false)
  const [showAddForm,   setShowAddForm]   = useState(false)
  const [deletingId,    setDeletingId]    = useState<string | null>(null)
  const [toasts,        setToasts]        = useState<ToastItem[]>([])
  const [pollActive,    setPollActive]    = useState(true)

  const totalReplied = emails.filter(e => e.autoReplied).length
  const totalDrafted = emails.filter(e => e.savedToDraft).length

  const hourlyActivity = Array.from({ length: 12 }, (_, i) => {
    return emails.filter(e => {
      const h = (Date.now() - new Date(e.processedAt).getTime()) / 3600000
      return h >= i && h < i + 1
    }).length
  }).reverse()

  const addToast = useCallback((msg: string, type: ToastItem['type'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts(p => [...p.slice(-3), { id, msg, type }])
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4000)
  }, [])
  const removeToast = (id: number) => setToasts(p => p.filter(t => t.id !== id))

  useEffect(() => {
    let active = true
    const checkAuth = async () => {
      try {
        const res = await apiFetch(`${API_BASE}/auth/session`)
        if (!res.ok) throw new Error('Session expired')
        const data = await res.json()
        if (!active) return
        setCsrfToken(data.csrfToken)
        setEmail(data.email)
        setAuthChecked(true)
        localStorage.removeItem('userEmail')
        window.history.replaceState({}, '', '/dashboard')
      } catch { if (active) router.replace('/auth-error') }
    }
    checkAuth()
    return () => { active = false }
  }, [router])

  // Fetches emails log - strictly scoped by the authenticated email in the parameter
  const loadEmails = useCallback(async () => {
    if (!email) return; setLoadingEmails(true)
    try {
      const res = await apiFetch(`${API_BASE}/api/labels/${encodeURIComponent(email)}/emails/log`)
      if (!res.ok) throw new Error('Could not load inbox')
      const data = await res.json()
      setEmails((data.emails || []).map((e: EmailLog & { senderEmail?: string }) => ({ ...e, from: e.senderEmail || e.from })))
    } catch { addToast('Could not load inbox log', 'error') }
    finally { setLoadingEmails(false) }
  }, [email, addToast])

  // Fetches custom labels - strictly scoped by the authenticated email in the parameter
  const loadLabels = useCallback(async () => {
    if (!email) return; setLoadingLabels(true)
    try {
      const res = await apiFetch(`${API_BASE}/api/labels/${encodeURIComponent(email)}`)
      const data = await res.json()
      if (!res.ok) throw new Error('Could not load labels')
      setLabels((data.labels || []).map((label: CustomLabel & { _id?: string }) => ({ ...label, id: label.id || label._id })))
    } catch { addToast('Could not load labels', 'error') }
    finally { setLoadingLabels(false) }
  }, [email, addToast])

  useEffect(() => {
    if (!authChecked || !email) return
    loadEmails(); loadLabels()
    const iv = setInterval(() => { if (pollActive) loadEmails() }, 15000)
    return () => clearInterval(iv)
  }, [authChecked, email, pollActive, loadEmails, loadLabels])

  const handleDeleteLabel = async (id: string) => {
    if (!email || !confirm('Delete this rule and its linked Gmail label? Your emails will remain.')) return
    setDeletingId(id)
    try {
      const res = await apiFetch(`${API_BASE}/api/labels/${encodeURIComponent(email)}/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json()).error || 'Failed to delete label')
      addToast('Rule and linked Gmail label deleted'); await loadLabels()
    } catch (err) { addToast(err instanceof Error ? err.message : 'Failed to delete label', 'error') }
    finally { setDeletingId(null) }
  }

  const handleToggleReply = async (id: string, val: boolean) => {
    if (!email) return
    setLabels(p => p.map(l => l.id === id ? { ...l, autoReply: val } : l))
    try {
      const res = await apiFetch(`${API_BASE}/api/labels/${encodeURIComponent(email)}/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoReply: val }),
      })
      if (!res.ok) throw new Error()
      addToast(val ? 'Auto-reply rule enabled' : 'Draft output mode activated')
    } catch {
      setLabels(p => p.map(l => l.id === id ? { ...l, autoReply: !val } : l))
      addToast('Failed to update label settings', 'error')
    }
  }

  const handleLogout = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/auth/logout`, { method: 'POST' })
      if (!res.ok) throw new Error()
      setCsrfToken(''); localStorage.removeItem('userEmail'); router.push('/')
    } catch { addToast('Sign out failed; please retry', 'error') }
  }

  if (!authChecked) return <main className="auth-content min-h-screen"><div className="text-center space-y-6"><Brand /><Loader2 size={20} className="mx-auto animate-spin" /><p className="text-sm text-muted-foreground" role="status">Opening your workspace...</p></div></main>

  const views = [{ id: 'inbox', Icon: Inbox, label: 'Inbox' }, { id: 'labels', Icon: Tag, label: 'Labels' }, { id: 'providers', Icon: KeyRound, label: 'Model providers' }, { id: 'settings', Icon: Settings, label: 'Settings' }] as const
  const reviewCount = emails.filter(e => e.phishTrace && ['suspicious', 'review_needed'].includes(e.phishTrace.status)).length
  const activityPath = smoothLinePath(hourlyActivity, 600, 140)

  return <div className="site-container dashboard-shell">
    <div className="dashboard-layout">
      <aside className="dashboard-sidebar" aria-label="Workspace views">
        <div className="sidebar-brand"><Brand /><p>Inbox workspace</p></div>
        <p className="sidebar-label">Workspace</p>
        <nav>{views.map(({ id, Icon, label }) => <button key={id} onClick={() => setActiveView(id)} aria-current={activeView === id ? 'page' : undefined}><Icon size={16} strokeWidth={1.5} />{label}</button>)}</nav>
        <div className="sidebar-note"><ShieldCheck size={18} /><strong>Built around your inbox</strong><p>Your rules, your model provider, and evidence you can review.</p></div>
      </aside>
      <div className="dashboard-workspace">
        <header className="dashboard-bar"><span className="text-sm text-muted-foreground">Workspace <span className="mx-2 text-zinc-600">/</span><span className="text-zinc-200">{views.find(view => view.id === activeView)?.label}</span></span><div className="flex items-center gap-4"><span className="text-xs text-muted-foreground hidden sm:inline break-all">{email}</span><button onClick={handleLogout} className="button button-danger button-small"><LogOut size={14} /> Sign out</button></div></header>
      <main className="dashboard-main">
        {activeView === 'inbox' && <>
          <div className="dashboard-title"><div><p className="mono-label mb-2">YOUR WORKSPACE</p><h1>Inbox overview</h1><p>Monitor your inbox activity, automation, and messages that need attention.</p></div><button className="button button-secondary" disabled={loadingEmails} onClick={loadEmails}><RefreshCw size={15} className={loadingEmails ? 'animate-spin' : ''} />Refresh</button></div>
          <div className="stat-grid">{[
            { title: 'Processed messages', value: emails.length, description: 'Messages organised by your rules', Icon: Inbox },
            { title: 'Automatic replies', value: totalReplied, description: 'Responses sent automatically', Icon: ArrowUpRight },
            { title: 'Drafts saved', value: totalDrafted, description: 'Ready for your final review', Icon: Tag },
            { title: 'Needs your review', value: reviewCount, description: 'PhishTrace findings to inspect', Icon: ShieldCheck },
          ].map(({ title, value, description, Icon }) => <div className="stat-cell" key={title}><div className="stat-heading"><p>{title}</p><Icon size={15} /></div><strong>{value}</strong><p className="stat-description">{description}</p><span className="text-xs text-muted-foreground">Latest 100 processed messages</span></div>)}</div>
          <div className="dashboard-charts">
            <section className="app-panel activity-panel">
              <div className="panel-heading"><div><h2>Incoming activity</h2><p>Processed mail over the last 12 hours</p></div><span className="status-chip">Last 12 hours</span></div>
              <div className="activity-plot"><svg viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label={`Processed messages in each of the last twelve hours: ${hourlyActivity.join(', ')}`}>
                {[20, 60, 100, 140].map(y => <line key={y} x1="0" y1={y} x2="600" y2={y} stroke="#303030" strokeDasharray="3 5" />)}
                <path d={`${activityPath} L 600 150 L 0 150 Z`} fill="#a1a1aa" opacity=".06" /><path d={activityPath} fill="none" stroke="#a1a1aa" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              </svg><div className="chart-axis"><span>12 hours ago</span><span>6 hours ago</span><span>Now</span></div></div>
            </section>
            <section className="app-panel"><div className="panel-heading"><div><h2>Response breakdown</h2><p>How your processed messages were handled</p></div></div>
              <div className="response-summary"><strong>{emails.length}<span>Processed messages</span></strong><div className="response-legend">{[
                { name: 'Automatic replies', value: totalReplied, color: '#34d399' },
                { name: 'Drafts saved', value: totalDrafted, color: '#60a5fa' },
                { name: 'No completed response', value: emails.filter(e => !e.autoReplied && !e.savedToDraft).length, color: '#a78bfa' },
              ].map(item => <div className="response-row" key={item.name}><span className="response-label"><i style={{ background: item.color }} />{item.name}</span><span><b>{item.value}</b><small>{emails.length ? Math.round(item.value / emails.length * 100) : 0}%</small></span></div>)}</div></div>
            </section>
          </div>
          <section className="app-panel">
            <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-xl font-normal tracking-tight">Your incoming mail</h2><Toggle checked={pollActive} onChange={setPollActive} label="Auto-refresh feed" /></div>
            <p className="text-xs text-muted-foreground mt-2">Latest 100 processed messages. PhishTrace is advisory and does not block reply rules.</p>
            {loadingEmails && emails.length === 0 ? <p role="status" className="text-sm text-muted-foreground py-12">Loading messages...</p> : emails.length === 0 ? <div className="empty-state"><Inbox size={32} strokeWidth={1} /><h3>Your next message starts here.</h3><p>New processed mail will appear here. Create a label to choose how matching messages are handled, and enable PhishTrace in Settings for advisory assessments.</p><button className="button button-secondary mt-6" onClick={() => setActiveView('labels')}>Create your first label <ArrowUpRight size={14} /></button></div> : emails.map(e => <article key={e.id} className="mail-item">
              <div className="flex justify-between items-start gap-4"><div><h3>{e.subject || 'No subject'}</h3><p>{e.from}</p></div><time className="mono-label whitespace-nowrap" dateTime={e.processedAt}>{timeAgo(e.processedAt)}</time></div>
              {e.snippet && <p>{e.snippet}</p>}
              <div className="flex flex-wrap gap-2 mt-3"><span className="status-chip" style={{ color: e.labelColor || '#b3b3b3' }}>{e.label || 'Category unavailable'}</span><span className="status-chip">{e.autoReplied ? 'Replied' : e.savedToDraft ? 'Draft saved' : 'No completed response'}</span></div>
              {e.actionError && <p className="!text-amber-300">{e.actionError}</p>}
              <AssessmentPanel notify={addToast} assessment={e.phishTrace} messageId={e.id} onRetry={loadEmails} />
            </article>)}
          </section>
        </>}
        {activeView === 'labels' && <>
          <div className="dashboard-title"><div><p className="mono-label mb-2">YOUR RULES</p><h1>Make room for what matters.</h1><p>Describe a category, then choose a reply or a draft.</p></div><button className="button button-primary" onClick={() => setShowAddForm(!showAddForm)}><Plus size={16} />New label</button></div>
          {showAddForm && email && <AddLabelForm notify={addToast} email={email} onCreated={() => { setShowAddForm(false); loadLabels(); addToast('Label created') }} onCancel={() => setShowAddForm(false)} />}
          {loadingLabels ? <p role="status">Loading your labels...</p> : labels.length === 0 ? <div className="app-panel empty-state"><Tag size={32} strokeWidth={1} /><h3>Every inbox has its own priorities.</h3><p>Create a label for placement updates, sales enquiries, meeting requests, or anything else you want to organise.</p></div> : <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">{labels.map((label, index) => <LabelCard key={label.id} label={label} index={index} deleting={deletingId === label.id} onDelete={handleDeleteLabel} onToggleReply={handleToggleReply} />)}</div>}
          <p className="text-sm text-muted-foreground leading-relaxed mt-6">Only mail that arrives after you connect is processed; existing inbox mail is never touched. Newsletters, no-reply senders and automated messages are skipped, and messages that match no label are logged as More Information without any reply or draft. Deleting a rule also deletes its Gmail label.</p>
        </>}
        {activeView === 'providers' && <ModelProviders notify={addToast} />}
        {activeView === 'settings' && <>
          <div className="dashboard-title"><div><p className="mono-label mb-2">YOUR PREFERENCES</p><h1>Keep the decisions yours.</h1><p>Manage account settings and how PhishTrace assesses new messages.</p></div></div>
          <div className="space-y-6">
            <section className="app-panel"><div className="flex items-center gap-3 mb-4"><ShieldCheck size={20} strokeWidth={1.5} /><h2 className="text-xl font-normal tracking-tight">Connected account</h2></div><p className="text-sm text-muted-foreground break-all">{email}</p><p className="text-sm text-muted-foreground mt-3">Sign out to end this session and stop polling this account.</p><button className="button button-danger button-small mt-5" onClick={handleLogout}><LogOut size={14} />Sign out</button></section>
            <PhishTraceSettings notify={addToast} />
            <section className="app-panel"><h2 className="text-xl font-normal tracking-tight mb-4">Inbox feed</h2><Toggle checked={pollActive} onChange={setPollActive} label="Auto-refresh the dashboard every 15 seconds" /><p className="text-sm text-muted-foreground mt-3">This controls dashboard refresh only. Backend processing continues while the account is connected.</p></section>
            <section className="app-panel"><h2 className="text-xl font-normal tracking-tight mb-3">Classification rules</h2><p className="text-sm text-muted-foreground">Remove all rules and their linked Gmail labels. Your emails and processed email log are retained.</p><button className="button button-secondary mt-5 !text-rose-300" disabled={!labels.length} onClick={async () => {
              if (!email || !confirm('Delete all classification rules and their linked Gmail labels? Your emails will remain.')) return
              try {
                for (const label of labels) { const res = await apiFetch(`${API_BASE}/api/labels/${encodeURIComponent(email)}/${label.id}`, { method: 'DELETE' }); if (!res.ok) throw new Error() }
                await loadLabels(); addToast('All classification rules removed')
              } catch { await loadLabels(); addToast('Some rules could not be deleted', 'error') }
            }}><Trash2 size={14} />Remove all rules</button></section>
          </div>
        </>}
      </main>
      </div>
    </div>
    <ToastContainer toasts={toasts} remove={removeToast} />
  </div>
}
