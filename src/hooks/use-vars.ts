import { useMemo } from 'react'
import { requestContext, useWorkspaceStore } from '@/stores/workspace-store'

/** Variables for a request: collection variables overridden by the active environment, plus the collection's auth for “inherit”. */
export function useRequestContext(collectionId?: string) {
  const environments = useWorkspaceStore((s) => s.environments)
  const activeEnvId = useWorkspaceStore((s) => s.activeEnvId)
  const collections = useWorkspaceStore((s) => s.collections)
  return useMemo(() => requestContext({ environments, activeEnvId, collections }, collectionId), [environments, activeEnvId, collections, collectionId])
}

export const useActiveVars = (collectionId?: string) => useRequestContext(collectionId).vars
