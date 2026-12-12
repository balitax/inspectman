<p align="center">
  <img src="docs/logo.png" alt="Inspectman logo" width="112" />
</p>

<h1 align="center">Inspectman</h1>

<p align="center"><strong>Your API traffic. Under control.</strong></p>

<p align="center">
  A fast, private API client and HTTP inspector for the browser: a Postman-style workspace,
  a DevTools network-capture panel, mocks, sandboxed scripting, <strong>team collaboration through Git</strong>,
  <strong>Swagger/OpenAPI docs</strong> and a bring-your-own-key AI assistant.<br />
  Runs as a <strong>Chrome extension</strong>, a <strong>desktop app</strong> (macOS and Windows) or a <strong>web app</strong>. No account. No backend. Your data stays on your machine.
</p>

<p align="center">
  <a href="https://github.com/balitax/inspectman/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/balitax/inspectman/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green" /></a>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white" />
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white" />
  <img alt="Chrome Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285f4?logo=googlechrome&logoColor=white" />
  <img alt="QuickJS sandbox" src="https://img.shields.io/badge/Scripts-QuickJS%20sandbox-ff2455" />
</p>

<p align="center">
  <img src="docs/screenshots/workspace.png" alt="Inspectman workspace: request builder with variable highlighting and a JSON response viewer" width="100%" />
</p>

---

## Contents

- [Why Inspectman](#why-inspectman)
- [Features](#features)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [Two ways to use the extension](#two-ways-to-use-the-extension)
- [Team collaboration with Git](#team-collaboration-with-git)
- [API documentation](#api-documentation)
- [Desktop app](#desktop-app-macos-and-windows-preview)
- [Scripting](#scripting)
- [Import & export](#import--export)
- [AI assistant (bring your own key)](#ai-assistant-bring-your-own-key)
- [Privacy & security](#privacy--security)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Architecture](#architecture)
- [Development](#development)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Why Inspectman

| | |
|---|---|
| **Build and capture in one tool** | Compose requests like in Postman, or open DevTools and watch the real traffic of the page you are debugging, then replay or mock any request with one click. |
| **Local-first** | Collections, environments, history and settings live in your browser (`localStorage` and IndexedDB). There is no server and nothing to sign in to. |
| **Team-ready without a server** | Share a collection through the Git host you already use (GitHub, GitLab, Gitea/Forgejo, Bitbucket). Every request is its own file, so edits merge cleanly and show up in normal reviews. |
| **Docs for free** | Turn a collection into Markdown, an HTML page, or a Swagger/OpenAPI spec, generated from the requests, examples and descriptions you already have. |
| **Safe by design** | Scripts run in an isolated QuickJS VM with no network, DOM or timers. Secrets never leave your machine when you sync or export. AI requests go straight from your browser to the provider you choose, with secrets masked first. |

## Features

**Build and send**
- Request tabs, method and URL bar with `{{variable}}` highlighting, params synced with the URL, headers, and bodies in JSON, text, XML, HTML, `form-data` (with file upload) or `x-www-form-urlencoded`.
- Auth: inherit from collection, Bearer, Basic, **Digest**, API key, **OAuth 2.0** (client credentials, password, authorization code with PKCE, automatic refresh) and **AWS Signature v4**.
- Per-request **timeout**, with a global default.
- **WebSocket** and **Server-Sent Events** clients: connect, send, filter and download message logs.
- Collections with nested folders, drag and drop, duplicate and rename; collection-level auth, variables and scripts.
- Environments, collection variables, globals and dynamic variables (`{{$guid}}`, `{{$timestamp}}`, `{{$randomEmail}}` ...).
- **Descriptions** (Markdown) for requests, folders and collections.
- Code snippets for cURL, JavaScript (`fetch`, `axios`), Python, Go, PHP, Swift and Kotlin.
- **Backup and restore** of your whole workspace, with optional credential redaction.

**Collaborate and document**
- **Sync with Git** (GitHub, GitLab, Gitea/Forgejo, Bitbucket; self-hosted supported): one-click, per-request three-way merge with conflict choices, secrets never pushed ([details](#team-collaboration-with-git)).
- **Import from Git**: paste an HTTPS or SSH repository URL, preview the collections it contains and import them. GitHub, GitLab, Gitea/Forgejo and Bitbucket are read through their API; other hosts and real SSH transport use the desktop app's `git` clone.
- **Sync status in the sidebar**: in sync, unpushed changes, or new commits on the remote.
- **API documentation**: Markdown, a self-contained HTML page, or a **Swagger/OpenAPI 3** spec (JSON, YAML or a Swagger UI page) ([details](#api-documentation)).

**Test and automate**
- Declarative **Tests** (status, time, size, header, body, JSON value) and **Save to variable** to chain requests, no scripting required.
- `pm.*` **Scripts**: pre-request and post-response, in a sandbox ([details](#scripting)).
- **Collection Runner** with iterations, delay, stop-on-failure and CSV/JSON data files.
- **Console** that logs every send: resolved request, response, tests, saved variables and errors.

**Inspect and debug**
- Live network capture in a DevTools panel, with record, clear, reload and preserve-log controls.
- Request inspector: headers, payload, response (tree, pretty, raw), timing waterfall.
- Response viewer with text search, **JSONPath** filtering, download and saved **examples**.
- History that survives reloads, statistics charts, and HAR import/export.
- Cookie manager (extension only) built on `chrome.cookies`.

**Mock and assist**
- **Mocks**: create a rule from any real request in one click; matching requests get the canned response locally.
- **AI assistant** with eight providers: explain, diagnose, generate mocks and TypeScript types, review security, analyse traffic.
- **Command palette** (`Ctrl/⌘ K`) to jump anywhere.

**Appearance and updates**
- **Five themes**: Light, Dark, Midnight, Nord and Solarized, plus **Follow system appearance** to track your OS's light/dark mode. Charts, toolbars, the command palette and the DevTools panel all follow the selected palette.
- **Update notifications** (desktop app and extension): GitHub Releases is checked once a day and a newer version is announced exactly once, with a button that opens the release page. Settings → About has a manual **Check now** and a **Notify me about new versions** switch; the web build never checks.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/git-sync.png" alt="Sync dialog showing changes to push, changes to pull and a conflict to resolve" /><br /><sub><b>Git sync.</b> Your changes, your teammates' changes and conflicts, resolved per request.</sub></td>
    <td width="50%"><img src="docs/screenshots/swagger.png" alt="Generated Swagger UI page with an operation description" /><br /><sub><b>Swagger docs.</b> Generated from your collection, including descriptions.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/inspector.png" alt="Request inspector with a failed payment request selected" /><br /><sub><b>Inspector.</b> Live traffic, failed requests highlighted, response tree. This is the same view used in the DevTools panel.</sub></td>
    <td width="50%"><img src="docs/screenshots/statistics.png" alt="Statistics dashboard with charts" /><br /><sub><b>Statistics.</b> Status, method, latency and endpoint breakdowns derived from your history.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/scripts.png" alt="Post-response script and passing test results" /><br /><sub><b>Scripts and tests.</b> Postman-style <code>pm.test</code> scripts running in the sandbox.</sub></td>
    <td width="50%"><img src="docs/screenshots/runner.png" alt="Collection runner results" /><br /><sub><b>Collection Runner.</b> Run a whole collection or folder, with data files and per-test results.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/mocks.png" alt="Mock rule created from a captured request" /><br /><sub><b>Mocks.</b> A rule prefilled from a real request: method, URL, status, headers and body.</sub></td>
    <td width="50%"><img src="docs/screenshots/code.png" alt="Generated Python code snippet" /><br /><sub><b>Code generation.</b> cURL, fetch, axios, Python, Go, PHP, Swift, Kotlin.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/palette.png" alt="Command palette" /><br /><sub><b>Command palette.</b> Pages, saved requests, history, environments and actions.</sub></td>
    <td width="50%"><img src="docs/screenshots/assistant.png" alt="AI assistant with quick actions" /><br /><sub><b>AI assistant.</b> Bring your own key; context is masked and previewable.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/websocket.png" alt="WebSocket client with sent and received messages" /><br /><sub><b>WebSocket.</b> Connect, send with <code>{{variables}}</code>, inspect every message.</sub></td>
    <td width="50%"><img src="docs/screenshots/sse.png" alt="Server-Sent Events stream" /><br /><sub><b>Server-Sent Events.</b> Live event stream with named events, custom headers and auth.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/oauth.png" alt="OAuth 2.0 configuration with an access token" /><br /><sub><b>OAuth 2.0.</b> Get a token once; it is refreshed automatically on Send.</sub></td>
    <td width="50%"><img src="docs/screenshots/backup.png" alt="Data and backup settings" /><br /><sub><b>Backup and restore.</b> Export, merge or replace your workspace; credentials are opt-in.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/tests.png" alt="Declarative tests and results" /><br /><sub><b>Declarative tests.</b> Assertions without writing code.</sub></td>
    <td width="50%"><img src="docs/screenshots/workspace-light.png" alt="Workspace in light theme" /><br /><sub><b>Five themes.</b> Light, Dark, Midnight, Nord and Solarized, plus follow-system.</sub></td>
  </tr>
</table>

## Getting started

**Requirements:** Node.js 20.19+ (or 22.12+) and npm. Chrome 114+ for the extension.

```bash
git clone https://github.com/balitax/inspectman.git
cd inspectman
npm install
```

| Command | What it does |
|---|---|
| `npm run dev` | Web app at <http://localhost:5173> (browser CORS rules apply) |
| `npm run build` | Typecheck and production build into `dist/` (this folder is also the Chrome extension) |
| `npm run dev:ext` | Rebuild `dist/` on every change while developing the extension |
| `npm run zip` | Build and create `inspectman-extension.zip` |
| `npm run typecheck` | TypeScript check only |

### Install the extension

1. Run `npm run build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.
4. After changing code or the manifest, rebuild and press the reload icon on the extension card.

### Web app vs extension

| | Web app | Chrome extension |
|---|---|---|
| Send requests | Subject to CORS; browser-forbidden headers are dropped | No CORS limit; `Cookie`, `Origin`, `Referer` and `User-Agent` can be set |
| Capture a page's traffic | No (history is what you send, plus HAR import) | Yes, in the DevTools panel |
| WebSocket handshake headers and auth | No (browser limitation; use a URL token or subprotocol) | Yes |
| Cookie manager | No | Yes |
| Update notifications | No | Yes (also in the desktop app) |
| Scripts | Yes | Yes |
| Git sync | Self-hosted servers must allow CORS | No CORS limit |

The extension uses broad host permissions on purpose: an API client has to reach arbitrary hosts. See [Privacy & security](#privacy--security).

## Two ways to use the extension

The two entry points have **different interfaces on purpose**.

| | **Toolbar icon: full app** | **DevTools (F12) → Inspectman panel** |
|---|---|---|
| Purpose | Build and send requests (API-client mode) | Capture and inspect a page's traffic (Network-panel mode) |
| Main view | Workspace with tabs, collections, environments | Live request log with record, clear, reload and preserve-log |
| Next step | Save, run, script, mock | **Open in app** sends a captured request to the Workspace to edit and re-send |

Statistics, Mocks, Assistant and Settings are available in both. The panel follows the selected theme; with **Follow system appearance** on it tracks DevTools' own light or dark mode.

## Team collaboration with Git

Share a collection with your team through a Git repository you already have, with no Inspectman server involved. Open the collection menu and choose **Sync with Git...**; pick a provider, enter the repository, branch, an optional folder and an access token, then press **Sync**.

**Start from a repository.** The sidebar menu has **Import from Git…**: paste an HTTPS or SSH URL (`https://github.com/acme/api-collections.git` or `git@gitlab.com:group/api-collections.git`), preview the collections it contains and import one or more. Public repositories are read anonymously through the provider's API (GitHub, GitLab, Gitea/Forgejo, Bitbucket); other hosts and real SSH transport use the desktop app's system `git` clone. Imported collections stay linked to the same remote folder, so **Sync with Git** keeps working right away — requests you add later appear as changes to push. Environment files are only synced after you turn on *Include environments* in the Sync dialog, so importing never pushes this machine's environments.

<p align="center">
  <img src="docs/screenshots/git-sync.png" alt="Sync dialog: one change to push, one to pull and one conflict" width="560" />
</p>

**How a collection is stored.** Each request is its own file, so reviews and diffs show real changes and people editing different requests never conflict:

```
<repo>/
  my-api/
    inspectman.collection.json        # name, description, auth, variables, collection scripts
    users/admin/get-user.request.json # one request per file
  environments/prod.env.json          # variable names only
```

Output is deterministic (sorted keys, no random ids). **Secrets are never written**: tokens, passwords, API key values, OAuth secrets and tokens, and environment values stay on your machine.

**One button: Sync.** Inspectman remembers what each file looked like at your last sync and compares it with both your copy and the repository:

| Who changed the file | What Sync does |
|---|---|
| Only you | Pushes it |
| Only a teammate | Pulls it into your collection |
| Both of you, different requests | Does both |
| Both of you, the *same* request | Asks you to *Keep mine* or *Take theirs* for that request |
| New or deleted | Added or deleted on the other side |

Everything you push goes up as **one commit** (you write the message), never a force push. Pulling keeps your local secrets, environment values and unsaved tabs.

**Status in the sidebar.** Next to every synced collection: a green ✓ when it is in sync, an amber ↑ when you have changes that are not pushed, a blue ↓ when the remote branch has newer commits. Click it to open Sync. The remote is checked in the background (one request per repository, only while the tab is visible, every 5 minutes and when you return to the window); you can turn that off in the Sync dialog.

<p align="center">
  <img src="docs/screenshots/sync-badges.png" alt="Sidebar showing the unpushed-changes and remote-ahead badges on a collection" width="300" />
</p>

### Supported providers

| Provider | Repository | Token | Self-hosted |
|---|---|---|---|
| GitHub | `owner/name` | Fine-grained PAT, *Contents: Read and write* | GitHub Enterprise Server (`/api/v3`) |
| GitLab | `group/subgroup/project` | Token with `api` scope, Developer role or higher | gitlab.com or self-managed |
| Gitea / Forgejo / Codeberg | `owner/name` | Token with `repository` write scope (Gitea 1.20+ for atomic commits) | Yes |
| Bitbucket Cloud | `workspace/repo` | Repository access token, or username + app password | Cloud only |

### Good to know

- **Why one file per request, not one big file?** Two people editing different requests would otherwise always conflict, and Git diffs stay readable.
- **Protected branches:** if the branch rejects the push, the server's reason is shown. Sync to another branch and open a pull/merge request from there.
- **Race window:** GitHub enforces fast-forward on the server. The other providers are checked right before the commit, which leaves a very small window in which a simultaneous push could land in between. Nothing is ever force-pushed.
- **Tokens** (one per provider) stay in this browser; switch off *Remember token* to keep them in memory only. Requests go straight to the Git host, never through an Inspectman server.
- **Self-hosted servers** must allow CORS for the web app and use a certificate your browser trusts. The Chrome extension is not subject to CORS. Bitbucket's API may block browser origins, so use the extension for it.
- **Verification status:** all four adapters are tested against in-memory servers that follow each provider's documentation (plus a local HTTP server for GitLab in a real browser). They have not yet been run against live servers; please report any differences you find.

## API documentation

Turn a collection into documentation from its menu. Everything is generated from what the collection already contains; secret values are never printed or exported.

| Output | Menu item | Good for |
|---|---|---|
| Markdown | *Export docs (Markdown)* | READMEs, wikis, pull requests |
| HTML page | *Export docs (HTML page)* | A self-contained page with a table of contents; works offline |
| **Swagger page** | *Swagger / OpenAPI docs...* | A Swagger UI page you can share or host |
| **OpenAPI 3 (JSON or YAML)** | *Swagger / OpenAPI docs...* | Importing into other tools, generating SDKs, contract tests, docs portals |

**Write descriptions where you work.** Each request has a **Docs** tab, folders have *Add description...* in their menu, and the collection has a description field. They are Markdown, and they appear in all generated docs, in Postman exports and in Git sync.

<p align="center">
  <img src="docs/screenshots/docs-tab.png" alt="Request with a Docs tab containing a description" width="760" />
</p>

### Swagger / OpenAPI

<p align="center">
  <img src="docs/screenshots/openapi-dialog.png" alt="Swagger / OpenAPI docs dialog with format choices" width="460" />
</p>

- **Servers and paths** come from request URLs (`{{baseUrl}}` is resolved with the active environment, otherwise it becomes a server variable; `{{id}}` and `:id` in paths become path parameters).
- **Parameters** come from query params and custom headers; **request bodies** from the body (JSON schemas are inferred, plus form-urlencoded and multipart with file fields).
- **Responses** come from saved example responses (schema inferred), otherwise from `status equals N` assertions.
- **Security** comes from collection and request auth (Bearer, Basic, Digest, API key, AWS SigV4, OAuth 2.0 flows). Folders become tags, and descriptions are carried over.
- WebSocket requests are skipped, SSE becomes a `text/event-stream` GET, and duplicates or variable-laden JSON bodies are reported as notes in the dialog before you download.
- The Swagger page embeds the spec and renders it with Swagger UI loaded from jsDelivr, so it needs internet access when opened.

<p align="center">
  <img src="docs/screenshots/swagger.png" alt="Generated Swagger UI page" width="760" />
</p>

## Desktop app (macOS and Windows, preview)

The same app also runs as a small native app built with [Tauri](https://tauri.app): about **12 MB** for macOS (universal: Apple silicon and Intel) and **4 MB** for Windows, instead of the 100 MB or more of an Electron app. It uses the system webview (WKWebView on macOS, WebView2 on Windows).

What the desktop app adds over the web app, because requests are sent by a native client instead of the browser:

- **No CORS.** Call any API, and send headers a browser forbids (`Cookie`, `Origin`, `Referer`, `User-Agent`).
- **WebSocket handshake headers and subprotocols**, and the reason a connection failed ("Connection refused", "401 Unauthorized"…). Messages sent right after the handshake are never lost.
- **A cookie jar of its own**, visible and editable under *Cookies* (turn on *Send cookies with requests* in Settings). Cookies are never replayed behind your back.
- **OAuth 2.0 authorization code** through your default browser, redirecting to `http://127.0.0.1:53682/callback` (register that address with your provider).
- **Native "Save as…" dialogs** for every export, and links that open in your default browser.
- The collections, Git sync, docs generation, scripting sandbox and everything else work as in the web app.

**Status: preview.** The installers are **not signed or notarized yet**, so macOS Gatekeeper and Windows SmartScreen will warn. macOS: right-click the app → *Open*, or run `xattr -dr com.apple.quarantine /Applications/Inspectman.app`. Windows: *More info* → *Run anyway*. Signing is planned; until then the app tells you when a newer release is available (see **Update notifications** above) so you can download it from GitHub. Known gaps: cookies set during redirects are not stored (only the final response's are), the DevTools capture panel is extension-only, and the Windows build has been tested in CI but not yet by hand.

Build it yourself (needs [Rust](https://rustup.rs)):

```bash
npm install
npm run dev:desktop      # runs the app with live reload
npx tauri build          # installers in src-tauri/target/release/bundle/
```

CI builds the installers for every release (`.github/workflows/desktop-build.yml`) and a smoke test runs the in-webview checks on macOS and Windows (`docs/desktop-spike.md`).

## Scripting

Pre-request and post-response scripts use the Postman `pm.*` API and run in an **isolated QuickJS virtual machine inside a Web Worker** (WebAssembly, with an automatic plain-JavaScript fallback when the page's CSP forbids WebAssembly). The VM has no network, DOM, timers or extension APIs and is limited in memory. Scripts are stopped after 3 seconds of CPU time; because they run off the main thread, a runaway script can't freeze the UI and is killed outright. The only way out of the sandbox is `pm.sendRequest`, which is performed (and logged in the Console and History) by Inspectman.

```js
// Post-response script
const json = pm.response.json();

pm.test('Status is 201', () => pm.response.to.have.status(201));
pm.test('Has an id', () => pm.expect(json).to.have.property('id'));

pm.environment.set('token', json.token);   // available as {{token}} in later requests
console.log('saved token for', pm.info.requestName);
```

```js
// Pre-request script
pm.request.headers.upsert({ key: 'X-Request-Time', value: new Date().toISOString() });
pm.request.url.query.add({ key: 'page', value: '2' });
```

**Supported:** `pm.environment`, `pm.collectionVariables`, `pm.globals`, `pm.variables`, `pm.iterationData`; `pm.request` (method, URL, query, headers, body); `pm.response` (`json()`, `text()`, `code`, `responseTime`, `to.have.status` ...); `pm.test`; Chai-style `pm.expect`; `pm.sendRequest` (promise or callback style, max 20 per run); `pm.info`; `pm.setNextRequest` in the Runner; `console.log`; `atob`/`btoa`; `_` (lodash), `CryptoJS`, `moment` (loaded on demand) and `require('chai' | 'lodash' | 'crypto-js' | 'moment' | 'uuid')`; and legacy `tests[]` / `postman.*`.

**Not yet:** form-data bodies in `pm.sendRequest`, `cheerio`, `tv4`, `xml2js`. Folder-level scripts from imported collections are merged into each request.

Scripts in **imported** collections start **disabled**: read them, then enable *Run scripts in this collection* in the collection settings.

## Import & export

| Format | Import | Export |
|---|---|---|
| cURL | Paste into the URL bar, or *Import cURL...* | Copy as cURL |
| Postman Collection v2.0 / v2.1 | Yes, with folders, descriptions, auth (incl. Digest, AWS, OAuth 2.0), variables and scripts | Yes (v2.1; WebSocket/SSE requests are skipped) |
| Postman Environment | Yes | Yes |
| OpenAPI 3 / Swagger 2 (JSON or YAML) | Yes | Yes (OpenAPI 3.0, JSON or YAML) |
| HAR 1.2 | Yes (History) | Yes (History) |
| Collection documentation | | Markdown, HTML, Swagger page |
| Git repository | Import by URL (*Import from Git…*), or sync (pull) | Sync (push) |
| Run results | | JSON |
| Whole workspace backup | JSON (merge or replace) | JSON |

## AI assistant (bring your own key)

Add your own API key under **Settings → AI Assistant**. Requests go directly from your browser to the provider; there is no Inspectman server in between.

| Provider | Notes |
|---|---|
| Anthropic | Claude models |
| OpenAI | |
| Google Gemini | Free tier available |
| OpenRouter | Many `:free` models |
| Groq | Free tier |
| Cerebras | Free tier |
| Mistral | Free plan |
| Custom (OpenAI-compatible) | Ollama, LM Studio, vLLM |

Use it to explain a request, diagnose a failure, generate a mock rule or TypeScript types, review security, or analyse all traffic. **Load models** fetches the live model list for your key, and each provider links to its model docs and rate limits. Selected request data is masked before it is sent (Authorization, cookies, sensitive JSON fields), and **Data sent** shows exactly what leaves your browser.

## Privacy & security

- **Local-first.** Collections, environments, mocks, settings and history are stored in your browser. The only network calls Inspectman makes on its own are the ones you ask for: your requests, your AI provider, and (if you use Git sync) your Git host — plus, in the desktop app and extension, one read-only request to the GitHub Releases API per day to find a newer version (no account, no identifiers; you can turn it off in Settings → About). History keeps the 200 most recent requests with bodies truncated at 100 KB; DevTools captures are never persisted.
- **API keys** are stored in `localStorage` unencrypted unless you turn off *Remember API keys* (then they live in memory only). OAuth tokens are stored with the request or collection they belong to.
- **Git sync** never sends secrets: auth tokens, passwords, API key values, OAuth secrets/tokens and environment values are left out of every commit, and a pull keeps your local copies. Your Git access token is stored in this browser only (one per provider), or in memory if you turn off *Remember token*.
- **Backups** exclude credentials (tokens, passwords, secret variables) unless you opt in, and never contain AI API keys. Generated documentation never prints secrets.
- **Sandboxed scripts.** No direct network access from inside the VM (only the logged `pm.sendRequest`); imported scripts are off until you enable them.
- **Masking.** Authorization and Cookie headers and sensitive JSON fields can be masked in the UI; AI context is always masked.
- **Extension permissions**, and why:
  - `host_permissions: <all_urls>`: send requests to any host without CORS.
  - `declarativeNetRequest`: set headers browsers normally forbid (`Cookie`, `Origin`, `Referer`, `User-Agent`), and send custom headers and `Authorization` on WebSocket handshakes.
  - `cookies`: the cookie manager and the optional *Send browser cookies* setting.
  - `identity`: the OAuth 2.0 authorization-code sign-in window (`chrome.identity.launchWebAuthFlow`).
  - CSP `wasm-unsafe-eval`: lets the script sandbox use WebAssembly. Without it, scripts fall back to a slower JavaScript engine.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/⌘ K` | Command palette |
| `Ctrl/⌘ Enter` | Send request |
| `Ctrl/⌘ S` | Save request |
| `/` | Focus the History search |
| `↑` `↓` | Move through the request list |
| `Esc` | Close the detail panel or a dialog |

## Architecture

```
src/
  adapters/     request-source.ts, chrome-source.ts   the seam between the UI and wherever requests come from
  components/   layout, navigation, request-list, request-detail, json-viewer, charts, dialogs, ui
  features/     workspace (incl. Git sync, API docs and description dialogs), requests (history), statistics, mocks, assistant, settings
  stores/       Zustand stores: workspace, request (history), realtime, mock, settings, ai, console, git, sync-status, ui, toast
  hooks/        theme, variables, sync status and background remote watch
  lib/
    client/     build, send, runner, assertions, codegen, docs, curl/postman/openapi import, postman and openapi export
    git/        file format, three-way sync, import from a Git URL, status, and one adapter per Git host (providers/)
    auth/       digest, AWS SigV4, OAuth 2.0 (PKCE), MD5
    realtime/   Server-Sent Events parser
    script/     QuickJS engine and the guest runtime that implements pm.*
    ai/         providers and context building
  extension/    background service worker, DevTools page
  lib/transport/  one HTTP, WebSocket, file-save and link API for web, extension and desktop
  lib/update-check.ts  the once-a-day GitHub release check behind the update notification
  types/  data/
tests/          Vitest suites (mirrors src/)
e2e/            Puppeteer browser tests against the production build
scripts/        check-dist.mjs: sanity checks for the built extension
src-tauri/      the desktop shell (Rust): native save dialog, OAuth loopback listener, plugin setup
spike/          in-webview checks for the desktop app (run on macOS and Windows in CI)
.github/        CI, release workflow, issue and PR templates
```

Design notes:

- The UI consumes one normalized `HttpRequest` model. Data sources (mock data, Chrome DevTools HAR, replayed sends) implement the `RequestSource` interface, so no UI component imports Chrome APIs.
- `runDraft` in `stores/workspace-store.ts` is the single execution path for Send and the Runner: pre-request script, variable and auth resolution, request (or mock), History and Console logging, assertions, saved variables, test script.
- Git sync is split in three layers: `lib/git/format.ts` (deterministic collection ⇄ files, secret redaction), `lib/git/sync.ts` (three-way plan and merge, independent of any provider) and `lib/git/providers/*` (a small interface with GitHub, GitLab, Gitea and Bitbucket adapters). Adding a host means adding one adapter.
- The app tab and the DevTools panel are separate JS contexts. Settings, mocks and AI config re-sync through `storage` events; `lib/bridge.ts` hands requests from the panel to the app.
- `vite.config.ts` builds the app, the DevTools page and the service worker in one pass. Chrome refuses extensions containing files whose names start with `_`, so chunk names are sanitized there.
- Internal storage keys (`inspectly:*`, the `inspectly` IndexedDB) keep the original product name on purpose so data saved before the rename is still found.

Stack: React 19, TypeScript (strict), Vite, Tailwind CSS, Zustand, Recharts, Lucide, `react-markdown`, QuickJS (WebAssembly and asm.js builds), `js-yaml`. Fonts (Inter, JetBrains Mono) are bundled, so everything works offline.

## Development

```bash
npm run typecheck     # TypeScript (the tests are type-checked too)
npm test              # Vitest: ~380 unit tests (see below)
npm run test:watch
npx vite build && npm run check:dist
npx vite build && npm run test:e2e   # real-browser tests (needs Chrome/Chromium; set CHROME_PATH if not auto-detected)
```

**Tests** (`tests/`) run in Node with no browser and cover the logic that matters most: variable resolution, request building, cURL / Postman / OpenAPI import and export, code generation, assertions, JSONPath, OAuth 2.0 / Digest / AWS SigV4 (against the RFC and AWS reference vectors), the `pm.*` script engine (including `pm.sendRequest`, bundled libraries, timeouts and isolation), the request pipeline and Collection Runner, backup and restore, persistence, and WebSocket / SSE against real local servers, the Git layer (file format round-trips, three-way sync between two simulated users, status badges and the GitHub, GitLab, Gitea and Bitbucket adapters against in-memory servers), and the release update check (version comparison, daily throttle, announce-once).

**End-to-end tests** (`e2e/`) drive the production build in a real Chrome/Chromium with Puppeteer: sending a request, undefined-variable messaging, persistence across reload, the script sandbox stopping an infinite loop, docs/OpenAPI export with downloads, and the full Git sync flow (upload, local-change and remote-change badges, pull) against an in-memory GitLab. They run in CI as a separate job. They do not load the extension itself (service worker and DevTools panel are not covered).

**Landing page** (`site/`): a static page (plain HTML, CSS and a few lines of JS, with fonts and WebP screenshots bundled) that needs no build step. Open `site/index.html` through any static server to preview it. `.github/workflows/pages.yml` publishes it to GitHub Pages on every push to `main` that touches `site/` (Pages must use the *GitHub Actions* source), and can also be run by hand. The e2e suite checks that it renders without errors, that every image loads and that every in-page link has a target.

**`npm run check:dist`** verifies the built extension: no files starting with `_` (Chrome refuses to load them), the CSP needed for the script sandbox, an unchanged permission set, only local resources in the HTML entry points, and that the script worker and library chunks were emitted.

**CI** (`.github/workflows/ci.yml`) runs typecheck, tests, build and `check:dist` on Node 20.19 and 22, the browser end-to-end tests, and uploads the packaged extension as an artifact. **Releases:** push a tag such as `v0.3.1` and `.github/workflows/release.yml` builds the extension and the macOS and Windows installers and attaches them to a GitHub release.

## Roadmap

Done recently: Import a collection from a Git URL (HTTPS/SSH) · five themes with follow-system appearance · update notifications in the desktop app and extension · Git sync for teams (GitHub, GitLab, Gitea/Forgejo, Bitbucket) with sidebar status · Swagger/OpenAPI generator · descriptions for requests, folders and collections · browser end-to-end tests in CI · `pm.sendRequest`, lodash/CryptoJS/moment and a Worker-based script engine · OAuth 2.0, Digest and AWS Signature v4 · WebSocket and Server-Sent Events · workspace backup/restore.

Planned, roughly in this order:

- [ ] GraphQL requests (query and variables editors, schema introspection)
- [ ] Compare two responses (diff)
- [ ] Import HAR and Insomnia exports as collections
- [ ] Richer mocks (match on body/header, delays, response sequences)
- [ ] Try Git sync against more live servers; OAuth sign-in for Git hosts instead of access tokens
- [ ] Chrome Web Store listing
- [ ] gRPC-Web (native gRPC is not possible from a browser)
- [ ] Hawk and NTLM auth

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the checks to run, and the pitfalls to avoid. Report security problems privately as described in [SECURITY.md](SECURITY.md).

## Acknowledgements

- Product identity and logo come from the [Inspectly](https://github.com/balitax/Inspectly) iOS app.
- Scripts run on [QuickJS](https://bellard.org/quickjs/) via [`quickjs-emscripten`](https://github.com/justjake/quickjs-emscripten).

Inspectman is an independent project and is **not affiliated with, endorsed by, or sponsored by Postman, Inc.** "Postman" is a trademark of its respective owner; it is used here only to describe file-format compatibility.

## License

[MIT](LICENSE) © Inspectman contributors.
