import type { HttpRequest } from '@/types/request'
import { APP_VERSION } from './constants'
import { toHar } from './har'
import { canSaveNatively, saveTextFileNative } from './transport/files'
import { toast } from '@/stores/toast-store'

/**
 * Saves a text file. In the browser it is a normal download; in the desktop app it opens the native "Save as…" dialog.
 * Resolves to `true` when the file was saved or the download started, `false` if the user cancelled or saving failed.
 */
export async function download(filename: string, content: string, mime: string): Promise<boolean> {
  if (canSaveNatively()) {
    try {
      const path = await saveTextFileNative(filename, content)
      if (path) toast.success(`Saved to ${path}`)
      return path !== null
    } catch (e) {
      toast.error(`Could not save ${filename}: ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

export function exportJson(requests: HttpRequest[]) {
  const payload = { exportedAt: new Date().toISOString(), tool: `Inspectman ${APP_VERSION}`, count: requests.length, requests }
  download(`inspectman-requests-${stamp()}.json`, JSON.stringify(payload, null, 2), 'application/json')
}

export function exportHar(requests: HttpRequest[]) {
  download(`inspectman-${stamp()}.har`, JSON.stringify(toHar(requests, APP_VERSION), null, 2), 'application/json')
}
