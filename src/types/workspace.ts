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
export type AuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey' | 'digest' | 'awsv4' | 'oauth2'

export interface AwsAuth { accessKey: string; secretKey: string; sessionToken: string; region: string; service: string }
export type OAuthGrant = 'client_credentials' | 'password' | 'authorization_code'
export interface OAuthConfig {
  grant: OAuthGrant
  tokenUrl: string
  authUrl: string
  clientId: string
  clientSecret: string
  scope: string
  username: string
  password: string
  usePkce: boolean
  /** Where the client credentials go when asking for a token */
  clientAuth: 'header' | 'body'
  headerPrefix: string
  accessToken: string
  refreshToken: string
  /** epoch ms */
  expiresAt?: number
}

export interface Auth {
  type: AuthType
  token: string
  username: string
  password: string
  keyName: string
  keyValue: string
  aws?: AwsAuth
  oauth?: OAuthConfig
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
  /** 'http' (default), 'ws' (WebSocket) or 'sse' (Server-Sent Events) */
  kind?: 'http' | 'ws' | 'sse'
  /** WebSocket subprotocols, comma separated */
  wsProtocols?: string
  /** Per-request settings */
  settings?: { timeoutMs?: number }
  /** Saved example responses */
  examples?: Example[]
  /** Assertions evaluated after each send */
  tests?: Assertion[]
  /** Values saved into variables after each send */
  extract?: Extraction[]
  /** Postman-style scripts (run in an isolated QuickJS sandbox) */
  preScript?: string
  testScript?: string
  /** Folder path inside the collection, e.g. ["Users", "Admin"] */
  folder?: string[]
  /** Free-text documentation (Markdown). Shown in generated docs and the OpenAPI spec. */
  description?: string
}

export type AssertSource = 'status' | 'time' | 'size' | 'header' | 'body' | 'jsonpath'
export type AssertOp = 'equals' | 'notEquals' | 'contains' | 'notContains' | 'exists' | 'notExists' | 'lt' | 'lte' | 'gt' | 'gte' | 'matches'

/** A declarative check run against the response (Postman “Tests”, without scripting). */
export interface Assertion { id: string; enabled: boolean; source: AssertSource; /** header name or JSONPath */ target: string; op: AssertOp; value: string }

/** Copies a value out of the response into a variable (e.g. a token), for chaining requests. */
export interface Extraction { id: string; enabled: boolean; source: 'jsonpath' | 'header' | 'status' | 'body'; target: string; variable: string; scope: 'environment' | 'collection' }

export interface TestResult { id: string; label: string; passed: boolean; detail: string }
export interface Extracted { variable: string; value: string; scope: 'environment' | 'collection'; saved: boolean }

export interface Example { id: string; name: string; status: number; statusText: string; headers: { name: string; value: string }[]; body: string; savedAt: number }

export interface Collection {
  id: string
  name: string
  requests: RequestDraft[]
  /** Auth that requests set to “inherit” use */
  auth?: Auth
  /** Collection variables (environment variables win over these) */
  variables?: KV[]
  /** Scripts that run before/after every request in the collection */
  preScript?: string
  testScript?: string
  /** Collection-level documentation */
  description?: string
  /** Folder documentation, keyed by folderKey(path) */
  folders?: Record<string, { description?: string }>
  /** false = scripts are stored but never run (default for imported collections that contain scripts) */
  scriptsEnabled?: boolean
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
  tests?: TestResult[]
  extracted?: Extracted[]
  error?: string
  /** Set when the error is about variables, so the UI can offer to open the environment editor */
  errorKind?: 'variables' | 'script'
}
