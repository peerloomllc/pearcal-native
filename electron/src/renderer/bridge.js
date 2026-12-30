// The same globals the phone app gives its page: requests go out as a JSON string,
// answers and events come back through __pearResponse and __pearEvent, which
// src/ui-desktop/main.jsx sets up. Runs before the UI bundle.

window.__pearPlatform = 'desktop'

window.ReactNativeWebView = {
  postMessage (json) {
    const { id, method, args } = JSON.parse(json)
    window.pearcalDesktop.call(method, args).then(
      (result) => window.__pearResponse({ id, result }),
      (err) => window.__pearResponse({ id, error: err?.message ?? String(err) })
    )
  }
}

window.pearcalDesktop.onEvent((event, data) => {
  if (window.__pearEvent) window.__pearEvent(event, data)
})
