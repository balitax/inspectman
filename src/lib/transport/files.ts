import { isDesktop } from '@/lib/env'

/**
 * Saves text to a file the user picks.
 * Desktop: a native "Save as…" dialog, handled in Rust (the page only suggests a name, it never chooses the path).
 * Returns the saved path, or `null` if the user cancelled.
 */
export async function saveTextFileNative(defaultName: string, content: string): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<string | null>('save_text_file', { defaultName, content })
}

export const canSaveNatively = isDesktop
