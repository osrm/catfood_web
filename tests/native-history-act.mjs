import { act } from 'react'

export async function actWithNativeBack(action) {
  await act(async () => {
    const history = window.history
    const originalBack = history.back
    const ownBack = Object.getOwnPropertyDescriptor(history, 'back')
    let result
    // Some closing controls use native history.back(). Its popstate is a later
    // browser task, so keep act open only when the real button starts traversal.
    history.back = () => { result = waitForTraversal(() => originalBack.call(history)) }
    try { action() } finally {
      if (ownBack) Object.defineProperty(history, 'back', ownBack)
      else delete history.back
    }
    await result
  })
}

export function waitForTraversal(traverse) {
  return new Promise((resolve, reject) => {
    const finish = error => {
      window.removeEventListener('popstate', onPopState)
      window.clearTimeout(timeout)
      error ? reject(error) : resolve()
    }
    const onPopState = () => finish()
    const timeout = window.setTimeout(() => finish(new Error('Expected a native popstate after history traversal')), 2500)
    window.addEventListener('popstate', onPopState, { once: true })
    try { traverse() } catch (error) { finish(error) }
  })
}
