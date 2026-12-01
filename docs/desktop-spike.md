# Desktop app: phase 0 spike (Tauri v2)

Goal: find out, before committing to a desktop app, whether the existing app and the network features it needs work inside Tauri's system webviews (WKWebView on macOS, WebView2 on Windows), and how big the result is.

How to reproduce: `node spike/run.mjs` (needs Rust; see below). The CI job **Desktop spike** runs the same thing on macOS and Windows and uploads the reports. The checks live in `spike/main.ts` and run inside the real webview; the app reports to Rust, which writes a file and exits, so no human is needed.

## Result: go

| Check | macOS (local, WKWebView) | macOS (CI) | Windows (CI, WebView2) |
|---|---|---|---|
| Secure context, `crypto.subtle` | pass | pass | pass |
| QuickJS sandbox: Worker module + WASM, `pm.test` | pass | pass | pass |
| Infinite loop stopped after 3 s, UI stays responsive (≈57–60 of ≈60 timer ticks) | pass | pass | pass |
| localStorage and IndexedDB survive an app restart | pass | pass | pass |
| Plain `fetch` is blocked by CORS (for contrast) | pass | pass | pass |
| `plugin-http`: bypasses CORS | pass | pass | pass |
| Forbidden request headers (`Cookie`, `Origin`, `Referer`, `User-Agent`) are sent | pass | pass | pass |
| Redirects can be followed or observed (`maxRedirections: 0` → 302 + `Location`) | pass | pass | pass |
| A request can be aborted (≈300 ms) | pass | pass | pass |
| SSE streams incrementally (first chunk ≈170 ms, not at the end) | pass | pass | pass |
| `Set-Cookie` is readable, one value per cookie (`getSetCookie()`), so we can keep our own cookie jar | pass | pass | pass |
| WebSocket with handshake `Authorization` header, echo | pass | pass | pass |
| WebSocket close code (4401) readable | pass | pass | pass (**only with the buffered connect below**) |
| Buffered WebSocket connect: greeting + close frame never lost | pass | pass | pass |

### The one real finding: WebSocket messages can be lost on connect

`@tauri-apps/plugin-websocket` registers its listener list only after `connect()` resolves and drops any message that arrives earlier. A server that sends a greeting or closes right after the handshake (very common: auth failures use 4401) loses that message. It happened on Windows in CI: the close frame never arrived, and on another launch the greeting was lost too. macOS timing hides it, which is why it can pass locally.

Fix, verified on both platforms: connect through our own `connectBuffered()` (`spike/main.ts`), which creates the channel first, buffers messages until the first listener attaches, then replays them. **The desktop transport must use it for every WebSocket.**

## Size (release build, real app embedded)

| | Size |
|---|---|
| `Inspectman.app` on disk (macOS arm64) | **8.7 MB** |
| `Inspectman.app` zipped | **5.8 MB** |
| Release executable | 7.4 MB (macOS arm64 and Windows x64, with the spike page only) |
| Web assets embedded (the production build) | 5.5 MB before compression |

For comparison, an Electron app starts at roughly 100 MB. A `.dmg` or Windows installer should land in the same range as the zipped app, but installers have not been built yet, so treat that as an estimate.

## Build times

- First Rust build, debug, M-series Mac: 5 min 26 s (≈600 crates). Later builds: seconds to ~3 min (release with LTO).
- CI (`macos-latest`, `windows-latest`): about 4–8 min with a cold cache, faster with `rust-cache`.

## Not verified yet (phase 1+)

- Minimum macOS: WKWebView follows the OS's Safari engine. Tested on macOS 26 (local) and the CI runner only. A floor of **macOS 13** is proposed; older systems are untested.
- Windows 10 machines without a recent WebView2 runtime (the installer can bootstrap it).
- TLS: self-signed certificates, custom CAs, client certificates, proxies.
- Large or binary responses, upload bodies, `multipart/form-data` with files.
- File save dialogs (`saveFile()`), drag and drop, menus, deep links.
- OAuth authorization-code flow through a loopback redirect.
- Code signing, notarization, updater, installers.
- Automated UI tests of the desktop shell: Tauri's WebDriver does not support macOS (WKWebView), so macOS needs WebKit-based tests (Playwright WebKit) plus the in-webview checks used here; Windows can use `tauri-driver`.

## Developer notes

- Install Rust with `rustup`. If the install fails with `could not rename 'downloaded' file ... No such file or directory`, retry with `RUSTUP_IO_THREADS=1`. Do not call `rustc`/`cargo` while a toolchain install is running: the `rustup` proxy starts a second install and the two corrupt each other.
- `plugin-http` needs the `unsafe-headers` Cargo feature for `Cookie`, `Origin` and similar, and a capability (`src-tauri/capabilities/default.json`) that allows the URLs; for a real client that means `http://*` and `https://*`.
- The bundle identifier is `dev.inspectman.desktop` (an identifier ending in `.app` clashes with the macOS bundle extension). It also decides where the webview stores its data, so changing it later resets users' data.

## Proposed phase 1

1. Add `platform: 'web' | 'extension' | 'desktop'` to `lib/env.ts` and a `Transport` interface (HTTP, WebSocket, SSE, cookies, OAuth redirect, save file). Route `send.ts`, `realtime-store.ts`, `oauth.ts`, the Git providers and the AI providers through it. Web and extension keep today's behavior.
2. Desktop transport on `plugin-http` and `connectBuffered()`; a cookie jar in TypeScript; OAuth through a loopback redirect and the system browser; `saveFile()` through `plugin-dialog` and `plugin-fs`.
3. A desktop build target (`dist-desktop`, no extension files), app menu, external links open in the browser, strict CSP and the narrowest capabilities that still allow an API client.
4. CI: build unsigned apps for macOS and Windows on every tag, attach them to the release, run the in-webview checks as a smoke test.

## Phase 1 progress

Done: the transport layer (`src/lib/transport/`), native HTTP for send, SSE, OAuth tokens, Git hosts and AI providers; native WebSocket with the buffered connect; a native Save-as dialog (Rust, the page never picks the path); external links in the default browser; HTML drag-and-drop kept working; the plugin's hidden cookie jar disabled and replaced by `src/lib/cookie-jar.ts`; OAuth authorization code through a loopback redirect on `127.0.0.1:53682`; unsigned installers built in CI (macOS universal DMG 12.0 MB, Windows NSIS 4.1 MB).

Found along the way:
- `tauri-plugin-http` ships a **persistent, automatic cookie jar** (`.cookies` in the app data directory) that replays cookies from earlier responses. The spike check `http-has-no-hidden-cookie-jar` failed with `Cookie: b=2; a=1` until the plugin's `cookies` feature was switched off.
- Connection failures from the HTTP plugin carry no cause ("error sending request for url (...)"); WebSocket failures do ("Connection refused (os error 61)"). Fixed with a small Rust command, `diagnose_connection`, that the app asks after a failure (one HEAD request, no redirects; returns the error chain, e.g. `Connection refused (os error 61)`).
- Redirects were followed inside the plugin, so cookies set on intermediate hops were lost. The app now follows them itself (`maxRedirections: 0`, up to 10 hops): cookies are stored per hop, `Authorization` and explicit `Cookie` are not carried to another origin, 301/302 on POST and 303 become GET, 307/308 keep method and body, and the chain shows in the Overview tab.

Not yet: application menu, signing and notarization, automatic updates, proxy and certificate settings.
