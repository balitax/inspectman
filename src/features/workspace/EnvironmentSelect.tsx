import { Settings2 } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { Select } from '@/components/ui/Controls'
import { useUiStore } from '@/stores/ui-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

export function EnvironmentSelect() {
  const { environments, activeEnvId, setActiveEnv } = useWorkspaceStore()
  const setOpen = useUiStore((s) => s.setEnvDialog)
  return (
    <div className="flex items-center gap-0.5">
      <Select aria-label="Active environment" value={activeEnvId ?? ''} onChange={(e) => setActiveEnv(e.target.value || null)} className="h-7 max-w-[160px] text-xs">
        <option value="">No environment</option>
        {environments.map((e) => <option key={e.id} value={e.id}>{e.name || 'Untitled'}</option>)}
      </Select>
      <IconButton label="Manage environments" onClick={() => setOpen(true)}><Settings2 className="h-4 w-4" /></IconButton>
    </div>
  )
}
