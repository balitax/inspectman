import { Field, Input, Select } from '@/components/ui/Controls'
import type { Auth, AuthType } from '@/types/workspace'

/** Auth type picker + fields. Used by requests (with “inherit”) and by collections. */
export function AuthEditor({ auth, onChange, allowInherit, inheritLabel = 'Inherit auth from collection' }: { auth: Auth; onChange: (a: Auth) => void; allowInherit?: boolean; inheritLabel?: string }) {
  const set = (p: Partial<Auth>) => onChange({ ...auth, ...p })
  return (
    <div className="max-w-lg space-y-3">
      <Field label="Type">{(id) => (
        <Select id={id} value={auth.type} onChange={(e) => set({ type: e.target.value as AuthType })}>
          {allowInherit && <option value="inherit">{inheritLabel}</option>}
          <option value="none">No auth</option><option value="bearer">Bearer token</option><option value="basic">Basic auth</option><option value="apikey">API key (header)</option>
        </Select>
      )}</Field>
      {auth.type === 'bearer' && <Field label="Token">{(id) => <Input id={id} className="font-mono text-xs" value={auth.token} onChange={(e) => set({ token: e.target.value })} placeholder="{{token}}" />}</Field>}
      {auth.type === 'basic' && (<>
        <Field label="Username">{(id) => <Input id={id} value={auth.username} onChange={(e) => set({ username: e.target.value })} />}</Field>
        <Field label="Password">{(id) => <Input id={id} type="password" value={auth.password} onChange={(e) => set({ password: e.target.value })} />}</Field>
      </>)}
      {auth.type === 'apikey' && (<>
        <Field label="Header name">{(id) => <Input id={id} className="font-mono text-xs" value={auth.keyName} onChange={(e) => set({ keyName: e.target.value })} />}</Field>
        <Field label="Value">{(id) => <Input id={id} className="font-mono text-xs" value={auth.keyValue} onChange={(e) => set({ keyValue: e.target.value })} placeholder="{{apiKey}}" />}</Field>
      </>)}
      {auth.type === 'inherit' && <p className="text-xs text-muted">Uses the auth configured on the collection (open it with the gear icon in the sidebar).</p>}
      {auth.type !== 'none' && auth.type !== 'inherit' && <p className="text-xs text-muted">Added as a header when sending. Use {'{{variables}}'} to keep secrets out of saved requests.</p>}
    </div>
  )
}
