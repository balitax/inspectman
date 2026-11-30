import { useMemo } from 'react'
import { activeVars, useWorkspaceStore } from '@/stores/workspace-store'

export function useActiveVars() {
  const environments = useWorkspaceStore((s) => s.environments)
  const activeEnvId = useWorkspaceStore((s) => s.activeEnvId)
  return useMemo(() => activeVars({ environments, activeEnvId }), [environments, activeEnvId])
}
