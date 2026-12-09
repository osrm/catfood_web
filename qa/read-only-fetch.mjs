// Playwright serializes this function into the page. Keep it self-contained.
export function installReadOnlyFetch() {
  window.__blockedWrites = []
  const original = window.fetch.bind(window)
  window.fetch = (input, options) => {
    const method = String(options?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      window.__blockedWrites.push({ method, url: String(input) })
      return Promise.reject(new Error('Read-only review blocked write'))
    }
    return original(input, options)
  }
}
