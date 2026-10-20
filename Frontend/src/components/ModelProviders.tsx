'use client'

import { useEffect, useState } from 'react'
import { KeyRound, Loader2 } from 'lucide-react'
import { apiFetch, apiUrl } from '@/lib/api'

interface Provider { id: string; name: string; model: string; configured: boolean }
interface Settings { activeProvider: string | null; providers: Provider[] }
export type Notify = (message: string, type?: 'success' | 'error' | 'info') => void

export default function ModelProviders({ notify }: { notify: Notify }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  async function load() {
    setLoadFailed(false)
    try {
      const res = await apiFetch(apiUrl('/api/model-providers'))
      if (!res.ok) throw new Error('Could not load model providers')
      setSettings(await res.json())
    } catch { setLoadFailed(true); notify('Could not load model providers. Please retry.', 'error') }
  }
  useEffect(() => {
    let active = true
    apiFetch(apiUrl('/api/model-providers')).then(async res => {
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (active) setSettings(data)
    }).catch(() => { if (active) { setLoadFailed(true); notify('Could not load model providers. Please retry.', 'error') } })
    return () => { active = false }
  }, [notify])
  async function update(provider: Provider, action: 'save' | 'select' | 'remove') {
    setBusy(provider.id)
    try {
      const res = await apiFetch(apiUrl(`/api/model-providers/${provider.id}${action === 'select' ? '/select' : ''}`), {
        method: action === 'save' ? 'PUT' : action === 'select' ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        ...(action === 'save' ? { body: JSON.stringify({ apiKey: keys[provider.id]?.trim() }) } : {}),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not update provider')
      setSettings(data)
      setKeys(v => ({ ...v, [provider.id]: '' }))
      notify(action === 'save' ? `${provider.name} API key saved and selected for your inbox.` : action === 'select' ? `${provider.name} is now your active provider.` : `${provider.name} API key removed.`, 'success')
    } catch (err) { notify(err instanceof Error ? err.message : 'Could not update provider', 'error') }
    finally { setBusy(null) }
  }
  return <section className="space-y-6">
    <div className="dashboard-title"><div><p className="mono-label mb-2">YOUR AI CONNECTIONS</p><h1>Model providers</h1><p>Saving an API key automatically uses that provider for your inbox.</p></div></div>
    <p className="text-sm text-muted-foreground">Keys are encrypted on the server. A glowing dot means a key is saved, not that it has been validated. Email content is sent to your active provider for AI features.</p>
    {!settings && !loadFailed && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin" />Loading providers...</p>}
    {loadFailed && <button className="button button-secondary" onClick={load}>Retry loading providers</button>}
    <div className="grid gap-5 xl:grid-cols-3">{settings?.providers.map(provider => <section key={provider.id} className="app-panel space-y-5">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl flex items-center gap-3"><span aria-hidden="true" className={`provider-dot ${provider.configured ? 'provider-dot-configured' : ''}`} />{provider.name}</h2>{settings.activeProvider === provider.id && <span className="status-chip">Active</span>}</div>
      <p className="text-sm text-muted-foreground">Default model <span className="block mt-1 text-zinc-200 break-all">{provider.model}</span></p>
      <p className="text-xs text-muted-foreground">{provider.configured ? 'API key saved' : 'No API key set'}</p>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); update(provider, 'save') }}>
        <label className="block text-sm" htmlFor={`key-${provider.id}`}>{provider.configured ? 'Replace API key' : 'API key'}</label>
        <input id={`key-${provider.id}`} type="password" autoComplete="new-password" spellCheck={false} required minLength={10} maxLength={512} value={keys[provider.id] || ''} onChange={e => setKeys(v => ({ ...v, [provider.id]: e.target.value }))} placeholder={provider.configured ? 'Enter a new key to replace' : 'Paste your API key'} disabled={busy !== null} className="w-full rounded-md border border-zinc-700 bg-[#191919] p-3 text-sm" />
        <button className="button button-secondary w-full" disabled={busy !== null || !keys[provider.id]?.trim()}><KeyRound size={14} />{busy === provider.id ? 'Saving changes...' : 'Save and use API key'}</button>
      </form>
      <div className="flex flex-wrap gap-3"><button className="button button-primary button-small" disabled={busy !== null || !provider.configured || settings.activeProvider === provider.id} onClick={() => update(provider, 'select')}>Use provider</button><button className="button button-secondary button-small" disabled={busy !== null || !provider.configured} onClick={() => update(provider, 'remove')}>Remove key</button></div>
      {settings.activeProvider === provider.id && !provider.configured && <p className="text-xs text-amber-300">Add a key or select another configured provider to enable AI processing.</p>}
    </section>)}</div>
    <p className="text-xs text-muted-foreground">ChatGPT uses an OpenAI API key. A ChatGPT subscription does not supply an API key. Provider usage is billed by your provider.</p>
  </section>
}
