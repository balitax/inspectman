# Security policy

Inspectman handles API credentials, runs user-supplied scripts, and (as an extension) holds broad host permissions, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on the repository (<https://github.com/balitax/inspectly-app/security/advisories/new>).

Include what you found, steps to reproduce, the affected version or commit, and the impact you expect. You'll get an acknowledgement, and we'll keep you updated until it's fixed.

## What is in scope

- Escaping the script sandbox (the QuickJS VM / Web Worker), or reaching the network, DOM, storage or extension APIs from a script other than through `pm.sendRequest`.
- Leaking credentials: API keys, tokens, passwords or cookies in exports, backups, generated docs, logs, History, or data sent to AI providers.
- Cross-site scripting or markup injection when rendering responses, imported collections, AI replies or generated documentation.
- Abuse of the extension's permissions (`<all_urls>`, `declarativeNetRequest`, `cookies`, `identity`) beyond what the feature needs.
- Bypassing the "imported scripts are disabled by default" safeguard.

## Out of scope

- Issues that require an already-compromised browser profile or malicious extension.
- Findings about third-party services you configure (an AI provider, an API you call).
- Missing hardening that has no demonstrated impact.

## Notes for users

- API keys are stored unencrypted in `localStorage` unless you turn off *Remember API keys*.
- Backups exclude credentials unless you opt in, and never contain AI API keys.
- Imported collections' scripts stay **off** until you review and enable them.
