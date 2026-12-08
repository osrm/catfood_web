import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { buildSsrFixture } from './vite-ssr-test-build.mjs'

const url = 'https://catfood.test/foods/example/'
const dom = new JSDOM('<div id="root"></div><button id="next">다른 항목</button>')
const { document, navigator } = dom.window
Object.assign(globalThis, { window: dom.window, document, IS_REACT_ACT_ENVIRONMENT: true })
const { createRoot } = await import('react-dom/client')
let PublicLinkCopy, temp

before(async () => {
  const result = await buildSsrFixture({
    configFile: false,
    logLevel: 'silent',
    esbuild: { jsx: 'automatic' },
    build: { ssr: 'src/PublicLinkCopy.tsx', write: false, minify: false },
  })
  temp = await mkdtemp(resolve('.public-link-test-'))
  const file = resolve(temp, 'copy.mjs')
  await writeFile(file, result.output.find((item) => item.type === 'chunk' && item.isEntry).code)
  PublicLinkCopy = (await import(pathToFileURL(file).href)).default
})

after(async () => {
  dom.window.close()
  if (temp) await rm(temp, { recursive: true })
})

async function withCopy(run) {
  const queue = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: (value) => new Promise((resolve, reject) => queue.push({ value, resolve, reject })) },
  })
  const root = createRoot(document.getElementById('root'))
  try {
    await act(() => root.render(createElement(PublicLinkCopy, {
      getUrl: () => url, title: '제품 링크 복사', linkLabel: '제품 링크', copiedMessage: '복사했습니다.',
    })))
    const copy = document.querySelector('.public-link-copy button')
    copy.focus()
    await act(() => copy.click())
    await run({ copy, document, queue })
  } finally {
    await act(() => root.unmount())
  }
}

test('late clipboard denial offers manual copy without moving focus back', async () => {
  await withCopy(async ({ document, queue }) => {
    const next = document.getElementById('next')
    next.focus()
    await act(async () => queue[0].reject(new Error('denied')))
    assert.equal(document.activeElement === next, true)
    assert.equal(document.querySelector('input').value, url)
    assert.match(document.querySelector('[role="status"]').textContent, /직접 복사/)
  })
})

test('copy prevents concurrent writes and retries after a denial with the full URL selected', async () => {
  await withCopy(async ({ copy, document, queue }) => {
    assert.equal(copy.getAttribute('aria-disabled'), 'true')
    await act(() => copy.click())
    assert.equal(queue.length, 1)
    assert.equal(queue[0].value, url)
    await act(async () => queue[0].reject(new Error('denied')))
    assert.equal(copy.hasAttribute('aria-disabled'), false)
    const input = document.querySelector('input')
    assert.equal(document.activeElement, input)
    assert.deepEqual([input.selectionStart, input.selectionEnd], [0, url.length])
    await act(() => copy.click())
    assert.equal(queue.length, 2)
    assert.equal(queue[1].value, url)
    await act(async () => queue[1].resolve())
    assert.equal(copy.hasAttribute('aria-disabled'), false)
    assert.equal(document.querySelector('[role="status"]').textContent, '복사했습니다.')
    await act(() => copy.click())
    assert.equal(queue.length, 3, 'a successful copy still allows another copy')
    await act(async () => queue[2].resolve())
  })
})
