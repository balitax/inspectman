# Inspectly Web

> Your API traffic. Under control.

A developer-first API client and HTTP inspector (Postman-style), running entirely in the browser. No backend, no accounts; data stays in `localStorage`.

## Setup

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm run typecheck
```

Stack: React 19, TypeScript (strict), Vite, Tailwind CSS 3, Zustand, Recharts, Lucide. Fonts (Inter, JetBrains Mono) are bundled via Fontsource, so it works offline / in an extension.

## Features

- **Workspace** (Postman-style API client): multiple request tabs, method + URL bar, Params (synced with the URL), Headers, Body (JSON / text / x-www-form-urlencoded), Auth (Bearer, Basic, API key), **Send** via real `fetch`, cancel, copy as cURL, save to **collections**, **environments** with `{{variables}}`. Shortcuts: `Ctrl/⌘ Enter` send, `Ctrl/⌘ S` save.
- **Response viewer**: status, time, size, JSON tree / pretty / raw, headers, timing (uses the Performance API when the server allows it).
- **History**: every request you send is logged and can be inspected, filtered, sorted, exported (JSON / HAR), imported (HAR) and replayed.
- **Statistics**: cards and charts derived from your history.
- **Mocks**: rules that answer matching requests sent from the Workspace locally (no network call).
- **Assistant (BYOK)**: bring your own key for Anthropic, OpenAI, Gemini, OpenRouter, Groq, Cerebras, Mistral (several with free tiers) or any OpenAI-compatible server (Ollama, LM Studio). Explain / diagnose / generate mock / TypeScript types / security review / traffic analysis. Context is always masked and viewable under "Data sent".
- **Settings**: theme, landing page, compact mode, capture + privacy options, AI provider. Persisted in `localStorage`.

### Limits of a web page (vs. Postman desktop)

Requests are sent from the browser, so **CORS applies**: servers must allow your origin, and headers such as `Cookie`, `Host` and `User-Agent` can't be set. The starter collection uses CORS-enabled APIs (JSONPlaceholder, httpbin.org). The planned Chrome extension (host permissions) removes the CORS limit.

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

### Going to a real Chrome extension

The UI only consumes the normalized `HttpRequest` model (`types/request.ts`). To wire up Chrome:

1. Implement `RequestSource` (`adapters/request-source.ts`) using `chrome.devtools.network` (`getHAR`, `onRequestFinished`) and convert entries with `fromHar` in `lib/har.ts`.
2. Pass it to `useRequestStore.getState().load(source)`.
3. Sending lives in `lib/client/send.ts`; in an extension, run it from the service worker with host permissions to lift the CORS limit.

No UI component imports Chrome APIs.

## Notes

- Privacy masking (`lib/mask.ts`) is applied to what you see, copy, and replay from the detail panel; exports contain raw data.
- The Statistics bundle is ~800 kB (Recharts); code-split if size matters.
