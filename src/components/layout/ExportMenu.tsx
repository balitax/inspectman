import { useRef } from 'react'
import { Download, FileJson, FileUp } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Menu } from '@/components/ui/Menu'
import { useVisibleRequests } from '@/hooks/use-requests'
import { exportHar, exportJson } from '@/lib/export'
import { fromHar } from '@/lib/har'
import { useRequestStore } from '@/stores/request-store'
import { toast } from '@/stores/toast-store'
import { useUiStore } from '@/stores/ui-store'

/** Export the visible requests as JSON/HAR, or import a HAR file. Shared by both toolbars. */
export function ExportMenu() {
  const visible = useVisibleRequests()
  const addMany = useRequestStore((s) => s.addMany)
  const go = useUiStore((s) => s.go)
  const fileInput = useRef<HTMLInputElement>(null)

  const doExport = (kind: 'json' | 'har') => {
    if (!visible.length) return toast.error('Nothing to export — no requests yet')
    ;(kind === 'json' ? exportJson : exportHar)(visible)
    toast.success(`Exported ${visible.length} request${visible.length === 1 ? '' : 's'} as ${kind === 'json' ? 'JSON' : 'HAR'}`)
  }

  const onImport = async (file?: File) => {
    if (!file) return
    try {
      const reqs = fromHar(JSON.parse(await file.text()))
      addMany(reqs)
      go('requests')
      toast.success(`Imported ${reqs.length} request${reqs.length === 1 ? '' : 's'} from ${file.name}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not read HAR file')
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  return (
    <>
      <Menu label="Export and import" trigger={({ toggle, ref, ...aria }) => (
        <Button ref={ref} size="sm" variant="ghost" onClick={toggle} {...aria}><Download className="h-3.5 w-3.5" /><span className="hidden md:inline">Export</span></Button>
      )} items={[
        { label: 'Export as JSON', icon: <FileJson className="h-3.5 w-3.5" />, hint: `${visible.length}`, onSelect: () => doExport('json') },
        { label: 'Export as HAR', icon: <FileJson className="h-3.5 w-3.5" />, hint: `${visible.length}`, onSelect: () => doExport('har') },
        { label: 'Import HAR file…', icon: <FileUp className="h-3.5 w-3.5" />, onSelect: () => fileInput.current?.click() },
      ]} />
      <input ref={fileInput} type="file" accept=".har,.json,application/json" hidden onChange={(e) => onImport(e.target.files?.[0])} aria-label="Import HAR file" />
    </>
  )
}
