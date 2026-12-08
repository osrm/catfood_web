import { JSDOM } from 'jsdom'

// Install the DOM before the suite dynamically imports react-dom/client.
export function installReactTestDom({ url = 'https://catfood.test/', sessionStorage = false } = {}) {
  const dom = new JSDOM('<div id="root"></div>', { url })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  if (sessionStorage) globalThis.sessionStorage = dom.window.sessionStorage
  return dom
}
