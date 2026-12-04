import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import { JSDOM } from 'jsdom'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'

let dir, api, calls, dom, defaultFetch
const originalNow = Date.now, originalFetch = fetch
const input = { parentSearchRunId: null, mode: 'switch', currentProductId: 'p000', currentVariantId: 'sku0',
  criteriaSnapshot: [], candidateCount: 1, initialPresentedProductIds: ['p001'] }
const candidate = { productId: 'p001', name: '후보', brand: '브랜드' }
const context = { current: { productId: 'p000', name: '급여 중', brand: '브랜드' }, variantId: 'sku0',
  variantLabel: '기본', criteria: [], labels: [], selectionKey: 'criteria' }
const row = { id: crypto.randomUUID(), candidate, note: 'PRIVATE_NOTE', context, createdAt: new Date().toISOString(), active: true, revision: 1, searchRunId: null }
const decisions = () => calls.filter(x => x?.kind === 'decision').map(x => x.event)
async function bundle(preview, base = 'http://127.0.0.1:4567') {
  const result = await build({ configFile: false, logLevel: 'silent', define: { 'import.meta.env.DEV': 'false',
    'import.meta.env.VITE_DECISION_INTAKE_ENABLED': '"true"', 'import.meta.env.VITE_FEEDING_REPORT_PREVIEW': JSON.stringify(String(preview)),
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(base), 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-key"',
  }, build: { ssr: 'tests/entry.ts', write: false } })
  const f = resolve(dir, 'feeding-' + crypto.randomUUID() + '.mjs')
  await writeFile(f, result.output.find(x => x.type === 'chunk' && x.isEntry).code)
  return import(f)
}
before(async () => {
  await mkdir(resolve('node_modules/.cache'), { recursive: true })
  dir = await mkdtemp(resolve('node_modules/.cache/feeding-'))
  dom = new JSDOM('<div id="root"></div>', { url: 'http://127.0.0.1:4230', pretendToBeVisual: true })
  globalThis.window = dom.window; globalThis.document = dom.window.document
  globalThis.sessionStorage = dom.window.sessionStorage; globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window)
  api = await bundle(true)
})
beforeEach(async () => {
  Date.now = originalNow
  calls = []
  defaultFetch = async (url, init) => {
    assert.equal(new URL(url).origin, 'http://127.0.0.1:4567')
    const body = init.body ? JSON.parse(init.body) : null
    calls.push(body)
    if (url.endsWith('/policy')) return Response.json({ enabled: true, notice_version: api.COLLECTION_NOTICE_VERSION,
      raw_retention_seconds: 172800, operator_name: 'Fixture', contact_url: 'https://catfood.test/contact' })
    if (url.endsWith('/permissions')) return Response.json({ permission_id: crypto.randomUUID(), session_id: crypto.randomUUID(),
      purposes: body.purposes, notice_version: api.COLLECTION_NOTICE_VERSION,
      accept_until: new Date(Date.now() + 86400000).toISOString(), raw_until: new Date(Date.now() + 172800000).toISOString() })
    if (url.endsWith('/delete')) return Response.json({ status: 'deleted', search_runs_deleted: 1 })
    if (body.kind === 'search_run') return Response.json({ search_run_id: body.event.client_run_id, status: 'created' })
    assert.equal(body.kind, 'decision')
    return Response.json({ status: 'recorded', record_id: body.event.record_id, revision: body.event.revision })
  }
  globalThis.fetch = defaultFetch
  await api.stopAndDeleteCollection()
  sessionStorage.clear()
  await api.loadCollectionPolicy()
  calls = []
})
after(async () => { Date.now = originalNow; globalThis.fetch = originalFetch; dom.window.close(); await rm(dir, { recursive: true }) })
async function eligible() {
  await api.setCollectionPurposes(['service_improvement'])
  const searchRunId = await api.createDecisionSearchRun(input)
  assert.ok(searchRunId)
  const saved = { ...row, searchRunId, intakeRevision: 1 }
  assert.equal(await api.recordExplicitDecision({ recordId: row.id, revision: 1, previousRevision: 0, searchRunId, kind: 'candidate_retained', productId: 'p001' }), true)
  return saved
}
test('no consent or pre-consent shortlist record stays local even after opt-in', async () => {
  assert.equal(await api.shareFeedingChange(row), false)
  const current = await eligible()
  assert.equal(api.canShareFeedingChange(current), true)
  assert.equal(await api.shareFeedingChange(row), false)
  assert.equal(await api.shareFeedingChange({ ...current, context: { ...context, variantId: 'another' } }), false)
  assert.deepEqual(decisions().map(x => x.kind), ['candidate_retained'])
})
test('explicit report and withdrawal keep separate id and stable revision order, independent of local record', async () => {
  const saved = await eligible()
  assert.equal(await api.shareFeedingChange(saved), true)
  assert.equal(await api.shareFeedingChange(saved), false)
  assert.equal(api.feedingReportStatus(), 'shared')
  api.writeJourneyRecords({ memo: 'PRIVATE_NOTE', retained: [], outcome: null, confirmedSwitch: { retainedId: row.id, candidate, context } })
  assert.equal(await api.withdrawFeedingReport(), true)
  const [retain, report, withdrawal] = decisions()
  assert.notEqual(retain.record_id, report.record_id)
  assert.equal(withdrawal.record_id, report.record_id)
  assert.notEqual(withdrawal.operation_id, report.operation_id)
  assert.deepEqual([report.kind, report.revision, report.expected_previous_revision], ['feeding_switch_reported', 1, 0])
  assert.deepEqual([withdrawal.kind, withdrawal.revision, withdrawal.expected_previous_revision], ['feeding_switch_report_withdrawn', 2, 1])
  assert.deepEqual(Object.keys(report).sort(), ['operation_id','record_id','revision','expected_previous_revision','search_run_id','product_id','kind'].sort())
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE_NOTE/)
  assert.equal(api.readJourneyRecords().confirmedSwitch.candidate.productId, 'p001')
})
test('lost report or withdrawal acknowledgement retries exact operations only, never on its own', async () => {
  const saved = await eligible()
  globalThis.fetch = async (...args) => {
    const result = await defaultFetch(...args)
    if (JSON.parse(args[1].body ?? '{}').event?.kind.startsWith('feeding_switch')) throw new Error('Synthetic ack loss')
    return result
  }
  assert.equal(await api.shareFeedingChange(saved), false)
  assert.equal(api.feedingReportStatus(), 'retry-report')
  assert.equal(await api.withdrawFeedingReport(), false, 'do not resend a report just to withdraw')
  const last = decisions().at(-1)
  const count = decisions().length
  assert.equal(api.feedingReportStatus(), 'retry-report')
  assert.equal(decisions().length, count)
  globalThis.fetch = defaultFetch
  assert.equal(await api.retryFeedingReport(), true)
  assert.deepEqual(decisions().at(-1), last)
  globalThis.fetch = async (...args) => { await defaultFetch(...args); throw Error('Lost withdrawal') }
  assert.equal(await api.withdrawFeedingReport(), false)
  assert.equal(api.feedingReportStatus(), 'retry-withdrawal')
  const withdrawal = decisions().at(-1)
  globalThis.fetch = defaultFetch
  assert.equal(await api.retryFeedingReport(), true)
  assert.deepEqual(decisions().at(-1), withdrawal)
})
test('return after receipt expiry: no new report or retry; deletion is still available and local survives', async () => {
  const saved = await eligible()
  assert.equal(await api.shareFeedingChange(saved), true)
  const count = decisions().length
  const time = Date.now()
  Date.now = () => time + 86400001
  api.expireCollectionPermission()
  assert.equal(api.feedingReportStatus(), 'manage-sharing')
  assert.equal(await api.withdrawFeedingReport(), false)
  assert.equal(await api.retryFeedingReport(), false)
  assert.equal(await api.shareFeedingChange(saved), false)
  assert.equal(decisions().length, count)
  assert.equal(await api.stopAndDeleteCollection(), true)
  assert.equal(api.feedingReportStatus(), 'none')
})
test('expired original run stays local even with a temporarily active permission and separate preview is loopback-only', async () => {
  const saved = await eligible()
  const key = 'catfood.decision-runs.v3'
  const runs = JSON.parse(sessionStorage.getItem(key))
  sessionStorage.setItem(key, JSON.stringify(runs.map(x => ({ ...x, createdAt: Date.now() - 86400000 }))))
  assert.ok(api.activeCollectionPermission())
  assert.equal(await api.shareFeedingChange(saved), false)
  assert.equal((await bundle(false)).feedingReportPreviewConfigured(), false)
  assert.equal((await bundle(true, 'https://api.test')).feedingReportPreviewConfigured(), false)
})
test('UI shows separate explicit action, local confirmation sends nothing, and reload/expiry stays local', async () => {
  const saved = await eligible()
  const mount = createRoot(document.getElementById('root'))
  const view = (retained, onConfirmSwitch = () => {}) => createElement(api.JourneyRecordsPanel,
    { records: { memo: '', retained: [retained], outcome: null }, selectionKey: 'criteria', storageAvailable: true,
      ingredientSources: new Map(), onNote() {}, onRemove() {}, onOutcome() {}, onConfirmSwitch })
  const click = async (name) => {
    const btn = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === name)
    assert.ok(btn, name)
    await act(async () => btn.click())
  }
  try {
    let localCount = 0
    await act(async () => mount.render(view(saved, () => localCount++)))
    await click('이 사료로 바꿨다고 기록')
    assert.match(document.querySelector('dialog[open]').textContent, /기록하고 교체 보고 보내기/)
    await click('이 탭에만 기록하기')
    assert.equal(localCount, 1)
    assert.deepEqual(decisions().map(x => x.kind), ['candidate_retained'])
    const restored = await bundle(true)
    await restored.loadCollectionPolicy()
    assert.equal(restored.feedingReportStatus(), 'none')
    assert.equal(restored.canShareFeedingChange(saved), true)
    assert.equal(decisions().length, 1)
    await click('이 사료로 바꿨다고 기록')
    await click('기록하고 교체 보고 보내기')
    assert.equal(localCount, 2)
    assert.equal(decisions().at(-1).kind, 'feeding_switch_reported')
    await click('보낸 교체 보고 철회')
    assert.equal(decisions().at(-1).kind, 'feeding_switch_report_withdrawn')
    const time = Date.now(); Date.now = () => time + 86400001
    await act(async () => api.expireCollectionPermission())
    await click('이 사료로 바꿨다고 기록')
    assert.doesNotMatch(document.querySelector('dialog[open]').textContent, /기록하고 교체 보고 보내기/)
    await click('실제 교체 기록하기')
    assert.equal(localCount, 3)
    assert.equal(decisions().length, 3)
  } finally { await act(async () => mount.unmount()) }
})
