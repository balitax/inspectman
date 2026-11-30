const VAR = /\{\{\s*([\w.-]+)\s*\}\}/g

export const resolveVars = (text: string, vars: Record<string, string>): string =>
  text.replace(VAR, (m, name: string) => (name in vars ? vars[name] : m))

export const unresolvedVars = (text: string, vars: Record<string, string>): string[] =>
  [...new Set([...text.matchAll(VAR)].map((m) => m[1]).filter((n) => !(n in vars)))]
