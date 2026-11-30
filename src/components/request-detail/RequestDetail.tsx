import { useState } from 'react'
import { MethodBadge, StatusBadge } from '@/components/ui/Badges'
import { Tabs, type TabDef } from '@/components/ui/Tabs'
import { BodyViewer } from '@/components/json-viewer/BodyViewer'
import { useSelectedRequest } from '@/hooks/use-requests'
import { HeadersTab } from './HeadersTab'
import { OverviewTab } from './OverviewTab'
import { RequestActions } from './RequestActions'
import { TimingTab } from './TimingTab'

type TabId = 'overview' | 'headers' | 'payload' | 'response' | 'timing'

export function RequestDetail() {
  const r = useSelectedRequest()
  const [tab, setTab] = useState<TabId>('overview')
  if (!r) return null

  const tabs: TabDef<TabId>[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'headers', label: 'Headers' },
    { id: 'payload', label: 'Payload', badge: r.requestBody ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-label="has payload" /> : null },
    { id: 'response', label: 'Response' },
    { id: 'timing', label: 'Timing' },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <MethodBadge method={r.method} />
        <StatusBadge status={r.status} />
        <span className="mono min-w-0 flex-1 truncate" title={r.path}>{r.path}</span>
        <RequestActions request={r} />
      </div>
      <div className="shrink-0 border-b border-border px-1"><Tabs tabs={tabs} value={tab} onChange={setTab} label="Request details" idPrefix="detail" /></div>
      <div role="tabpanel" id={`detail-panel-${tab}`} aria-labelledby={`detail-tab-${tab}`} className="min-h-0 flex-1 overflow-auto">
        {tab === 'overview' && <OverviewTab r={r} />}
        {tab === 'headers' && <HeadersTab r={r} />}
        {tab === 'payload' && <BodyViewer key={`p-${r.id}`} kind="payload" text={r.requestBody} emptyTitle="No request payload" emptyHint={`${r.method} requests like this one don't send a body.`} />}
        {tab === 'response' && <BodyViewer key={`r-${r.id}`} kind="response" text={r.responseBody} emptyTitle="No response body" emptyHint={r.status === 204 ? '204 No Content — the server intentionally returned nothing.' : r.status === 304 ? '304 Not Modified — the cached copy is still valid.' : 'This response has no body to preview.'} />}
        {tab === 'timing' && <TimingTab r={r} />}
      </div>
    </div>
  )
}
