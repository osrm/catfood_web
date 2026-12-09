import assert from 'node:assert/strict'
import { captureRestFailureDetails } from './rest-failure-details.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
const BASE = process.env.CANDIDATE_URL || 'http://127.0.0.1:4173/'
const OUT = process.env.OUT_DIR || 'ingredient-verdict-priority-output'
const reviewedProduct = 'product_2bd53155d56271cf', unresolved = 'product_e7eb6b131871033e'
const report = { sourceSha: process.env.CANDIDATE_SHA, base: BASE, realPublicData: true, views: [], errors: [], failedRequests: [], failedResponses: [], ingredientRetries: [], blockedWrites: [] }
await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
const responseReads = []
let page
try {
 for (const width of [390, 768, 1440]) {
  const context = await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'})
  await context.addInitScript(() => {
   window.__blockedWrites=[]; const original=window.fetch.bind(window)
   window.fetch=(input,options)=>{ const method=String(options?.method??(input instanceof Request?input.method:'GET')).toUpperCase(); if(!['GET','HEAD','OPTIONS'].includes(method)){window.__blockedWrites.push({method,url:String(input)});return Promise.reject(new Error('Read-only review blocked write'))}return original(input,options) }
  })
  page=await context.newPage()
  page.on('response',response=>{
   const {pathname:path}=new URL(response.url())
   if(!path.startsWith('/rest/v1/')||response.status()<400)return
   const failure={width,path,status:response.status()}
   report.failedResponses.push(failure)
   responseReads.push(captureRestFailureDetails(response,failure))
  })
  let injected=false
  if(width===Number(process.env.QA_INJECT_INGREDIENT_FAILURE||0))await page.route('**/rest/v1/effective_product_catalog_summary?*',async route=>{
   const url=new URL(route.request().url())
   if(!injected&&route.request().method()==='GET'&&url.searchParams.get('select')?.includes('ingredient_term_result_count')){
    injected=true
    return route.fulfill({status:503,json:{code:'intentional_fixture_outage'},headers:{'access-control-allow-origin':'*'}})
   }
   return route.continue()
  })
  page.on('pageerror',e=>report.errors.push({width,error:String(e)}))
  page.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')report.failedRequests.push({width,url:r.url(),error:r.failure()?.errorText})})
  const button=name=>page.getByRole('button',{name,exact:true}).filter({visible:true}).first()
  async function capture(key,row) {
   await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,2000))]))
   await page.evaluate(()=>scrollTo(0,0))
   const geometry=await page.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth}))
   assert.ok(geometry.documentWidth<=width+1,`${width}-${key}: overflow`)
   report.views.push({width,key,geometry,text:await page.locator('main').innerText()})
   await page.screenshot({path:`${OUT}/${width}-${key}.png`,fullPage:true})
   if(row){
    const boxes=await row.evaluate(node=>{const r=el=>{const b=el.getBoundingClientRect();return{top:b.top,bottom:b.bottom}};return{explanation:r(node.querySelector('.candidate-explanation')),action:r(node.querySelector('.switch-candidate-open')),compare:r(node.parentElement.querySelector('.switch-candidate-compare'))}})
    assert.ok(boxes.explanation.bottom<=Math.min(boxes.action.top,boxes.compare.top)+1,`${width}-${key}: explanation/action overlap`)
    await row.evaluate(node=>scrollTo(0,Math.max(0,scrollY+node.getBoundingClientRect().top-80)))
    await row.screenshot({path:`${OUT}/${width}-${key}-card.png`})
   }
  }
  await page.goto(BASE,{waitUntil:'domcontentloaded'})
  await button('먹이던 사료와 비교하기 →').click({timeout:45000})
  await page.locator('.switch-find-search input').fill('AATU')
  await page.locator('.switch-find-result').filter({hasText:'연어'}).first().click({timeout:45000})
  await page.locator('.switch-sku-option').filter({hasText:/1\s*kg|1[,.]?000\s*g/i}).first().click()
  await page.locator('.switch-step-actions .switch-primary-action').click()
  await page.getByRole('heading',{name:'무엇을 바꾸고 싶나요?',exact:true}).waitFor()
  await page.getByRole('button',{name:/피하고 싶은 원료가 들어/}).click()
  const salmon=page.locator('.switch-current-ingredients button').filter({hasText:'연어'}).filter({visible:true}).first()
  const retryIngredients=page.locator('.catalog-inline-state[role="alert"]').filter({hasText:'원료 확인 정보를 불러오지 못했습니다.'}).getByRole('button',{name:'다시 시도',exact:true}).first()
  await salmon.or(retryIngredients).first().waitFor({timeout:45000})
  if(!await salmon.isVisible()&&await retryIngredients.isVisible()){
   report.ingredientRetries.push({width,phase:'current-food'})
   await retryIngredients.click()
  }
  await salmon.click({timeout:45000})
  if(width===Number(process.env.QA_INJECT_INGREDIENT_FAILURE||0)){
   assert.ok(injected&&report.ingredientRetries.some(retry=>retry.width===width),'the existing retry button recovers the injected ingredient failure')
  }
  await button('건식 유지').click(); await page.locator('.switch-step-actions .switch-primary-action').click()
  const search=page.getByRole('searchbox',{name:'후보 제품 검색'})
  await search.fill('Equilibrium Indoor')
  const reviewed=page.locator(`.switch-candidate-row[data-product-id="${reviewedProduct}"]`)
  const primary=reviewed.locator('.is-differences > span > span').first()
  await primary.waitFor({timeout:45000}); assert.match(await primary.innerText(),/^연어 포함 여부.*확인 자료에 연어 표기 없음.*포함 여부를 알기 어려워요/)
  await reviewed.locator('.candidate-explanation').filter({hasNotText:'원료표 자료를 확인 중입니다.'}).waitFor({timeout:45000})
  await capture('reviewed',reviewed)
  await page.locator(`[data-switch-compare-product-id="${reviewedProduct}"]`).click()
  await search.fill('다이제스티브 케어')
  const unknown=page.locator(`.switch-candidate-row[data-product-id="${unresolved}"]`)
  await unknown.waitFor({timeout:45000})
  assert.match(await unknown.locator('.is-unknowns > span > span').first().innerText(),/^연어 포함 여부.*(?:어종 표시 없음|포함 여부를 알기 어려워요)/)
  await unknown.locator('.is-unknowns').getByText(/어분.*세부 어종 미표기/).first().waitFor({timeout:45000})
  await capture('unresolved',unknown)
  await page.locator(`[data-switch-compare-product-id="${unresolved}"]`).click(); await page.locator('.switch-compare-dock > button').click()
  const retain=page.locator('.journey-retain').filter({has:page.locator('> strong').filter({hasText:'Equilibrium Indoor'})})
  const picker=page.locator('.compare-mobile-candidate-toggle')
  // The comparison loads asynchronously. Resolve the visible candidate UI
  // before choosing a candidate, then wait for the actual verdict and evidence.
  await retain.filter({visible:true}).or(picker.filter({visible:true})).first().waitFor({timeout:45000})
  if(await picker.isVisible() && !await retain.isVisible()){await picker.click();await page.locator(`.compare-mobile-candidate-options [data-product-id="${reviewedProduct}"]`).click()}
  const differences=retain.locator('.is-differences > div > span')
  const expectedVerdict=/^연어 포함 여부.*연어 표기 없음.*포함 여부를 알기 어려워요/
  const expectedEvidence=/확인한 원료표.*fish oil.*herring/i
  await differences.first().filter({hasText:expectedVerdict}).waitFor({timeout:45000})
  await differences.filter({hasText:expectedEvidence}).first().waitFor({timeout:45000})
  const lines=await differences.allTextContents()
  assert.match(lines[0],expectedVerdict);assert.ok(lines.some(line=>expectedEvidence.test(line)))
  await page.locator('.compare-ingredient-reading').getByText(/fish oil.*herring/i).filter({visible:true}).first().waitFor({timeout:45000})
  await capture('comparison')
  if(width===390){
   const verdicts=await page.locator('.compare-ingredient-pair .compare-ingredient-avoidance').evaluateAll(nodes=>nodes.map(node=>{
    const {top,bottom}=node.getBoundingClientRect()
    return top>=0&&bottom<=innerHeight
   }))
   assert.deepEqual(verdicts,[true,true],'both selected-ingredient results are visible before scrolling')
  }
  await retain.getByRole('button',{name:'후보로 남기기',exact:true}).click()
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('.journey-records .saved-candidate-explanation').waitFor({timeout:45000})
  const records=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('catfood.switch-review.v1')))
  assert.match(records.retained[0].explanation.differences[0],/^연어 포함 여부.*연어 표기 없음.*포함 여부를 알기 어려워요/)
  assert.ok(records.retained[0].explanation.differences.some(line=>line.includes('확인한 원료표')))
  const savedExplanation=page.locator('.saved-candidate-explanation')
  assert.equal(await savedExplanation.evaluate(node=>node.open),false)
  assert.equal(await savedExplanation.locator('.saved-candidate-evidence').innerText(),records.retained[0].explanation.differences[0])
  await savedExplanation.locator('> summary').click()
  assert.equal(await savedExplanation.locator('.saved-candidate-evidence').isVisible(),false)
  assert.match(await savedExplanation.locator('.candidate-explanation').innerText(),/fish oil.*herring/i)
  await capture('restored')
  report.blockedWrites.push(...await page.evaluate(()=>window.__blockedWrites)); await context.close()
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.blockedWrites,[])
}catch(error){report.failure=String(error);if(page&&!page.isClosed()){report.failureText=await page.locator('body').innerText();await page.screenshot({path:`${OUT}/failure.png`,fullPage:true})}throw error}
finally{await Promise.allSettled(responseReads);await browser.close();await writeFile(`${OUT}/report.json`,JSON.stringify(report,null,2))}
console.log(JSON.stringify({views:report.views.length,errors:report.errors,failedRequests:report.failedRequests,failedResponses:report.failedResponses,ingredientRetries:report.ingredientRetries,blockedWrites:report.blockedWrites}))
