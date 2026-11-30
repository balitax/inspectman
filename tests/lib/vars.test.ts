import { describe, expect, it } from 'vitest'
import { explainUrlVariables, isDynamic, resolveVars, unresolvedVars } from '@/lib/client/vars'

describe('resolveVars', () => {
  it('replaces defined variables, tolerating spaces', () => {
    expect(resolveVars('{{base}}/a/{{ id }}', { base: 'https://x.io', id: '7' })).toBe('https://x.io/a/7')
  })
  it('leaves unknown variables untouched', () => {
    expect(resolveVars('{{nope}}/x', {})).toBe('{{nope}}/x')
  })
  it('evaluates dynamic variables on every use', () => {
    const out = resolveVars('{{$guid}}|{{$guid}}|{{$timestamp}}|{{$randomInt}}', {})
    const [a, b, ts, n] = out.split('|')
    expect(a).toMatch(/^[0-9a-f-]{36}$/)
    expect(a).not.toBe(b)
    expect(Number(ts)).toBeGreaterThan(1_700_000_000)
    expect(Number(n)).toBeGreaterThanOrEqual(0)
  })
  it('lets a defined variable shadow a dynamic one', () => {
    expect(resolveVars('{{$guid}}', { $guid: 'fixed' })).toBe('fixed')
  })
})

describe('unresolvedVars / isDynamic', () => {
  it('lists each missing name once and ignores dynamic variables', () => {
    expect(unresolvedVars('{{a}} {{a}} {{b}} {{$guid}}', { b: '1' })).toEqual(['a'])
    expect(isDynamic('$randomEmail')).toBe(true)
    expect(isDynamic('x')).toBe(false)
  })
})

describe('explainUrlVariables', () => {
  it('explains single braces', () => {
    expect(explainUrlVariables('{baseurl}/posts', {}, 'Dev')).toMatch(/double braces.*\{\{baseurl\}\}/)
  })
  it('suggests the right case', () => {
    expect(explainUrlVariables('{{baseurl}}/p', { baseUrl: 'x' }, 'Dev')).toMatch(/did you mean \{\{baseUrl\}\}/)
  })
  it('says so when no environment is selected', () => {
    expect(explainUrlVariables('{{base}}/p', {}, undefined)).toMatch(/no environment is selected/)
  })
  it('is silent when everything resolves', () => {
    expect(explainUrlVariables('{{base}}/p', { base: 'x' }, 'Dev')).toBeUndefined()
  })
})
