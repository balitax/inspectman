import { NavTabs } from '@/components/navigation/NavTabs'
import { Toaster } from '@/components/ui/Toaster'
import { TAGLINE } from '@/lib/constants'
import { CookiesDialog } from '@/features/workspace/CookiesDialog'
import { EnvironmentDialog } from '@/features/workspace/EnvironmentDialog'
import { useUiStore } from '@/stores/ui-store'
import { cookiesAvailable } from '@/lib/cookies'
import { isDevtools } from '@/lib/env'
import { DevtoolsToolbar } from './DevtoolsToolbar'
import { CommandPalette } from './CommandPalette'
import { Toolbar } from './Toolbar'

export function AppShell({ children }: { children: React.ReactNode }) {
  const cookiesOpen = useUiStore((s) => s.cookiesDialog)
  const setCookiesOpen = useUiStore((s) => s.setCookiesDialog)
  return (
    <div className="flex h-full min-w-[320px] flex-col">
      {isDevtools ? <DevtoolsToolbar /> : <Toolbar />}
      <nav className={isDevtools ? 'flex h-8 shrink-0 items-center justify-between border-b border-border bg-bg px-1' : 'flex h-10 shrink-0 items-center justify-between border-b border-border bg-bg px-2'} aria-label="Sections">
        <NavTabs />
        {!isDevtools && <span className="hidden pr-2 text-2xs text-muted lg:block">{TAGLINE}</span>}
      </nav>
      <main className="min-h-0 flex-1">{children}</main>
      <CommandPalette />
      <EnvironmentDialog />
      {cookiesAvailable && <CookiesDialog open={cookiesOpen} onClose={() => setCookiesOpen(false)} />}
      <Toaster />
    </div>
  )
}
