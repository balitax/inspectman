import type { Header, HttpMethod } from './request'

export interface MockRule {
  id: string
  name: string
  method: HttpMethod | 'ANY'
  /** Glob-style pattern, `*` matches any run of characters. */
  urlPattern: string
  status: number
  headers: Header[]
  body: string
  enabled: boolean
  updatedAt: number
}

export type MockRuleInput = Omit<MockRule, 'id' | 'updatedAt'>
