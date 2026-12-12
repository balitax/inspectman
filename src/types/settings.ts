export type ThemeName = 'light' | 'dark' | 'midnight' | 'nord' | 'solarized'
/** Kept for callers that want to type a stored preference (includes the automatic mode). */
export type ThemePreference = ThemeName | 'system'
export type LandingPage = 'workspace' | 'requests' | 'statistics' | 'mocks' | 'assistant' | 'settings'

export interface Settings {
  theme: ThemeName
  /** Resolve Light/Dark from the OS (or DevTools) instead of the selected palette. */
  followSystem: boolean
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
  /** Workspace: where the response panel sits relative to the request */
  responseLayout: 'bottom' | 'right'
  /** Extension only: send the browser's cookies with Workspace requests */
  sendCookies: boolean
  /** 0 = no timeout */
  defaultTimeoutMs: number
  /** Desktop and extension: announce a newer GitHub release once */
  notifyUpdates: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  followSystem: false,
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
  responseLayout: 'bottom',
  sendCookies: false,
  defaultTimeoutMs: 0,
  notifyUpdates: true,
}
