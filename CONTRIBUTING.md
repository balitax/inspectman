# Contributing to Inspectman

Thanks for helping! Bug reports, ideas and pull requests are all welcome.

## Getting set up

```bash
git clone https://github.com/balitax/inspectly-app.git
cd inspectly-app
npm install          # Node.js 20.19+ or 22.12+
npm run dev          # web app on http://localhost:5173
```

To try the Chrome extension: `npm run build`, open `chrome://extensions`, enable **Developer mode**, **Load unpacked** → `dist/`. After changing code or the manifest, rebuild and press the reload icon on the extension card (Chrome only re-reads the manifest on reload).

## Before you open a pull request

```bash
npm run typecheck    # TypeScript, including the tests
npm test             # Vitest suite
npx vite build && npm run check:dist   # build + extension sanity checks
```

CI runs the same steps on Node 20.19 and 22. Please add or update tests for behaviour you change — most logic lives in `src/lib` and `src/stores` and is easy to test without a browser (see `tests/`).

## Project layout

See the **Architecture** section of the [README](README.md). Rules of thumb:

- UI components stay thin; business logic goes in `src/lib` or a store. No component imports Chrome APIs directly (use `src/adapters`, `src/lib/env.ts`, `src/lib/bridge.ts`).
- `runDraft` in `src/stores/workspace-store.ts` is the single execution path for Send and the Collection Runner.
- Scripts (`pm.*`) run in a QuickJS sandbox inside a Web Worker. Anything that crosses the boundary must be JSON-serializable and go through `ScriptHost`.

## Things that will bite you

- **No files or folders starting with `_` in `dist/`.** Chrome refuses to load such extensions. `vite.config.ts` and `npm run check:dist` guard this.
- **Permissions are deliberate.** If you add a manifest permission, update `EXPECTED_PERMISSIONS` in `scripts/check-dist.mjs` and the permission list in the README, and explain why in the PR.
- **Secrets.** Never log, export or document credentials. Backups, generated docs and AI context are redacted/masked on purpose; keep it that way and add a test.
- **Storage keys** (`inspectly:*`, the `inspectly` IndexedDB) keep the original product name so existing users' data is still found. Don't rename them without a migration.

## Pull requests

- Keep changes focused; describe the problem and how you verified the fix.
- Conventional-style commit messages are appreciated (`feat:`, `fix:`, `docs:`, `test:` ...).
- By contributing you agree that your contributions are licensed under the project's [MIT license](LICENSE).

## Reporting security issues

Please don't open a public issue for vulnerabilities — see [SECURITY.md](SECURITY.md).
