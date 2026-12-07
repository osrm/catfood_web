import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
const BASE = process.env.CANDIDATE_URL || 'http://127.0.0.1:4173/'
const OUT = process.env.OUT_DIR || 'reason-led-switch-output'
await mkdir(OUT, { recursive: true })
const royal = 'product_5b13354ad9792881', alleva = 'product_2bd53155d56271cf'
const reason = 'QA_PRIVATE_REASON 원료가 구체적으로 적힌 다른 사료도 알아보고 싶어요.'
const positives = 'QA_PRIVATE_POSITIVE 잘 먹고 있어요. 건식은 유지하고 싶어요.'
const note = '어유의 어종을 더 확인해 보려고 비교 후보로 남김.'
const report = { sourceSha: process.env.CANDIDATE_SHA, base: BASE, realPublicData: true, syntheticUserInput: true, views: [], errors: [], failedRequests: [], blockedWrites: [], observations: [] }
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
let page
try {
  for (const width of [390, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, serviceWorkers: 'block' })
    await context.addInitScript(() => {
      window.__blockedWrites = []
      const original = window.fetch.bind(window)
      window.fetch = (input, options) => {
        const method = String(options?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
        if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { window.__blockedWrites.push({ method, url: String(input) }); return Promise.reject(new Error('Read-only review blocked write')) }
        return original(input, options)
      }
    })
    page = await context.newPage()
    page.on('pageerror', e => report.errors.push({ width, error: String(e) }))
    page.on('requestfailed', r => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') report.failedRequests.push({ width, url: r.url(), error: r.failure()?.errorText }) })
    page.on('request', r => assert.doesNotMatch(r.url() + (r.postData() || ''), /QA_PRIVATE_/))
    const button = name => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first()
    async function waitThroughRetry(target, retryName, phase, scope = page) {
      const retry = scope.getByRole('button', { name: retryName, exact: true }).filter({ visible: true }).first()
      await target.or(retry).first().waitFor({ timeout: 45000 })
      if (!await target.isVisible() && await retry.isVisible()) {
        report.recoveries ??= []
        report.recoveries.push({ width, phase })
        await retry.click()
      }
      await target.waitFor({ timeout: 45000 })
    }
    async function capture(key, selector = 'body') {
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 3000))]))
      await page.evaluate(() => scrollTo(0, 0))
      const geometry = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }))
      assert.ok(geometry.documentWidth <= width + 1, `${width}-${key}: document overflow`)
      const cards = await page.locator('.switch-candidate-row:visible').evaluateAll(rows => rows.flatMap(row => {
        const explanation = row.querySelector('.candidate-explanation'), image = row.querySelector('.switch-candidate-image'), identity = row.querySelector('.switch-candidate-identity'), action = row.querySelector('.switch-candidate-open')
        if (!explanation || !image || !identity || !action) return []
        const box = node => { const r = node.getBoundingClientRect(); return {top:r.top,bottom:r.bottom} }
        const compare = row.parentElement.querySelector('.switch-candidate-compare')
        const style = node => { const s = getComputedStyle(node); return {display:s.display,position:s.position,gridArea:s.gridArea,gridTemplateAreas:s.gridTemplateAreas,gridTemplateRows:s.gridTemplateRows,padding:s.padding,margin:s.margin,transform:s.transform,top:s.top,bottom:s.bottom,height:s.height} }
        return [{id:row.dataset.productId,explanation:box(explanation),image:box(image),identity:box(identity),action:box(action),compare:compare ? box(compare) : null,styles:{row:style(row),explanation:style(explanation),action:style(action)}}]
      }))
      report.views.push({ width, key, geometry, cards, text: (await page.locator(selector).innerText()).slice(0, 16000) })
      for (const card of cards) {
        assert.ok(card.explanation.top >= Math.max(card.image.bottom,card.identity.bottom)-1, `${width}-${key}: explanation overlaps image or identity`)
        assert.ok(card.explanation.bottom <= card.action.top+1, `${width}-${key}: explanation overlaps action`)
        if (card.compare) assert.ok(card.explanation.bottom <= card.compare.top+1, `${width}-${key}: explanation overlaps compare action`)
      }
      await page.screenshot({ path: `${OUT}/${width}-${key}.png`, fullPage: true })
      await page.screenshot({ path: `${OUT}/${width}-${key}-viewport.png` })
    }
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: '어떤 사료를 찾으세요?' }).waitFor({ timeout: 45000 })
    assert.match(await page.locator('.home-switch-start').getAttribute('aria-describedby'), /home-switch-purpose/)
    assert.match(await page.locator('#home-switch-purpose').textContent(), /유지할 점과 확인하고 싶은 차이/)
    assert.match(await page.locator('.home-switch-start').evaluate(node => document.getElementById(node.getAttribute('aria-describedby'))?.textContent || ''), /유지할 점과 확인하고 싶은 차이/)
    const homeGeometry = await page.evaluate(async () => {
      const img = document.querySelector('.home-scene img')
      await img.decode()
      await document.fonts.ready
      const box = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom} }
      const form = document.querySelector('.home-entry-search'), submit = form.querySelector('button'), style = getComputedStyle(form)
      return {main:box('.home-main'),header:box('.home-header'),figure:box('.home-scene'),image:box('.home-scene img'),heading:box('.home-start-copy h1'),form:box('.home-entry-search'),switch:box('.home-switch-start'),all:box('.home-explore-route'),guide:box('.home-flow-disclosure:nth-of-type(1) > summary'),recall:box('.home-flow-disclosure:nth-of-type(2) > summary'),naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight,ratio:img.naturalWidth/img.naturalHeight,formStyle:{background:style.backgroundColor,borders:[style.borderTopWidth,style.borderRightWidth,style.borderBottomWidth,style.borderLeftWidth],submitBackground:getComputedStyle(submit).backgroundColor},nav:[...document.querySelectorAll('.home-header button')].map(b=>b.textContent)}
    })
    report.observations.push({width,homeGeometry})
    console.log('HOME geometry', JSON.stringify({width,homeGeometry}))
    assert.deepEqual(homeGeometry.nav,['조건으로 찾기','정보 안내'])
    assert.ok(homeGeometry.naturalWidth>0 && homeGeometry.naturalHeight>0,'original drawing loaded')
    assert.ok(Math.abs(homeGeometry.image.width/homeGeometry.image.height-homeGeometry.ratio)<0.02,'original drawing aspect ratio')
    assert.ok(homeGeometry.image.x>=homeGeometry.figure.x-1 && homeGeometry.image.right<=homeGeometry.figure.right+1,'drawing fits its figure')
    assert.ok(homeGeometry.form.y>=homeGeometry.switch.bottom,'primary comparison action precedes search')
    assert.deepEqual(homeGeometry.formStyle.borders,['0px','0px','1px','0px'])
    assert.equal(homeGeometry.formStyle.background,'rgba(0, 0, 0, 0)')
    assert.equal(homeGeometry.formStyle.submitBackground,'rgba(0, 0, 0, 0)')
    if(width<=760){
      assert.ok(homeGeometry.all.y>=homeGeometry.switch.bottom && homeGeometry.guide.y>=homeGeometry.all.bottom && homeGeometry.recall.y>=homeGeometry.guide.bottom,'mobile catalog then two guides')
    } else {
      assert.ok(homeGeometry.guide.y>=homeGeometry.switch.bottom && Math.abs(homeGeometry.guide.y-homeGeometry.recall.y)<1 && Math.abs(homeGeometry.all.y-homeGeometry.guide.y)<1,'desktop secondary links share a row')
      assert.ok(homeGeometry.guide.right<=homeGeometry.recall.x+1 && homeGeometry.recall.right<=homeGeometry.all.x+1 && Math.abs(homeGeometry.all.right-homeGeometry.main.right)<1,'desktop guides left and catalog right')
    }
    if(width===390){
      assert.ok(Math.abs(homeGeometry.main.x-21)<1 && Math.abs(homeGeometry.main.width-348)<1)
      assert.ok(Math.abs(homeGeometry.image.height-142)<1)
      assert.ok(homeGeometry.heading.y>=homeGeometry.image.bottom)
      assert.ok(Math.abs(homeGeometry.form.y-homeGeometry.switch.bottom-8)<2)
    }
    if(width===1440){
      assert.ok(Math.abs(homeGeometry.main.width-1120)<1 && Math.abs(homeGeometry.main.x-160)<1)
      assert.ok(Math.abs(homeGeometry.image.height-320)<1)
      assert.ok(homeGeometry.image.x>=homeGeometry.form.right)
      assert.ok(Math.abs(homeGeometry.form.y-homeGeometry.switch.bottom-15)<2)
    }
    await page.locator('.home-entry-search input').focus()
    assert.notEqual(await page.locator('.home-entry-search').evaluate(node => getComputedStyle(node).outlineStyle), 'none', 'focused search remains visible')
    await page.locator('.home-entry-search input').fill('AATU')
    assert.equal(await page.locator('.home-entry-search-submit').evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)', 'enabled search is a text button')
    await page.locator('.home-entry-search input').fill('')
    await page.locator('.home-entry-search input').blur()
    await capture('home')
    await (await button('먹이던 사료와 비교하기 →')).click()
    await page.locator('.switch-find-search input').fill('AATU')
    const currentFood = page.locator('.switch-find-result').filter({ hasText: /연어/ }).first()
    const catalogError = page.locator('.switch-find-results-list .switch-state-message[role="alert"]')
    // Exercise the same visible recovery once; the real current food must still appear.
    await waitThroughRetry(currentFood, '다시 시도', 'current-catalog', catalogError)
    await currentFood.click()
    const sku = page.locator('.switch-sku-option').filter({ hasText: /1\s*kg|1[,.]?000\s*g/i }).first()
    await waitThroughRetry(sku, '다시 시도', 'package')
    await sku.click()
    await page.locator('.switch-step-actions .switch-primary-action').click()
    await page.getByRole('heading', { name: '이번에는 무엇을 확인하고 싶나요?' }).waitFor({ timeout: 45000 })
    await page.getByRole('button', { name: /원료가 얼마나 구체적으로/ }).click()
    assert.equal(await page.locator('.switch-other-conditions').getAttribute('open'), null)
    await page.locator('.decision-purpose-writing summary').click()
    await page.getByLabel('사료를 바꾸려는 이유', { exact: true }).fill(reason)
    await page.getByLabel('지금 사료에서 좋았던 점', { exact: true }).fill(positives)
    await (await button('건식 유지')).click()
    await capture('purpose', '.switch-step-main')
    await page.locator('.switch-step-actions .switch-primary-action').click()
    await page.locator('.switch-candidate-row').first().waitFor({ timeout: 45000 })
    assert.match(await page.locator('.switch-session-bar').textContent(), /QA_PRIVATE_REASON/)
    await page.getByRole('searchbox', { name: '후보 제품 검색' }).fill('노르웨이 숲')
    const royalRow = page.locator(`.switch-candidate-row[data-product-id="${royal}"]`)
    const royalSummary = royalRow.locator('.candidate-explanation.is-card-summary')
    await waitThroughRetry(royalSummary.getByText('어유 · 어종 미표기', { exact: true }), '추가 확인 사항 다시 불러오기', 'royal-wording')
    assert.match(await page.locator('.switch-session-bar').textContent(), /유지할 점 · 건식/)
    assert.match(await royalRow.getAttribute('aria-describedby'), /candidate-explanation-/)
    assert.doesNotMatch(await royalSummary.textContent(), /전체 원료표 확인|유지 조건|확인한 차이/)
    await capture('royal-source', '.switch-results-stage')
    await (await button('원료표 상태로 살펴보기')).click()
    const sourceOptions = page.locator('.source-filter-options button')
    await waitThroughRetry(sourceOptions.first().locator('strong'), '원료표 상태 다시 불러오기', 'source-counts')
    const sourceCounts = await sourceOptions.locator('strong').allTextContents()
    assert.ok(Number(sourceCounts[0].replace(/[^0-9]/g, '')) > 1, 'source counts cover the universe before name search')
    await sourceOptions.nth(4).click()
    await royalRow.waitFor()
    await capture('source-lens', '.switch-results-stage')
    await page.locator(`[data-switch-compare-product-id="${royal}"]`).click()
    await page.getByRole('searchbox', { name: '후보 제품 검색' }).fill('Equilibrium Indoor')
    await page.getByRole('button', { name: '원료표 기준 모두 보기', exact: true }).waitFor()
    assert.deepEqual(await sourceOptions.locator('strong').allTextContents(), sourceCounts, 'typing a name does not redefine source counts')
    await (await button('원료표 기준 모두 보기')).click()
    const allevaRow = page.locator(`.switch-candidate-row[data-product-id="${alleva}"]`)
    await waitThroughRetry(allevaRow.locator('.candidate-explanation.is-card-summary').getByText('청어유 표기', { exact: true }), '추가 확인 사항 다시 불러오기', 'alleva-wording')
    await capture('alleva-source', '.switch-results-stage')
    await page.locator(`[data-switch-compare-product-id="${alleva}"]`).click()
    await page.locator('.switch-compare-dock > button').click()
    await page.getByRole('tab', { name: '원재료', selected: true }).waitFor()
    const compare = page.locator('.compare-stage')
    const candidateError = compare.getByRole('alert').filter({ hasText: '원재료 정보를 불러오지 못했습니다.' })
    const royalReading = compare.locator('.compare-ingredient-reading').getByText(/어유.*세부 어종 미표기/).filter({ visible: true }).first()
    // The list evidence and the comparison panel are separate reads. Recover through
    // the panel's actual controls, and still require its real source wording.
    await waitThroughRetry(royalReading, '다시 시도', 'compare-candidate-ingredients', candidateError)
    const currentWait = compare.getByText('불러오는 중', { exact: true }).filter({ visible: true }).first()
    await currentWait.waitFor({ state: 'hidden', timeout: 45000 })
    for (const [phase, name] of [
      ['compare-current-package', '현재 사료 포장 정보 다시 불러오기'],
      ['compare-current-ingredients', '현재 사료 다시 시도'],
    ]) {
      const retry = compare.getByRole('button', { name, exact: true }).filter({ visible: true }).first()
      if (!await retry.isVisible()) continue
      report.recoveries ??= []
      report.recoveries.push({ width, phase })
      await retry.click()
      await currentWait.waitFor({ state: 'hidden', timeout: 45000 })
      assert.equal(await retry.isVisible(), false, `${phase}: the read still fails after one retry`)
    }
    assert.match(await page.locator('.compare-stage > .decision-purpose-summary').textContent(), /QA_PRIVATE_REASON/)
    assert.match(await page.locator('.compare-stage > .source-view-context').textContent(), /원료표 보기.*모두 보기/)
    assert.equal(await page.locator('.comparison-highlights').count(), 0)
    await page.getByText(/어유.*세부 어종 미표기/).filter({ visible: true }).first().waitFor({ timeout: 45000 })
    await capture('compare', '.compare-stage')
    const picker = page.locator('.compare-mobile-candidate-toggle')
    if (await picker.isVisible()) {
      await picker.click(); await page.locator(`.compare-mobile-candidate-options [data-product-id="${alleva}"]`).click()
      await page.getByText(/fish oil.*herring.*청어/i).filter({ visible: true }).first().waitFor()
      await capture('compare-pair', '.compare-stage')
      await picker.click(); await page.locator(`.compare-mobile-candidate-options [data-product-id="${royal}"]`).click()
    }
    const retain = page.locator('.journey-retain').filter({ has: page.locator('> strong').filter({ hasText: '노르웨이 숲' }) })
    assert.equal(await retain.locator('.candidate-explanation').count(), 1)
    assert.match(await retain.locator('.candidate-explanation .is-kept').textContent(), /건식/)
    assert.match(await retain.locator('.candidate-explanation .is-differences').textContent(), /현재.*후보.*어유/)
    await retain.getByRole('button', { name: '후보로 남기기', exact: true }).click()
    await page.locator('.journey-records li').filter({ hasText: '노르웨이 숲' }).getByText('당시 조건과 내 메모', { exact: true }).click()
    await page.getByRole('button', { name: '후보 메모 쓰기', exact: true }).click()
    await page.locator('dialog textarea').fill(note); await (await button('메모 남기기')).click()
    await (await button('아직 못 고름')).click()
    await (await button('기록 복사')).click()
    const copy = await page.getByRole('textbox', { name: '복사할 검토 기록' }).inputValue()
    for (const text of [reason, positives, note, '노르웨이 숲', '이번 정리: 아직 못 고름', '남길 때 확인한 내용', '유지되는 점:', '확인한 차이:', '아직 모르는 점:']) assert.ok(copy.includes(text), text)
    assert.doesNotMatch(await page.evaluate(() => location.href + JSON.stringify(history.state)), /QA_PRIVATE_/)
    await capture('record', 'dialog')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.compare-stage > .decision-purpose-summary').waitFor({ timeout: 45000 })
    assert.match(await page.locator('.compare-stage > .decision-purpose-summary').textContent(), /QA_PRIVATE_REASON/)
    assert.match(await page.locator('.journey-records').innerText(), /이 후보를 남길 때의 이유와 경험/)
    const records = await page.evaluate(() => JSON.parse(sessionStorage.getItem('catfood.switch-review.v1')))
    assert.equal(records.retained[0].context.purpose.reason, reason)
    assert.ok(records.retained[0].explanation.kept.some(line => /건식/.test(line)))
    assert.ok(records.retained[0].explanation.differences.some(line => /현재.*후보.*어유/.test(line)))
    assert.equal(records.retained[0].context.candidateRefined, true)
    assert.ok(records.retained[0].context.labels.includes('원료표 보기 · 모두 보기'))
    assert.equal(records.outcome.context.purpose.positives, positives)
    const state = await page.evaluate(() => JSON.parse(sessionStorage.getItem('catfood.switch-session.v1')).state)
    assert.deepEqual(state.change.features, []); assert.deepEqual(state.ingredientAvoidTerms, [])
    assert.equal(state.keep.feedType, '건식')
    assert.equal(state.candidateSource, 'all')
    assert.match(records.retained[0].context.variantLabel, /1\s*kg/i)
    assert.equal(state.currentProductId, records.retained[0].context.current.productId)
    assert.equal(state.variantSelection.variantId, records.retained[0].context.variantId)
    await capture('restored', '.compare-stage')
    report.observations.push({ width, currentPackagePreserved: true, selectedFocus: records.purpose.focus, sourceWordingDistinguished: true, reasonsSnapshotPreserved: true, observationsNotInferredAsClaims: true })
    report.blockedWrites.push(...await page.evaluate(() => window.__blockedWrites))
    await context.close()
  }
  assert.deepEqual(report.errors, []); assert.deepEqual(report.blockedWrites, [])
} catch (error) {
  report.failure = String(error)
  if (page && !page.isClosed()) { report.failureText = await page.locator('body').innerText(); await page.screenshot({ path: `${OUT}/failure.png` }) }
  throw error
} finally { await browser.close(); await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 2)) }
console.log(JSON.stringify({ views: report.views.length, recoveries: report.recoveries ?? [], observations: report.observations, errors: report.errors, failedRequests: report.failedRequests, blockedWrites: report.blockedWrites }, null, 2))
