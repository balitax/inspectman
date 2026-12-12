# Changelog

All notable changes to this project are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.3.1] - 2026-12-12

### Added
- **Update notifications.** The desktop app and the extension check GitHub Releases once a day and announce a newer version exactly once, with a button that opens the release page. Settings → About gains a manual **Check now** button and a **Notify me about new versions** switch. The web build never checks.

## [0.3.0] - 2026-12-12

### Added
- **Import a collection from Git.** Paste an HTTPS or SSH repository URL (for example `https://github.com/acme/api-collections.git` or `git@gitlab.com:group/api-collections.git`), preview the collections it contains, and import one or more. GitHub, GitLab, Gitea/Forgejo and Bitbucket are read through their API; other hosts and real SSH transport use the desktop app's system `git` clone. Imported collections stay linked to the same remote folder, so **Sync with Git** keeps working.
- **Five theme palettes.** Light, Dark, Midnight, Nord and Solarized, plus a **Follow system appearance** switch. Charts, toolbars and the DevTools panel follow the selected palette.

### Fixed
- Git sync: an imported collection no longer offers to push unrelated local environments on its first sync. Imported links leave environment sync off until it is enabled, and existing links migrate automatically.

## [0.2.1] - 2026-12-01

### Added
- **Desktop app preview (macOS and Windows)**, built with Tauri: ~12 MB (macOS universal) and ~4 MB (Windows). Requests go through a native HTTP client, so there is no CORS and forbidden headers can be sent. Also native WebSocket (handshake headers, subprotocols, reliable close codes), its own visible cookie jar, OAuth authorization code through the default browser, native Save-as dialogs, external links, redirects followed hop by hop (cookies from each hop are kept, the chain shows in Overview) and the real cause of connection errors (DNS, refused, certificate). Installers are unsigned for now.

### Changed
- Landing page: staged page-load sequence, a live traffic log in the hero, scroll reveals and hover details (all disabled for reduced motion). The page now deploys automatically when `site/` changes.

## [0.2.0] - 2026-12-01

Team collaboration and generated API docs.

### Added
- **Sync with Git.** Share a collection through GitHub (incl. Enterprise), GitLab (gitlab.com and self-managed), Gitea/Forgejo or Bitbucket Cloud. Each request is stored as its own file, so edits merge cleanly and show up in normal reviews.
- **One-click Sync.** A per-file three-way comparison (yours, your teammates', and the last sync) pushes your changes as a single commit, pulls theirs, and only asks you to choose *Keep mine* or *Take theirs* when you both changed the same request. Secrets (tokens, passwords, environment values) are never pushed, and a pull keeps yours.
- **Sync status in the sidebar:** in sync, unpushed changes, or new commits on the remote, checked in the background (can be turned off).
- **Swagger / OpenAPI docs.** Export a collection as a Swagger UI page or as an OpenAPI 3 spec (JSON or YAML), generated from requests, saved examples, auth and descriptions.
- **Descriptions (Markdown)** for requests, folders and collections, shown in generated docs and OpenAPI and kept in Postman import/export and Git sync.
- Browser end-to-end tests that run in CI, and a static landing page (`site/`).

### Fixed
- Git hosts: a rejected push (protected branch, permissions) is now reported with the server's reason instead of “branch changed”.
- GitLab: pushing to an existing branch no longer fails with “A branch called 'main' already exists”.

### Known limitations
- The GitLab, Gitea/Forgejo and Bitbucket adapters are tested against in-memory servers that follow each provider's documentation, not against live servers yet. Please report any differences.
- On providers other than GitHub, the fast-forward check happens right before the commit, which leaves a very small race window; nothing is ever force-pushed.
- Self-hosted Git servers must allow CORS for the web app; the Chrome extension is not subject to CORS. Bitbucket's API may block browser origins, so use the extension for it.

## [0.1.0] - 2026-11-30

First public release.

### Added
- Postman-style workspace: collections with folders, environments, tabs, history, cookies, request/response viewers.
- Request builder with auth (Bearer, Basic, API key, Digest, AWS SigV4, OAuth 2.0 incl. auth-code + PKCE), assertions, and variable extraction.
- Sandboxed `pm.*` scripting (QuickJS in a Web Worker) with pre-request and test scripts, `pm.sendRequest`, lodash, CryptoJS and moment.
- Collection runner, console, mock server, WebSocket and Server-Sent Events clients.
- Import/export: Postman collections, OpenAPI, cURL; copy as cURL and code snippets; docs generation; backup/restore.
- Chrome MV3 extension: full-app tab plus DevTools "Inspectman" panel for live traffic capture.
- BYOK AI assistant with 8 providers, command palette, light/dark themes.

### Known limitations
- Requests from the plain web app are subject to browser CORS; use the extension to bypass it.
- Script execution is time-limited; runaway scripts are terminated by a watchdog.
