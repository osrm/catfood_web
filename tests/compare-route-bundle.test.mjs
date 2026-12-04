import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'

test('production entry defers the comparison workspace instead of preloading it on home or search', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false, reportCompressedSize: false } })
  const chunks = result.output.filter(item => item.type === 'chunk')
  const entry = chunks.find(item => item.isEntry)
  const compare = chunks.find(item => Object.keys(item.modules).some(id => id.endsWith('/src/CompareView.tsx')))
  assert.ok(entry && compare)
  assert.notEqual(entry.fileName, compare.fileName)
  const initial = new Set()
  function visit(chunk) {
    if (!chunk || initial.has(chunk.fileName)) return
    initial.add(chunk.fileName)
    chunk.imports.forEach(name => visit(chunks.find(item => item.fileName === name)))
  }
  visit(entry)
  assert.equal(initial.has(compare.fileName), false)
  assert.ok(chunks.some(item => initial.has(item.fileName) && item.dynamicImports.includes(compare.fileName)))
  const html = result.output.find(item => item.fileName === 'index.html')
  assert.ok(html)
  assert.ok(!String(html.source).includes(compare.fileName), 'the HTML does not preload the comparison chunk')
})
