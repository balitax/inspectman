export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'
export type ResourceType = 'fetch' | 'xhr' | 'other'
export type StatusClass = '2xx' | '3xx' | '4xx' | '5xx'

export interface Header {
  name: string
  value: string
}

/** Phases in milliseconds. Mirrors the Chrome DevTools / HAR timing breakdown. */
export interface RequestTiming {
  dns: number
  connect: number
  ssl: number
  send: number
  wait: number
  receive: number
}

/**
 * Normalized request model. UI only ever sees this shape; a Chrome HAR adapter
 * (see `adapters/har-adapter.ts`) is responsible for producing it.
 */
export interface HttpRequest {
  id: string
  method: HttpMethod
  url: string
  host: string
  /** pathname + search */
  path: string
  status: number
  statusText: string
  resourceType: ResourceType
  protocol: string
  remoteAddress: string
  startedAt: number
  duration: number
  /** Response body size in bytes (transferred) */
  size: number
  timing: RequestTiming
  requestHeaders: Header[]
  responseHeaders: Header[]
  requestBody?: string
  responseBody?: string
  contentType?: string
  /** Set when produced by the replay simulation */
  replayOf?: string
  /** Set when the response was served by a (simulated) mock rule */
  mockedBy?: string
  /** Desktop app: the redirects followed to reach this response (status of each hop and where it pointed) */
  redirects?: { status: number; url: string }[]
}

export type SortKey = 'method' | 'status' | 'path' | 'resourceType' | 'duration' | 'size' | 'startedAt'
export type SortDir = 'asc' | 'desc'

export interface RequestFilters {
  search: string
  method: HttpMethod | 'all'
  status: StatusClass | 'failed' | 'all'
  type: ResourceType | 'all'
}
