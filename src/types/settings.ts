export type ThemePreference = 'system' | 'dark' | 'light'
export type LandingPage = 'workspace' | 'requests' | 'statistics' | 'mocks' | 'assistant' | 'settings'

export interface Settings {
  theme: ThemePreference
  landingPage: LandingPage
  compactMode: boolean
  captureFetch: boolean
  captureXhr: boolean
  ignoreStatic: boolean
  maxHistory: number
  maskAuthorization: boolean
  maskCookies: boolean
  maskSensitiveJson: boolean
  clearOnClose: boolean
  /** DevTools panel: keep captured requests across page navigations */
  preserveLog: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  landingPage: 'workspace',
  compactMode: false,
  captureFetch: true,
  captureXhr: true,
  ignoreStatic: false,
  maxHistory: 500,
  maskAuthorization: true,
  maskCookies: true,
  maskSensitiveJson: false,
  clearOnClose: false,
  preserveLog: false,
}
