# Inspectman Web

> Your API traffic. Under control.

A developer-first API client and HTTP inspector (Postman-style), running entirely in the browser. No backend, no accounts; data stays in `localStorage`.

## Setup

```bash
npm install
npm run dev        # web app on http://localhost:5173 (CORS applies)
npm run build      # typecheck + production build into dist/ (this is also the Chrome extension)
npm run dev:ext    # rebuild dist/ on every change while developing the extension
npm run zip        # build and create inspectman-extension.zip (for the Chrome Web Store)
```

## Install as a Chrome extension

1. `npm run build`
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and choose the `dist/` folder.
3. Two ways to use it, with **different UIs on purpose**:
   - **Toolbar icon → full app** (API-client mode, like Postman): Workspace with request tabs, collections, environments, Postman import, plus History, Statistics, Mocks and Assistant.
   - **DevTools (F12) → "Inspectman" panel** (capture mode, like the Network panel): no Workspace. Toolbar has **Record/Stop**, **Clear**, **Reload page** and **Preserve log**; the log fills live with the inspected tab's Fetch/XHR traffic (a navigation starts a fresh log unless Preserve log is on). Click a request to inspect headers, payload, response and timing, copy as cURL, **Mock this response**, **Ask AI**, or **Open in app** to send it to the full app's Workspace for editing and re-sending. Statistics, Mocks, Assistant and Settings are available as secondary tabs, and the panel follows DevTools' own theme when Theme is set to System.
4. After changing code, rebuild and press the reload icon on the extension card.

### Why the extension has no CORS limit

The manifest requests `host_permissions: <all_urls>` (and the `cookies` permission for the cookie manager; the extension CSP allows `wasm-unsafe-eval` so the script sandbox can run WebAssembly), so requests sent from the Workspace are not blocked by CORS. With the `declarativeNetRequest` permission it can also set headers browsers normally forbid (`Cookie`, `Origin`, `Referer`, `User-Agent`). The same permission lets the AI Assistant reach any provider or a local Ollama server. If you publish it, justify `<all_urls>` in the store listing (an API client needs it).

## Features

- **Workspace** (Postman-style API client): request tabs, method + URL bar with `{{variable}}` highlighting, Params (synced with the URL), Headers, Body (JSON / text / XML / HTML / form-data with file upload / x-www-form-urlencoded), Auth (inherit, Bearer, Basic, API key), **Send** via real `fetch`, cancel, save to **collections**, **environments** and **collection variables**. Shortcuts: `Ctrl/⌘ Enter` send, `Ctrl/⌘ S` save.
- **Dynamic variables**: `{{$guid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}`, `{{$randomInt}}`, `{{$randomEmail}}`, `{{$randomFullName}}`, … regenerated on every send.
- **Import**: paste a cURL command into the URL bar (or *Import cURL…*), Postman Collection v2.x / Environment, OpenAPI 3 / Swagger 2 (JSON or YAML).
- **Export**: collections as Postman v2.1, environments as Postman environments.
- **Code snippets** (`</>` Code button): cURL, JavaScript fetch / axios, Python requests, Go, PHP, Swift, Kotlin.
- **Collections**: nested folders, drag & drop to move requests, rename, duplicate, collection-level auth + variables ("Inherit auth from collection"), save responses as **examples**.
- **Response viewer**: tree / pretty / raw, text search with next/prev, JSONPath filter (`$.data[*].id`, `$..email`), download, headers, timing.
- **Tests** (no scripting needed): per-request checks on status, time, size, header, body or a JSON value (`equals`, `contains`, regex, `<`/`>` …), shown in the response's *Tests* tab. **Save to variable** pulls a value (e.g. `$.accessToken`) into the environment/collection so the next request can use `{{token}}`.
- **Scripts** (Postman `pm.*`): *Pre-request* and *Post-response* scripts per request and per collection, run in an isolated **QuickJS sandbox** (WebAssembly; if the page's CSP forbids WebAssembly it automatically falls back to a plain-JavaScript build — slower, same behaviour) — no network, DOM, timers or extension APIs, a 3 s time limit and a 32 MB memory limit. Supported: `pm.environment / collectionVariables / globals / variables / iterationData`, `pm.request` (edit method, URL, query, headers, body before sending), `pm.response` (`json()`, `text()`, `code`, `responseTime`, `to.have.status` …), `pm.test`, Chai-style `pm.expect`, `pm.info`, `pm.setNextRequest` (Runner), `console.log` (shown in the Console), `atob/btoa`, `require('chai')`, and legacy `tests[]` / `postman.*`. Not yet: `pm.sendRequest`, lodash, CryptoJS, moment, folder-level scripts (merged into each request on import).
  - Scripts in **imported** collections start **disabled** (they're untrusted code): read them, then turn on *Run scripts in this collection* in the collection's Settings.
  - **Globals** live in *Manage environments → Globals*.
- **Collection Runner** (collection or folder ⋯ → *Run…*): runs requests in order with iterations, delay, stop-on-failure, per-request selection and an optional **CSV/JSON data file** (one iteration per row; columns become variables). Shows pass/fail per request and test, exports results as JSON.
- **Console**: log of every send (resolved request, response, tests, saved variables, warnings, errors) in a resizable drawer under the Workspace.
- **Cookie manager** (extension only): view/add/edit/delete real browser cookies per domain; optional *Send browser cookies with requests* setting.
- **Command palette** (`Ctrl/⌘ K`): jump to pages, saved requests, history, environments, and actions.
- **History**: every request you send is logged and can be inspected, filtered, sorted, exported (JSON / HAR), imported (HAR) and replayed.
- **Statistics**: cards and charts derived from your history.
- **Mocks**: rules that answer matching requests sent from the Workspace locally (no network call).
- **Assistant (BYOK)**: bring your own key for Anthropic, OpenAI, Gemini, OpenRouter, Groq, Cerebras, Mistral (several with free tiers) or any OpenAI-compatible server (Ollama, LM Studio). Explain / diagnose / generate mock / TypeScript types / security review / traffic analysis. Context is always masked and viewable under "Data sent".
- **Settings**: theme, landing page, compact mode, capture + privacy options, AI provider. Persisted in `localStorage`.

### Web vs extension

| | Web app | Chrome extension |
|---|---|---|
| Send requests | Subject to CORS; forbidden headers dropped | No CORS limit; `Cookie`/`Origin`/`Referer`/`User-Agent` can be set |
| Capture page traffic | No (history = what you send, HAR import, demo data) | Yes, in the DevTools panel |

## Architecture

```
src/
  adapters/   request-source.ts   ← the seam for real data (RequestSource interface)
  components/ layout, navigation, request-list, request-detail, json-viewer, charts, dialogs, ui
  features/   requests, statistics, mocks, settings (page-level screens)
  data/       mock-requests.ts, mock-statistics.ts (derivation), mock-rules.ts
  stores/     request / mock / settings / ui / toast (Zustand)
  lib/        formatting, clipboard, curl, mask, har, export, match
  types/      request, mock, settings
```

### Chrome integration points

- `src/adapters/chrome-source.ts` — `RequestSource` backed by `chrome.devtools.network` (initial HAR + `onRequestFinished`), converted via `lib/har.ts#fromHar`. Wired up in `App.tsx` only when `isDevtools` (`lib/env.ts`).
- `src/extension/background.ts` — MV3 service worker; opens/focuses the app tab on icon click.
- `src/extension/devtools.ts` + `devtools.html` — registers the DevTools panel (`index.html?mode=devtools`).
- `lib/client/send.ts` — real `fetch`, plus `declarativeNetRequest` session rules for restricted headers.
- `lib/bridge.ts` — hands a request from the DevTools panel to the app tab (localStorage inbox + service-worker message).
- `components/layout/DevtoolsToolbar.tsx` — capture-mode toolbar; `Toolbar.tsx` is the app one.
- `lib/sync.ts` — the tab and the DevTools panel are separate JS contexts; settings, mocks and AI config re-sync through `localStorage` events. Request history is in memory per context.

No UI component imports Chrome APIs directly.

## Notes

- Privacy masking (`lib/mask.ts`) is applied to what you see, copy, and replay from the detail panel; exports contain raw data.
- The Statistics bundle is ~800 kB (Recharts); code-split if size matters.
- Internal storage keys (`inspectly:*` in localStorage, the `inspectly` IndexedDB) keep the original product name on purpose, so data saved before the rename to Inspectman is still found.
- Build output must not contain files starting with `_` (Chrome refuses to load such extensions); `vite.config.ts` strips leading underscores from chunk names and replaces QuickJS's Node-only `module` import with a stub.
