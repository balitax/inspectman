import type { HttpMethod, HttpRequest } from './request'

export interface KV { id: string; key: string; value: string; enabled: boolean }
export type BodyType = 'none' | 'json' | 'text' | 'urlencoded'
export type AuthType = 'none' | 'bearer' | 'basic' | 'apikey'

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
  auth: Auth
  /** Folder path inside the collection, e.g. ["Users", "Admin"] */
  folder?: string[]
}

export interface Collection { id: string; name: string; requests: RequestDraft[] }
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
