import type { HttpMethod, HttpRequest } from './request'

export interface KV {
  id: string; key: string; value: string; enabled: boolean
  /** form-data rows only */
  type?: 'text' | 'file'
  fileName?: string
  /** Key into the in-memory file registry (files are not persisted) */
  fileId?: string
}
export type BodyType = 'none' | 'json' | 'text' | 'xml' | 'html' | 'urlencoded' | 'formdata'
export type AuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey'

export interface Auth {
  type: AuthType
  token: string
  username: string
  password: string
  keyName: string
  keyValue: string
}

/** An editable request, as in a Postman tab. Supports {{variables}} in url, headers, body and auth. */
export interface RequestDraft {
  id: string
  name: string
  method: HttpMethod
  url: string
  params: KV[]
  headers: KV[]
  bodyType: BodyType
  body: string
  form: KV[]
  /** multipart/form-data fields (text or file) */
  multipart?: KV[]
  auth: Auth
  /** Saved example responses */
  examples?: Example[]
  /** Folder path inside the collection, e.g. ["Users", "Admin"] */
  folder?: string[]
}

export interface Example { id: string; name: string; status: number; statusText: string; headers: { name: string; value: string }[]; body: string; savedAt: number }

export interface Collection {
  id: string
  name: string
  requests: RequestDraft[]
  /** Auth that requests set to “inherit” use */
  auth?: Auth
  /** Collection variables (environment variables win over these) */
  variables?: KV[]
}
export interface Environment { id: string; name: string; vars: KV[] }

export interface Tab {
  /** Same as draft.id */
  draft: RequestDraft
  collectionId?: string
  dirty: boolean
}

export interface ResponseState {
  sending: boolean
  /** The completed exchange, in the same normalized shape the inspector uses */
  request?: HttpRequest
  error?: string
  /** Set when the error is about variables, so the UI can offer to open the environment editor */
  errorKind?: 'variables'
}
