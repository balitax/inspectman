import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { collectionToOpenApi, toJson, toSwaggerHtml, toYaml } from '@/lib/client/openapi-export'
import { download } from '@/lib/export'
import { toast } from '@/stores/toast-store'
import { requestContext, useWorkspaceStore } from '@/stores/workspace-store'

type Format = 'html' | 'json' | 'yaml'

const FORMATS: Record<Format, { label: string; hint: string }> = {
  html: { label: 'Swagger page', hint: 'One HTML file that shows the docs with Swagger UI. Easiest to share or host (needs internet to load Swagger UI).' },
  json: { label: 'OpenAPI JSON', hint: 'The raw spec for other tools: import into Postman/Insomnia, generate SDKs, run contract tests, or feed a docs portal.' },
  yaml: { label: 'OpenAPI YAML', hint: 'The same spec as JSON, in a format that is nicer to read and review in Git.' },
}

function Body({ id, onClose }: { id: string; onClose: () => void }) {
  const col = useWorkspaceStore((s) => s.collections.find((c) => c.id === id))
  const [format, setFormat] = useState<Format>('html')
  const result = useMemo(() => {
    if (!col) return null
    const { vars } = requestContext(useWorkspaceStore.getState(), id)
    return collectionToOpenApi(col, { vars })
  }, [col, id])
  if (!col || !result) return null

  const ops = Object.values(result.spec.paths as Record<string, object>).reduce((n, p) => n + Object.keys(p).length, 0)
  const base = col.name.replace(/[^\w.-]+/g, '_')

  const save = async () => {
    const saved = format === 'json' ? await download(`${base}.openapi.json`, toJson(result.spec), 'application/json')
      : format === 'yaml' ? await download(`${base}.openapi.yaml`, toYaml(result.spec), 'application/yaml')
      : await download(`${base}.swagger.html`, toSwaggerHtml(result.spec), 'text/html')
    if (!saved) return   // cancelled in the Save dialog: stay here
    toast.success(`${FORMATS[format].label} exported — ${ops} operation${ops === 1 ? '' : 's'}`)
    onClose()
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">Generate API docs for “{col.name}” from its requests, saved examples and auth. Secret values are never included.</p>
      <div className="space-y-2">
        <Segmented size="sm" label="Format" value={format} onChange={setFormat} options={(Object.keys(FORMATS) as Format[]).map((f) => ({ value: f, label: FORMATS[f].label }))} />
        <p className="text-xs text-muted">{FORMATS[format].hint}</p>
      </div>
      <p className="text-xs"><span className="font-medium">{ops}</span> operation{ops === 1 ? '' : 's'} will be documented.</p>
      {!!result.warnings.length && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-2 text-xs">
          <p className="mb-1 font-medium">Notes</p>
          <ul className="list-disc space-y-0.5 pl-4">{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => void save()} disabled={!ops}><Download className="h-3.5 w-3.5" />Download</Button>
      </div>
    </div>
  )
}

export function OpenApiDialog({ collectionId, onClose }: { collectionId: string | null; onClose: () => void }) {
  return (
    <Dialog open={collectionId !== null} onClose={onClose} title="Swagger / OpenAPI docs" className="w-[min(560px,calc(100vw-24px))]">
      {collectionId && <Body key={collectionId} id={collectionId} onClose={onClose} />}
    </Dialog>
  )
}
