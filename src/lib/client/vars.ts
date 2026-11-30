const VAR = /\{\{\s*([\w.-]+)\s*\}\}/g

export const resolveVars = (text: string, vars: Record<string, string>): string =>
  text.replace(VAR, (m, name: string) => (name in vars ? vars[name] : m))

export const unresolvedVars = (text: string, vars: Record<string, string>): string[] =>
  [...new Set([...text.matchAll(VAR)].map((m) => m[1]).filter((n) => !(n in vars)))]

const SINGLE = /(?<!\{)\{([\w.-]+)\}(?!\})/g

/**
 * Explains why a URL can't be sent because of variables, or returns undefined if it's fine.
 * `envName` is the active environment (undefined when none is selected).
 */
export function explainUrlVariables(url: string, vars: Record<string, string>, envName?: string): string | undefined {
  const single = [...url.matchAll(SINGLE)].map((m) => m[1])
  if (single.length) {
    const n = single[0]
    return `Variables use double braces. Replace {${n}} with {{${n}}}.`
  }
  const missing = unresolvedVars(url, vars)
  if (!missing.length) return undefined
  const list = missing.map((m) => `{{${m}}}`).join(', ')
  if (envName === undefined) return `${list} ${missing.length > 1 ? 'are' : 'is'} not defined because no environment is selected. Pick one from the environment dropdown (top right), or create one with the gear icon.`
  const names = Object.keys(vars)
  const hints = missing.map((m) => names.find((n) => n.toLowerCase() === m.toLowerCase())).filter(Boolean)
  const defined = names.length ? ` Defined in “${envName}”: ${names.join(', ')}.` : ` The “${envName}” environment has no variables yet.`
  return `${list} ${missing.length > 1 ? "aren't" : "isn't"} defined in the active environment.${defined}${hints.length ? ` Variable names are case-sensitive — did you mean ${hints.map((h) => `{{${h}}}`).join(', ')}?` : ''}`
}
