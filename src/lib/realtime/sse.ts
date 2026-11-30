/** Incremental Server-Sent Events parser (https://html.spec.whatwg.org/multipage/server-sent-events.html). */
export interface SseEvent { event: string; data: string; id?: string; retry?: number }

export class SseParser {
  private buf = ''
  private data: string[] = []
  private event = ''
  private id: string | undefined
  private retry: number | undefined

  /** Feed a decoded text chunk; returns the events completed by it. */
  push(chunk: string): SseEvent[] {
    this.buf += chunk
    const out: SseEvent[] = []
    let i: number
    // Lines end with \n, \r or \r\n. A trailing \r may be the first half of \r\n, so wait for more input.
    while ((i = this.buf.search(/\r\n|\n|\r(?!$)/)) >= 0) {
      const m = /^(\r\n|\n|\r)/.exec(this.buf.slice(i))!
      const line = this.buf.slice(0, i)
      this.buf = this.buf.slice(i + m[0].length)
      const ev = this.line(line)
      if (ev) out.push(ev)
    }
    return out
  }

  private line(line: string): SseEvent | undefined {
    if (line === '') {
      if (!this.data.length && !this.event) { this.id = undefined; this.retry = undefined; return undefined }
      const ev: SseEvent = { event: this.event || 'message', data: this.data.join('\n'), id: this.id, retry: this.retry }
      this.data = []; this.event = ''; this.id = undefined; this.retry = undefined
      return ev
    }
    if (line.startsWith(':')) return undefined // comment / keep-alive
    const c = line.indexOf(':')
    const field = c < 0 ? line : line.slice(0, c)
    let value = c < 0 ? '' : line.slice(c + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') this.data.push(value)
    else if (field === 'event') this.event = value
    else if (field === 'id') this.id = value
    else if (field === 'retry' && /^\d+$/.test(value)) this.retry = Number(value)
    return undefined
  }
}
