import { ExternalLink, Monitor, Moon, RotateCcw, Sun } from 'lucide-react'
import { AiSettings } from './AiSettings'
import { DataSettings } from './DataSettings'
import { Tag } from '@/components/ui/Badges'
import { Button } from '@/components/ui/Button'
import { Segmented, Select, Switch } from '@/components/ui/Controls'
import { cookiesAvailable } from '@/lib/cookies'
import { isDesktop } from '@/lib/env'
import { APP_VERSION, DOCS_URL, GITHUB_URL, IOS_APP_URL, ISSUES_URL, RELEASES_URL, TAGLINE } from '@/lib/constants'
import { useSettingsStore } from '@/stores/settings-store'
import { toast } from '@/stores/toast-store'
import type { LandingPage, Settings } from '@/types/settings'

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">{title}</h2>{description && <p className="mt-0.5 text-xs text-muted">{description}</p>}</header>
      <div className="divide-y divide-border/60">{children}</div>
    </section>
  )
}

function Row({ title, hint, badge, children }: { title: string; hint?: string; badge?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm">{title}{badge && <Tag>{badge}</Tag>}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

export function SettingsPage() {
  const s = useSettingsStore()
  const toggleRow = (key: keyof Settings & ('compactMode' | 'captureFetch' | 'captureXhr' | 'ignoreStatic' | 'maskAuthorization' | 'maskCookies' | 'maskSensitiveJson' | 'clearOnClose'), title: string, hint: string, badge?: string) => (
    <Row title={title} hint={hint} badge={badge}><Switch label={title} checked={s[key]} onChange={(v) => s.set(key, v)} /></Row>
  )

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Section title="General">
          <Row title="Theme" hint="System follows your OS appearance.">
            <Segmented label="Theme" value={s.theme} onChange={(v) => s.set('theme', v)} options={[
              { value: 'system', label: <><Monitor className="h-3 w-3" />System</> },
              { value: 'dark', label: <><Moon className="h-3 w-3" />Dark</> },
              { value: 'light', label: <><Sun className="h-3 w-3" />Light</> },
            ]} />
          </Row>
          <Row title="Default landing page" hint="The page shown when Inspectman opens.">
            <Select aria-label="Default landing page" value={s.landingPage} onChange={(e) => s.set('landingPage', e.target.value as LandingPage)}>
              <option value="workspace">Workspace</option><option value="requests">History</option><option value="statistics">Statistics</option><option value="mocks">Mocks</option><option value="assistant">Assistant</option><option value="settings">Settings</option>
            </Select>
          </Row>
          {toggleRow('compactMode', 'Compact mode', 'Tighter request rows for dense traffic.')}
        </Section>

        <Section title="Request capture" description="Applied instantly to the History and Statistics pages.">
          {toggleRow('captureFetch', 'Capture Fetch requests', 'Hide or show fetch() calls in the request list.', 'Visual only')}
          {toggleRow('captureXhr', 'Capture XHR requests', 'Hide or show XMLHttpRequest calls in the request list.', 'Visual only')}
          <Row title={isDesktop() ? 'Send cookies with requests' : 'Send browser cookies with requests'} hint={isDesktop() ? 'Store cookies from responses in Inspectman’s own jar and send them with later requests to the same site. View and edit them under Cookies.' : cookiesAvailable ? 'Workspace requests include (and update) your browser’s cookies for the target site.' : 'Only available in the Chrome extension — web pages cannot send arbitrary cookies.'}><Switch label="Send browser cookies with requests" checked={s.sendCookies} disabled={!cookiesAvailable} onChange={(v) => s.set('sendCookies', v)} /></Row>
          <Row title="Default request timeout" hint="Applies to Workspace requests without their own timeout. 0 means no timeout."><div className="flex items-center gap-2"><input aria-label="Default request timeout in milliseconds" type="number" min={0} step={1000} value={s.defaultTimeoutMs} onChange={(e) => s.set('defaultTimeoutMs', Math.max(0, Number(e.target.value) || 0))} className="h-8 w-28 rounded-lg border border-border bg-bg px-2.5 text-sm tabular-nums focus-visible:border-primary focus-visible:outline-none" /><span className="text-xs text-muted">ms</span></div></Row>
          {toggleRow('ignoreStatic', 'Ignore static resources', 'Hide scripts, fonts, images and other non-API requests.')}
          <Row title="Maximum request history" hint="Oldest requests beyond this limit are hidden.">
            <Select aria-label="Maximum request history" value={s.maxHistory} onChange={(e) => s.set('maxHistory', Number(e.target.value))}>
              {[10, 25, 100, 500, 1000, 5000].map((n) => <option key={n} value={n}>{n.toLocaleString()} requests</option>)}
            </Select>
          </Row>
        </Section>

        <Section title="Privacy" description="Masking applies to everything you see, copy, replay and export from the detail panel.">
          {toggleRow('maskAuthorization', 'Mask Authorization headers', 'Bearer tokens and API keys are replaced with ••••••••.')}
          {toggleRow('maskCookies', 'Mask Cookie headers', 'Cookie and Set-Cookie values are hidden.')}
          {toggleRow('maskSensitiveJson', 'Mask sensitive JSON fields', 'password, token, cvc, card number and similar fields in bodies.')}
          {toggleRow('clearOnClose', 'Clear history on reload / restart', 'Request history is kept across reloads by default. Turn this on to start empty every time.')}
        </Section>

        <AiSettings />

        <DataSettings />

        <Section title="About">
          <Row title="Inspectman Web" hint={TAGLINE}><span className="mono rounded bg-elevated px-2 py-1">v{APP_VERSION}</span></Row>
          <div className="px-4 py-3 text-xs leading-5 text-muted">
            A developer-first HTTP inspection tool: lightweight, private, and minimal. Build, send and inspect HTTP requests from your browser, like Postman — with collections, environments, mocks and an AI assistant. Requests are sent directly from your browser (subject to CORS) and nothing passes through an Inspectman server. It shares its product identity with the Inspectly iOS app.
          </div>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            <a href={GITHUB_URL} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="h-3.5 w-3.5" />GitHub repository</Button></a>
            <a href={DOCS_URL} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="h-3.5 w-3.5" />Documentation</Button></a>
            <a href={RELEASES_URL} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="h-3.5 w-3.5" />Releases</Button></a>
            <a href={ISSUES_URL} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="h-3.5 w-3.5" />Report an issue</Button></a>
            <a href={IOS_APP_URL} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="h-3.5 w-3.5" />Inspectly iOS</Button></a>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { s.reset(); toast.success('Settings reset to defaults') }}><RotateCcw className="h-3.5 w-3.5" />Reset settings</Button>
          </div>
        </Section>
      </div>
    </div>
  )
}
