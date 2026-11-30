/**
 * Small JSONPath evaluator: $ .name ['name'] [0] [-1] [*] .* [a:b] ..name ..* and unions [0,2] / ['a','b'].
 * Filters ([?(...)]) are not supported.
 */
type Step = { t: 'name'; v: string } | { t: 'index'; v: number } | { t: 'wild' } | { t: 'slice'; a?: number; b?: number } | { t: 'union'; v: (string | number)[] } | { t: 'desc' }

export class JsonPathError extends Error {}

function parse(path: string): Step[] {
  const p = path.trim()
  if (!p.startsWith('$')) throw new JsonPathError('Path must start with $')
  const steps: Step[] = []
  let i = 1
  while (i < p.length) {
    if (p.startsWith('..', i)) { steps.push({ t: 'desc' }); i += 2; if (p[i] === '[') continue; if (p[i] === '*') { steps.push({ t: 'wild' }); i++; continue } const m = /^[\w$-]+/.exec(p.slice(i)); if (!m) throw new JsonPathError('Expected a name after ..'); steps.push({ t: 'name', v: m[0] }); i += m[0].length; continue }
    if (p[i] === '.') {
      i++
      if (p[i] === '*') { steps.push({ t: 'wild' }); i++; continue }
      const m = /^[\w$-]+/.exec(p.slice(i)); if (!m) throw new JsonPathError(`Unexpected character at ${i}`)
      steps.push({ t: 'name', v: m[0] }); i += m[0].length; continue
    }
    if (p[i] === '[') {
      const end = p.indexOf(']', i); if (end < 0) throw new JsonPathError('Missing ]')
      const inner = p.slice(i + 1, end).trim(); i = end + 1
      if (inner === '*') steps.push({ t: 'wild' })
      else if (/^-?\d+$/.test(inner)) steps.push({ t: 'index', v: Number(inner) })
      else if (/^-?\d*:-?\d*$/.test(inner)) { const [a, b] = inner.split(':'); steps.push({ t: 'slice', a: a === '' ? undefined : Number(a), b: b === '' ? undefined : Number(b) }) }
      else if (inner.startsWith('?')) throw new JsonPathError('Filter expressions are not supported')
      else {
        const parts = inner.split(',').map((s) => s.trim()).map((s) => (/^-?\d+$/.test(s) ? Number(s) : s.replace(/^(['"])(.*)\1$/, '$2')))
        steps.push(parts.length === 1 ? (typeof parts[0] === 'number' ? { t: 'index', v: parts[0] } : { t: 'name', v: parts[0] }) : { t: 'union', v: parts })
      }
      continue
    }
    throw new JsonPathError(`Unexpected character “${p[i]}”`)
  }
  return steps
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const children = (v: unknown): unknown[] => (Array.isArray(v) ? v : isObj(v) ? Object.values(v) : [])
const self = (v: unknown, out: unknown[] = []): unknown[] => { out.push(v); for (const c of children(v)) self(c, out); return out }

export function queryJsonPath(root: unknown, path: string): unknown[] {
  let nodes: unknown[] = [root]
  for (const s of parse(path)) {
    const next: unknown[] = []
    for (const n of nodes) {
      switch (s.t) {
        case 'desc': next.push(...self(n)); break
        case 'wild': next.push(...children(n)); break
        case 'name': if (isObj(n) && !Array.isArray(n) && s.v in n) next.push(n[s.v]); break
        case 'index': if (Array.isArray(n)) { const v = n[s.v < 0 ? n.length + s.v : s.v]; if (v !== undefined) next.push(v) } break
        case 'slice': if (Array.isArray(n)) next.push(...n.slice(s.a, s.b)); break
        case 'union': for (const k of s.v) { if (typeof k === 'number' && Array.isArray(n)) { const v = n[k < 0 ? n.length + k : k]; if (v !== undefined) next.push(v) } else if (typeof k === 'string' && isObj(n) && k in n) next.push((n as Record<string, unknown>)[k]) } break
      }
    }
    nodes = next
  }
  return nodes
}
