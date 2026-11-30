/**
 * Libraries scripts may use (`_`, `CryptoJS`, `moment`, and `require()` of the same names).
 * They are large, so each is loaded as a separate chunk and only injected into a VM when the script mentions it.
 */
export type LibName = 'lodash' | 'crypto-js' | 'moment'

const PATTERNS: [LibName, RegExp][] = [
  ['lodash', /\b_\b|lodash/],
  ['crypto-js', /CryptoJS|crypto-js/],
  ['moment', /\bmoment\b/],
]

export const libsFor = (source: string): LibName[] => PATTERNS.filter(([, re]) => re.test(source)).map(([n]) => n)

export async function libSource(name: LibName): Promise<string> {
  switch (name) {
    case 'lodash': return (await import('lodash/lodash.min.js?raw')).default
    case 'crypto-js': return (await import('crypto-js/crypto-js.js?raw')).default
    case 'moment': return (await import('moment/min/moment.min.js?raw')).default
  }
}
