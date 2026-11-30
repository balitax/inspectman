// OAuth redirect target for the web app: hand the callback URL (code + state) back to the opener, then close.
if (window.opener) window.opener.postMessage({ type: 'inspectman-oauth', href: location.href }, location.origin)
window.close()
