import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
import { act } from 'react'
import { actWithNativeBack } from './native-history-act.mjs'

// Install the DOM before the suite dynamically imports react-dom/client.
export function installReactTestDom({ url = 'https://catfood.test/', sessionStorage = false } = {}) {
  const dom = new JSDOM('<div id="root"></div>', { url })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  if (sessionStorage) globalThis.sessionStorage = dom.window.sessionStorage
  return dom
}

// Suites listen to the signals they already used; mutations are the common case.
async function waitForUi(predicate, message, { timeoutMs, events, characterData = false, includeBody = false }) {
  if (predicate()) return
  await new Promise((resolve, reject) => {
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      observer.disconnect()
      for (const [target, event] of events) target.removeEventListener(event, check)
      window.clearTimeout(timeout)
      if (error) reject(error)
      else resolve()
    }
    const check = () => {
      try {
        if (predicate()) finish()
      } catch (error) {
        finish(error)
      }
    }
    const observer = new window.MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData })
    for (const [target, event] of events) target.addEventListener(event, check)
    const timeout = window.setTimeout(() => {
      const body = includeBody ? `\n${document.body.textContent.slice(0, 1200)}` : ''
      finish(new Error(`UI condition not reached: ${message}${body}`))
    }, timeoutMs)
    check()
  })
}

export function waitForNavigationUi(predicate, message) {
  return waitForUi(predicate, message, {
    timeoutMs: 1500,
    events: [[document, 'focusin'], [window, 'popstate']],
  })
}

export function waitForAnalyticsUi(predicate, message) {
  return waitForUi(predicate, message, {
    timeoutMs: 1500,
    events: [[window, 'popstate'], [window, 'analyticsrequest']],
  })
}

export function waitForSwitchUi(predicate, message, timeoutMs = 2500) {
  return waitForUi(predicate, message, {
    timeoutMs,
    events: [[window, 'popstate']],
    characterData: true,
    includeBody: true,
  })
}

export function waitForDomMutation(predicate, message) {
  return waitForUi(predicate, message, {
    timeoutMs: 1800,
    events: [],
    characterData: true,
  })
}

// Use the native setter so React observes the bubbled input event as a change.
export async function setNativeInputValue(element, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(element, value)
    element.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

export function findButtonByText(text) {
  return [...document.querySelectorAll('button')].find((node) => node.textContent.includes(text))
}

function requireButton(target) {
  const node = typeof target === 'string' ? findButtonByText(target) : target
  assert.ok(node, `missing button: ${target}`)
  return node
}

export async function clickButton(target) {
  const node = requireButton(target)
  assert.equal(node.disabled, false)
  await act(async () => node.click())
}

export async function clickButtonWithNativeBack(target) {
  const node = requireButton(target)
  assert.equal(node.disabled, false, `disabled button: ${node.textContent}`)
  await actWithNativeBack(() => node.click())
}
