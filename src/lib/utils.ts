import clsx, { type ClassValue } from 'clsx'

export const cn = (...inputs: ClassValue[]) => clsx(inputs)
export const uid = (prefix = 'id') => `${prefix}_${Math.random().toString(36).slice(2, 10)}`
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
