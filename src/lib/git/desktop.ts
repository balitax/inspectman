import { isDesktop } from '@/lib/env'

export interface DesktopGitFiles {
  /** Resolved HEAD commit. */
  head: string
  /** Checked-out branch (the repository default when none was requested). */
  branch: string
  /** Repository-relative path → file text (only Inspectman collection format files). */
  files: Record<string, string>
}

/**
 * Desktop only: clones a repository with the system `git` (SSH keys and credential helpers work as usual) and
 * returns its Inspectman collection files. The page never chooses a path; Rust uses a temporary directory and
 * removes it afterwards.
 */
export async function gitImportDesktop(url: string, branch?: string): Promise<DesktopGitFiles> {
  if (!isDesktop()) throw new Error('Git clone is only available in the desktop app.')
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<DesktopGitFiles>('git_import', { url, branch: branch?.trim() || null })
}
