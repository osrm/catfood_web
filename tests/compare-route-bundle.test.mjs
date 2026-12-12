import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'vite'

test('production bundle excludes preview fixtures and defers comparison, product detail and SWITCH', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false, reportCompressedSize: false } })
  const chunks = result.output.filter(item => item.type === 'chunk')
  const modules = chunks.flatMap(chunk => Object.keys(chunk.modules))
  assert.ok(modules.some(id => id.endsWith('/src/main.tsx')))
  assert.equal(modules.some(id => /\/(demo-data|demo-preview|real-visual-preview|stress-preview)\.ts$/.test(id)), false)
  const entry = chunks.find(item => item.isEntry)
  const compare = chunks.find(item => Object.keys(item.modules).some(id => id.endsWith('/src/CompareView.tsx')))
  const detail = chunks.find(item => Object.keys(item.modules).some(id => id.endsWith('/src/ProductDetail.tsx')))
  const switchFlow = chunks.find(item => Object.keys(item.modules).some(id => id.endsWith('/src/SwitchFlow.tsx')))
  assert.ok(entry && compare && detail && switchFlow)
  assert.notEqual(entry.fileName, compare.fileName)
  const initial = new Set()
  function visit(chunk) {
    if (!chunk || initial.has(chunk.fileName)) return
    initial.add(chunk.fileName)
    chunk.imports.forEach(name => visit(chunks.find(item => item.fileName === name)))
  }
  visit(entry)
  const html = result.output.find(item => item.fileName === 'index.html')
  assert.ok(html)
  for (const route of [compare, detail, switchFlow]) {
    assert.equal(initial.has(route.fileName), false)
    assert.ok(chunks.some(item => initial.has(item.fileName) && item.dynamicImports.includes(route.fileName)))
    assert.ok(!String(html.source).includes(route.fileName), 'the HTML does not preload route-only chunks')
  }
  const comparedModules = new Set()
  function visitCompared(chunk) {
    if (!chunk || comparedModules.has(chunk.fileName)) return
    comparedModules.add(chunk.fileName)
    chunk.imports.forEach(name => visitCompared(chunks.find(item => item.fileName === name)))
  }
  visitCompared(compare)
  assert.equal(comparedModules.has(detail.fileName), false, 'comparison does not require product-detail code')
})
