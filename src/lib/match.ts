import type { MockRule } from '@/types/mock'
import type { HttpRequest } from '@/types/request'

/** Glob match: `*` is any run of characters. Matches against the full URL, or the path when the pattern starts with `/`. */
export function patternToRegExp(pattern: string): RegExp {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${esc}$`, 'i')
}

export function ruleMatches(rule: MockRule, req: Pick<HttpRequest, 'method' | 'url' | 'path'>): boolean {
  if (!rule.enabled) return false
  if (rule.method !== 'ANY' && rule.method !== req.method) return false
  const target = rule.urlPattern.startsWith('/') ? req.path : req.url
  return patternToRegExp(rule.urlPattern).test(target)
}
