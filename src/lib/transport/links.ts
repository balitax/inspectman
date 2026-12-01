import { isDesktop } from '@/lib/env'

const external = (href: string) => /^(https?:|mailto:)/i.test(href) && (() => { try { return new URL(href, location.href).origin !== location.origin } catch { return false } })()

/** Opens a URL in the user's default browser (desktop), or a new tab elsewhere. */
export async function openExternal(url: string) {
  if (isDesktop()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(url)
  } else window.open(url, '_blank', 'noopener,noreferrer')
}

/**
 * In the desktop webview a link to another site would replace the app (or do nothing for target=_blank).
 * Send those to the default browser instead. Call once at startup.
 */
export function installExternalLinkHandler(): () => void {
  if (!isDesktop()) return () => {}
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0) return
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a) return
    const href = a.getAttribute('href') ?? ''
    if (!external(href)) return
    e.preventDefault()
    void openExternal(new URL(href, location.href).href)
  }
  document.addEventListener('click', onClick, true)
  return () => document.removeEventListener('click', onClick, true)
}
