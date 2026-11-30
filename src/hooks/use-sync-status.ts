import { useEffect, useMemo } from 'react'
import { hasLocalChanges, remoteHead } from '@/lib/git/status'
import { syncKey, useGitStore } from '@/stores/git-store'
import { useSyncStatusStore } from '@/stores/sync-status-store'
import { useWorkspaceStore } from '@/stores/workspace-store'

export interface SyncBadge { /** edits that were not pushed yet */ local: boolean; /** the remote branch has newer commits */ remote: boolean }

/** Per-collection sync state for the sidebar. Only collections that were synced before appear. */
export function useSyncBadges(): Record<string, SyncBadge> {
  const collections = useWorkspaceStore((s) => s.collections)
  const environments = useWorkspaceStore((s) => s.environments)
  const links = useGitStore((s) => s.links)
  const synced = useGitStore((s) => s.synced)
  const ahead = useSyncStatusStore((s) => s.ahead)
  return useMemo(() => {
    const out: Record<string, SyncBadge> = {}
    for (const c of collections) {
      const link = links[c.id]
      if (!link || !synced[syncKey(c.id, link)]) continue
      out[c.id] = { local: hasLocalChanges(c, environments, link, synced), remote: !!ahead[c.id] }
    }
    return out
  }, [collections, environments, links, synced, ahead])
}

const EVERY_MS = 5 * 60_000
const MIN_GAP_MS = 60_000

/** Polls the Git host for new commits (cheap: one request per repository). Runs only while the tab is visible. */
export function useRemoteWatch() {
  const watch = useGitStore((s) => s.watchRemote)
  useEffect(() => {
    if (!watch) return
    let last = 0
    let running = false
    const run = async () => {
      if (running || document.visibilityState !== 'visible' || Date.now() - last < MIN_GAP_MS) return
      running = true; last = Date.now()
      try {
        const { links, synced, tokens } = useGitStore.getState()
        const heads = new Map<string, Promise<string | null>>()
        for (const c of useWorkspaceStore.getState().collections) {
          const link = links[c.id]; const snap = link && synced[syncKey(c.id, link)]
          if (!link || !snap) continue
          const repoKey = [link.provider, link.baseUrl, link.repo, link.branch].join('|')
          if (!heads.has(repoKey)) heads.set(repoKey, remoteHead(link, tokens[link.provider]))
          const head = await heads.get(repoKey)!
          if (head !== null) useSyncStatusStore.getState().setAhead(c.id, head !== snap.sha)
        }
        useSyncStatusStore.getState().touch()
      } finally { running = false }
    }
    const first = setTimeout(() => void run(), 2500)
    const timer = setInterval(() => { last = 0; void run() }, EVERY_MS)
    const onFocus = () => void run()
    window.addEventListener('focus', onFocus)
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [watch])
}
