import assert from 'node:assert/strict'

export async function defaultDecisionIntakeResponse(url) {
  if (url.pathname.endsWith('/search-runs')) return Response.json({ search_run_id: 'run-test' })
  if (url.pathname.endsWith('/considerations')) return Response.json({ ok: true })
  return Response.json([])
}

// Fail before dispatch on any non-fixture origin. The caller owns its per-test routing.
export function installDecisionIntakeFetch(respond) {
  globalThis.fetch = window.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    assert.equal(url.origin, 'https://api.test')
    return respond(url, init)
  }
}
