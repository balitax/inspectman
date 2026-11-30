import { Braces, Link2, ListTree, Play, Sparkles, X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { useCopy } from '@/hooks/use-copy'
import { draftFromHttpRequest } from '@/lib/client/from-request'
import { headersToText, toCurl } from '@/lib/curl'
import { useAiStore } from '@/stores/ai-store'
import { useRequestStore } from '@/stores/request-store'
import { useUiStore } from '@/stores/ui-store'
import { useWorkspaceStore } from '@/stores/workspace-store'
import type { HttpRequest } from '@/types/request'

export function RequestActions({ request }: { request: HttpRequest }) {
  const copy = useCopy()
  const select = useRequestStore((s) => s.select)
  const go = useUiStore((s) => s.go)
  const setContextKind = useAiStore((s) => s.setContextKind)

  // Re-send in the Workspace using the original (unmasked) request.
  const replay = () => {
    const raw = useRequestStore.getState().requests.find((r) => r.id === request.id) ?? request
    const ws = useWorkspaceStore.getState()
    const id = ws.openDraft(draftFromHttpRequest(raw))
    go('workspace')
    void ws.send(id)
  }

  return (
    <div className="flex items-center gap-0.5">
      <IconButton label="Copy URL" onClick={() => copy(request.url, 'URL copied')}><Link2 className="h-3.5 w-3.5" /></IconButton>
      <IconButton label="Copy as cURL" onClick={() => copy(toCurl(request), 'cURL command copied')}><Braces className="h-3.5 w-3.5" /></IconButton>
      <IconButton label="Copy request headers" onClick={() => copy(headersToText(request.requestHeaders), 'Request headers copied')}><ListTree className="h-3.5 w-3.5" /></IconButton>
      <IconButton label="Ask AI about this request" onClick={() => { setContextKind('request'); go('assistant') }}><Sparkles className="h-3.5 w-3.5" /></IconButton>
      <Button size="sm" variant="primary" className="mx-1" onClick={replay} title="Open in the Workspace and send again"><Play className="h-3.5 w-3.5" />Replay</Button>
      <IconButton label="Close details (Esc)" tipSide="left" onClick={() => select(null)}><X className="h-4 w-4" /></IconButton>
    </div>
  )
}
