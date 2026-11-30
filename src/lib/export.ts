import type { HttpRequest } from '@/types/request'
import { APP_VERSION } from './constants'
import { toHar } from './har'

export function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

export function exportJson(requests: HttpRequest[]) {
  const payload = { exportedAt: new Date().toISOString(), tool: `Inspectman ${APP_VERSION}`, count: requests.length, requests }
  download(`inspectman-requests-${stamp()}.json`, JSON.stringify(payload, null, 2), 'application/json')
}

export function exportHar(requests: HttpRequest[]) {
  download(`inspectman-${stamp()}.har`, JSON.stringify(toHar(requests, APP_VERSION), null, 2), 'application/json')
}
