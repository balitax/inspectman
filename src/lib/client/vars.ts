const VAR = /\{\{\s*(\$?[\w.-]+)\s*\}\}/g

const FIRST = ['Ava', 'Liam', 'Noah', 'Mia', 'Eli', 'Zoe', 'Omar', 'Nina', 'Kai', 'Sara', 'Dewi', 'Budi']
const LAST = ['Chen', 'Silva', 'Nguyen', 'Patel', 'Kim', 'Rossi', 'Santos', 'Wijaya', 'Novak', 'Haddad']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16) }))

/** Postman-style dynamic variables, regenerated on every use. */
const DYNAMIC: Record<string, () => string> = {
  $guid: uuid,
  $randomUUID: uuid,
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)),
  $randomBoolean: () => String(Math.random() < 0.5),
  $randomFirstName: () => pick(FIRST),
  $randomLastName: () => pick(LAST),
  $randomFullName: () => `${pick(FIRST)} ${pick(LAST)}`,
  $randomEmail: () => `${pick(FIRST)}.${pick(LAST)}${Math.floor(Math.random() * 99)}@example.com`.toLowerCase(),
  $randomIP: () => Array.from({ length: 4 }, () => Math.floor(Math.random() * 255)).join('.'),
  $randomColor: () => pick(['red', 'green', 'blue', 'orange', 'purple', 'teal']),
}
export const DYNAMIC_VARIABLES = Object.keys(DYNAMIC)
export const isDynamic = (name: string) => name in DYNAMIC

export const resolveVars = (text: string, vars: Record<string, string>): string =>
  text.replace(VAR, (m, name: string) => (name in vars ? vars[name] : name in DYNAMIC ? DYNAMIC[name]() : m))

export const unresolvedVars = (text: string, vars: Record<string, string>): string[] =>
  [...new Set([...text.matchAll(VAR)].map((m) => m[1]).filter((n) => !(n in vars) && !isDynamic(n)))]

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
  const defined = names.length ? ` Defined: ${names.join(', ')}.` : ` The “${envName}” environment has no variables yet.`
  return `${list} ${missing.length > 1 ? "aren't" : "isn't"} defined in the active environment or collection.${defined}${hints.length ? ` Variable names are case-sensitive — did you mean ${hints.map((h) => `{{${h}}}`).join(', ')}?` : ''}`
}
