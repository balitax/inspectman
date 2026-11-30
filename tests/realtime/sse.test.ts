import { describe, expect, it } from 'vitest'
import { SseParser } from '@/lib/realtime/sse'

const feed = (...chunks: string[]) => { const p = new SseParser(); return chunks.flatMap((c) => p.push(c)) }

describe('SseParser', () => {
  it('assembles events split across chunks', () => {
    expect(feed('data: hel', 'lo\n\n')).toEqual([{ event: 'message', data: 'hello', id: undefined, retry: undefined }])
  })
  it('supports named events, multi-line data and ids', () => {
    expect(feed('event: tick\ndata: 1\ndata: 2\nid: 7\n\n')).toEqual([{ event: 'tick', data: '1\n2', id: '7', retry: undefined }])
  })
  it('ignores comments (keep-alives)', () => {
    expect(feed(': ping\n\ndata: x\n\n')).toHaveLength(1)
  })
  it('handles CRLF, a split CR/LF pair and "data:" without a space', () => {
    expect(feed('data: crlf\r\n\r\n').map((e) => e.data)).toEqual(['crlf'])
    expect(feed('data: split\r', '\n\n').map((e) => e.data)).toEqual(['split'])
    expect(feed('data:nospace\n\n').map((e) => e.data)).toEqual(['nospace'])
  })
  it('parses retry', () => {
    expect(feed('retry: 3000\ndata\n\n')[0]).toMatchObject({ retry: 3000, data: '' })
  })
})
