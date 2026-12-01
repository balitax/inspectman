import { useState } from 'react'
import { Check, Copy, KeyRound, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Controls'
import { useCopy } from '@/hooks/use-copy'
import { resolveVars } from '@/lib/client/vars'
import { acquireTokenSilently, authorizeWithCode, cancelSignIn, emptyOAuth, redirectUri, type OAuthTokens } from '@/lib/auth/oauth'
import { isDesktop } from '@/lib/env'
import { toast } from '@/stores/toast-store'
import type { Auth, AuthType, AwsAuth, OAuthConfig } from '@/types/workspace'

const mono = 'font-mono text-xs'
const emptyAws = (): AwsAuth => ({ accessKey: '', secretKey: '', sessionToken: '', region: 'us-east-1', service: 'execute-api' })

function OAuthSection({ auth, onChange, vars }: { auth: Auth; onChange: (a: Auth) => void; vars: Record<string, string> }) {
  const o: OAuthConfig = auth.oauth ?? emptyOAuth()
  const [busy, setBusy] = useState(false)
  const copy = useCopy()
  const set = (p: Partial<OAuthConfig>) => onChange({ ...auth, oauth: { ...o, ...p } })
  const r = (s: string) => resolveVars(s, vars)

  const getToken = async () => {
    setBusy(true)
    try {
      const t: OAuthTokens = o.grant === 'authorization_code' ? await authorizeWithCode(o, r) : await acquireTokenSilently({ ...o, refreshToken: '' }, r)
      set({ accessToken: t.accessToken, refreshToken: t.refreshToken ?? '', expiresAt: t.expiresAt })
      toast.success('Access token received')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not get a token') }
    finally { setBusy(false) }
  }
  const expiry = o.expiresAt ? (o.expiresAt > Date.now() ? `expires in ${Math.max(1, Math.round((o.expiresAt - Date.now()) / 60000))} min` : 'expired') : o.accessToken ? 'no expiry given' : ''

  return (
    <div className="space-y-3">
      <Field label="Grant type">{(id) => (
        <Select id={id} value={o.grant} onChange={(e) => set({ grant: e.target.value as OAuthConfig['grant'] })}>
          <option value="client_credentials">Client credentials</option><option value="password">Password</option><option value="authorization_code">Authorization code (sign in)</option>
        </Select>
      )}</Field>
      {o.grant === 'authorization_code' && <Field label="Authorization URL">{(id) => <Input id={id} className={mono} value={o.authUrl} onChange={(e) => set({ authUrl: e.target.value })} placeholder="https://auth.example.com/authorize" />}</Field>}
      <Field label="Token URL">{(id) => <Input id={id} className={mono} value={o.tokenUrl} onChange={(e) => set({ tokenUrl: e.target.value })} placeholder="https://auth.example.com/oauth/token" />}</Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client ID">{(id) => <Input id={id} className={mono} value={o.clientId} onChange={(e) => set({ clientId: e.target.value })} placeholder="{{clientId}}" />}</Field>
        <Field label="Client secret">{(id) => <Input id={id} type="password" className={mono} value={o.clientSecret} onChange={(e) => set({ clientSecret: e.target.value })} placeholder="{{clientSecret}}" />}</Field>
      </div>
      {o.grant === 'password' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Username">{(id) => <Input id={id} value={o.username} onChange={(e) => set({ username: e.target.value })} />}</Field>
          <Field label="Password">{(id) => <Input id={id} type="password" value={o.password} onChange={(e) => set({ password: e.target.value })} />}</Field>
        </div>
      )}
      <Field label="Scope" hint="Space-separated, optional.">{(id) => <Input id={id} className={mono} value={o.scope} onChange={(e) => set({ scope: e.target.value })} placeholder="read write" />}</Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Send client credentials">{(id) => (
          <Select id={id} value={o.clientAuth} onChange={(e) => set({ clientAuth: e.target.value as OAuthConfig['clientAuth'] })}>
            <option value="header">As Basic auth header</option><option value="body">In the request body</option>
          </Select>
        )}</Field>
        <Field label="Header prefix">{(id) => <Input id={id} className={mono} value={o.headerPrefix} onChange={(e) => set({ headerPrefix: e.target.value })} placeholder="Bearer" />}</Field>
      </div>
      {o.grant === 'authorization_code' && (
        <>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={o.usePkce} onChange={(e) => set({ usePkce: e.target.checked })} className="h-3.5 w-3.5 accent-[rgb(var(--primary))]" />Use PKCE (S256) — recommended</label>
          <p className="rounded-lg border border-border bg-surface p-2.5 text-xs text-muted">Register this redirect URI with your provider: <button type="button" className="mono break-all text-fg underline decoration-dotted" onClick={() => copy(redirectUri(), 'Redirect URI copied')}>{redirectUri()}</button>{isDesktop() && <> Your default browser opens for the sign-in; Inspectman listens on this address (this computer only) for the redirect.</>}</p>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => void getToken()} disabled={busy || !o.tokenUrl.trim()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}Get New Access Token</Button>
        {busy && isDesktop() && o.grant === 'authorization_code' && <Button variant="ghost" onClick={() => void cancelSignIn()}>Cancel sign-in</Button>}
        <span className="text-2xs text-muted">Tokens are also fetched or refreshed automatically when you Send.</span>
      </div>
      {o.accessToken && (
        <div className="rounded-lg border border-border bg-surface p-2.5">
          <div className="mb-1 flex items-center gap-2 text-xs"><Check className="h-3.5 w-3.5 text-success" /><span className="font-medium">Access token</span><span className="text-muted">{expiry}{o.refreshToken ? ' · refresh token saved' : ''}</span>
            <span className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => copy(o.accessToken, 'Token copied')}><Copy className="h-3.5 w-3.5" />Copy</Button>
              <Button size="sm" variant="ghost" onClick={() => set({ accessToken: '', refreshToken: '', expiresAt: undefined })}><Trash2 className="h-3.5 w-3.5" />Clear</Button>
            </span>
          </div>
          <p className="mono truncate text-muted">{o.accessToken.slice(0, 12)}…{o.accessToken.slice(-6)}</p>
        </div>
      )}
    </div>
  )
}

/** Auth type picker + fields. Used by requests (with “inherit”) and by collections. */
export function AuthEditor({ auth, onChange, allowInherit, inheritLabel = 'Inherit auth from collection', vars = {} }: { auth: Auth; onChange: (a: Auth) => void; allowInherit?: boolean; inheritLabel?: string; vars?: Record<string, string> }) {
  const set = (p: Partial<Auth>) => onChange({ ...auth, ...p })
  const aws = auth.aws ?? emptyAws()
  const setAws = (p: Partial<AwsAuth>) => set({ aws: { ...aws, ...p } })
  return (
    <div className="max-w-xl space-y-3">
      <Field label="Type">{(id) => (
        <Select id={id} value={auth.type} onChange={(e) => set({ type: e.target.value as AuthType, ...(e.target.value === 'oauth2' && !auth.oauth ? { oauth: emptyOAuth() } : {}), ...(e.target.value === 'awsv4' && !auth.aws ? { aws: emptyAws() } : {}) })}>
          {allowInherit && <option value="inherit">{inheritLabel}</option>}
          <option value="none">No auth</option><option value="bearer">Bearer token</option><option value="basic">Basic auth</option><option value="digest">Digest auth</option>
          <option value="apikey">API key (header)</option><option value="oauth2">OAuth 2.0</option><option value="awsv4">AWS Signature v4</option>
        </Select>
      )}</Field>
      {auth.type === 'bearer' && <Field label="Token">{(id) => <Input id={id} className={mono} value={auth.token} onChange={(e) => set({ token: e.target.value })} placeholder="{{token}}" />}</Field>}
      {(auth.type === 'basic' || auth.type === 'digest') && (<>
        <Field label="Username">{(id) => <Input id={id} value={auth.username} onChange={(e) => set({ username: e.target.value })} />}</Field>
        <Field label="Password">{(id) => <Input id={id} type="password" value={auth.password} onChange={(e) => set({ password: e.target.value })} />}</Field>
        {auth.type === 'digest' && <p className="text-xs text-muted">Sends the request, answers the server’s <span className="mono">WWW-Authenticate: Digest</span> challenge, and retries. Needs the server’s headers to be readable (always true in the extension).</p>}
      </>)}
      {auth.type === 'apikey' && (<>
        <Field label="Header name">{(id) => <Input id={id} className={mono} value={auth.keyName} onChange={(e) => set({ keyName: e.target.value })} />}</Field>
        <Field label="Value">{(id) => <Input id={id} className={mono} value={auth.keyValue} onChange={(e) => set({ keyValue: e.target.value })} placeholder="{{apiKey}}" />}</Field>
      </>)}
      {auth.type === 'awsv4' && (<>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Access key">{(id) => <Input id={id} className={mono} value={aws.accessKey} onChange={(e) => setAws({ accessKey: e.target.value })} placeholder="{{awsAccessKey}}" />}</Field>
          <Field label="Secret key">{(id) => <Input id={id} type="password" className={mono} value={aws.secretKey} onChange={(e) => setAws({ secretKey: e.target.value })} placeholder="{{awsSecretKey}}" />}</Field>
        </div>
        <Field label="Session token" hint="Optional — for temporary credentials.">{(id) => <Input id={id} type="password" className={mono} value={aws.sessionToken} onChange={(e) => setAws({ sessionToken: e.target.value })} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Region">{(id) => <Input id={id} className={mono} value={aws.region} onChange={(e) => setAws({ region: e.target.value })} placeholder="us-east-1" />}</Field>
          <Field label="Service">{(id) => <Input id={id} className={mono} value={aws.service} onChange={(e) => setAws({ service: e.target.value })} placeholder="execute-api" />}</Field>
        </div>
        <p className="text-xs text-muted">Signs the request with <span className="mono">AWS4-HMAC-SHA256</span> (Authorization, X-Amz-Date{'{'}, X-Amz-Security-Token{'}'}). Multipart bodies use an unsigned payload.</p>
      </>)}
      {auth.type === 'oauth2' && <OAuthSection auth={auth} onChange={onChange} vars={vars} />}
      {auth.type === 'inherit' && <p className="text-xs text-muted">Uses the auth configured on the collection (open it with the gear icon in the sidebar).</p>}
      {['bearer', 'basic', 'apikey', 'digest', 'awsv4', 'oauth2'].includes(auth.type) && <p className="text-xs text-muted">Use {'{{variables}}'} to keep secrets out of saved requests.</p>}
    </div>
  )
}

