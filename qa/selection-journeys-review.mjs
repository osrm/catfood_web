import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core')
const BASE=process.env.CANDIDATE_URL||'http://127.0.0.1:4173/'
const OUT=process.env.OUT_DIR||'selection-journeys-output'
const injectedWidth=Number(process.env.QA_INJECT_SWITCH_ENERGY_FAILURE||0)
const ingredientInjectedWidth=Number(process.env.QA_INJECT_EXPLORE_INGREDIENT_FAILURE||0)
const energyUrl=url=>url.pathname.endsWith('/compare_product_nutrition')&&url.searchParams.has('offset')
await mkdir(OUT,{recursive:true})
const report={base:BASE,sourceSha:process.env.CANDIDATE_SHA,realPublicData:true,blocked:[],errors:[],apiFailures:[],views:{},observations:[]}
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome'})
let page
const allApiFailureDetails=[]
try{
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:950},serviceWorkers:'block'})
  page=await context.newPage();page.on('pageerror',e=>report.errors.push(String(e)))
  const facts=new Map(),reads=[],energyReads=new Map()
  let injectEnergy=false, injectedEnergy=false, injectIngredient=false, injectedIngredient=false
  page.on('request',request=>{
   const url=new URL(request.url())
   if(request.method()==='GET'&&energyUrl(url))energyReads.set(request,{offset:Number(url.searchParams.get('offset')),status:null})
  })
  page.on('response',response=>{
   const path=new URL(response.url()).pathname
   const energyRead=energyReads.get(response.request())
   if(energyRead)energyRead.status=response.status()
   if(path.startsWith('/rest/v1/')&&response.status()>=400){
    const failure={width,path,status:response.status()}
    report.apiFailures.push(failure)
    allApiFailureDetails.push(response.json().then(body=>{
     if(typeof body?.code==='string'&&/^[A-Za-z0-9_-]{1,45}$/.test(body.code))failure.code=body.code
     if(body?.code==='57014'&&typeof body.message==='string')failure.statementTimeout=/statement timeout/i.test(body.message)
    }).catch(()=>{}))
   }
   if(path.endsWith('/effective_product_catalog_summary'))reads.push(response.json().then(rows=>{for(const row of rows)facts.set(row.product_id,{...facts.get(row.product_id),...row})}).catch(()=>{}))
  })
  page.on('requestfailed',request=>{
   const path=new URL(request.url()).pathname
   const error=request.failure()?.errorText
   const energyRead=energyReads.get(request)
   if(energyRead)energyRead.error=error
   if(path.startsWith('/rest/v1/')&&error!=='net::ERR_ABORTED')report.apiFailures.push({width,path,error})
  })
  await page.route('**/*',async route=>{
   const req=route.request(),url=req.url()
   if(!['GET','HEAD','OPTIONS'].includes(req.method())||/functions\/v1|analytics|telemetry|search-runs|considerations/.test(url)){report.blocked.push(url);return route.abort()}
   if(injectEnergy&&!injectedEnergy&&req.method()==='GET'&&energyUrl(new URL(url))){
    injectedEnergy=true
    return route.fulfill({status:503,json:{code:'intentional_fixture_outage'},headers:{'access-control-allow-origin':'*'}})
   }
   const parsed=new URL(url)
   if(injectIngredient&&!injectedIngredient&&req.method()==='GET'&&parsed.pathname.endsWith('/effective_product_catalog_summary')
     &&parsed.searchParams.get('select')?.includes('ingredient_term_result_count')&&!parsed.searchParams.has('product_id')){
    injectedIngredient=true
    return route.fulfill({status:503,json:{code:'intentional_ingredient_fixture_outage'},headers:{'access-control-allow-origin':'*'}})
   }
   if(url.startsWith(BASE)||url.startsWith('https://gnosbstdatkytsyxuapt.supabase.co/rest/v1/')||url.startsWith('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/')||req.resourceType()==='image')return route.continue()
   return route.abort()
  })
  async function capture(key,selector){await page.evaluate(()=>document.fonts.ready);const geometry=await page.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth}));assert.ok(geometry.documentWidth<=width+1,key+': page overflow');report.views[width+'-'+key]={url:page.url(),geometry,text:(await page.locator(selector).innerText()).slice(0,14000)};await page.screenshot({path:`${OUT}/${width}-${key}.png`})}
  async function button(name){return page.getByRole('button',{name,exact:true}).filter({visible:true}).first()}
  async function waitForCatalog(result,retry,scenario){
   await result.or(retry).first().waitFor({timeout:45000})
   if(!await result.isVisible()&&await retry.isVisible()){
    report.retries??=[];report.retries.push({width,case:scenario})
    await retry.click()
   }
   await result.waitFor({timeout:45000})
  }
  const firstExploreResult=page.locator('.research-result-card').first()
  const retryExploreCatalog=page.locator('.research-results .error-message').getByRole('button',{name:'다시 시도',exact:true})
  await page.goto(BASE+'?view=workspace&mode=explore',{waitUntil:'domcontentloaded'})
  await (await button('건식')).click();await (await button('성묘')).click()
  await page.locator('.mobile-additional-toggle').click();await (await button('체중 관리')).click()
  await (await button('이 조건으로 찾기')).click()
  await waitForCatalog(firstExploreResult,retryExploreCatalog,'explore-catalog')
  if(!await page.locator('.energy-refine').isVisible())await page.locator('.mobile-refine-entry button').click()
  await (await button('열량으로 좁히기')).click();await page.locator('#energy-max').waitFor({timeout:45000})
  await page.locator('#energy-max').fill('350');await (await button('이 열량 이하로 보기')).click()
  const refineToggle=page.locator('.mobile-refine-entry button')
  if(await refineToggle.isVisible()&&await refineToggle.getAttribute('aria-expanded')==='true')await refineToggle.click()
  await page.locator('.explore-energy-result').first().waitFor({timeout:45000})
  await capture('energy-results','.research-workspace')
  const known=page.locator('.research-result-row').filter({has:page.locator('.explore-energy-result strong').filter({hasText:/\d/})}).first()
  const knownText=await known.innerText()
  const knownAmount=await known.locator('.explore-energy-result > strong').innerText()
  const lowerCandidateName=await known.locator('.research-result-identity > strong').innerText()
  const beforeEnergyReads=energyReads.size
  await known.locator('.research-result-card').click();await page.locator('.research-quick-view').waitFor()
  await capture('energy-quick-view','.research-quick-view')
  const quick=page.locator('.research-quick-view')
  assert.equal(await quick.locator('.explore-energy-result > strong').innerText(),knownAmount)
  assert.match(await quick.innerText(),/선택한 최대 열량.*350 kcal\/100g 이하/)
  assert.match(await quick.innerText(),/선택한 최대 열량 이하로 확인/)
  report.observations.push({width,case:'energy',row:knownText,quickHasEnergy:true})
  await (await button('닫기 ×')).click()
  const unknownEnergy=page.locator('.research-result-row').filter({has:page.locator('.explore-energy-result > strong').filter({hasText:/^열량 미확인$/})}).first()
  for(let i=0;!await unknownEnergy.count()&&i<25;i++){const more=page.getByRole('button',{name:/제품 더 보기/});assert.ok(await more.count(),'expected an unknown energy candidate');await more.click()}
  await unknownEnergy.locator('.research-result-card').click();await quick.waitFor()
  assert.match(await quick.innerText(),/선택한 최대 열량.*350 kcal\/100g 이하/)
  assert.match(await quick.innerText(),/이 열량 이하인지 확인하지 못했습니다/)
  assert.equal(energyReads.size,beforeEnergyReads,'quick views reuse the current energy read')
  await capture('energy-unknown','.research-quick-view')

  // Applying an avoidance condition requires the separate complete ingredient
  // read. A healthy basic catalog can still show an ingredient-specific retry.
  const retryExploreIngredients=page.locator('.research-results .catalog-inline-state[role="alert"]')
    .filter({hasText:'원료 확인 정보를 불러오지 못했습니다.'}).getByRole('button',{name:'다시 시도',exact:true})
  injectIngredient=width===ingredientInjectedWidth
  await page.goto(BASE+'?view=workspace&mode=explore&applied=1&feed='+encodeURIComponent('건식')+'&age=adult&avoidIngredients=salmon',{waitUntil:'domcontentloaded'})
  for(let attempt=0;attempt<3;attempt++){
   await firstExploreResult.or(retryExploreCatalog).or(retryExploreIngredients).first().waitFor({timeout:45000})
   if(await firstExploreResult.isVisible()||attempt===2)break
   const ingredientError=await retryExploreIngredients.isVisible()
   report.retries??=[]
   report.retries.push({width,case:ingredientError?'explore-avoidance-ingredients':'explore-avoidance-catalog'})
   await (ingredientError?retryExploreIngredients:retryExploreCatalog).click()
  }
  await firstExploreResult.waitFor({timeout:45000})
  if(injectIngredient)assert.ok(injectedIngredient&&report.retries?.some(retry=>retry.width===width&&retry.case==='explore-avoidance-ingredients'),'the visible ingredient retry recovers the injected outage')
  const reviewedId=await page.locator('.result-evidence-group:not(.is-unverified) .research-result-card').first().getAttribute('data-product-id')
  for(let i=0;i<25;i++){const more=page.getByRole('button',{name:/제품 더 보기/});if(!await more.count())break;await more.click()}
  await Promise.all(reads)
  const displayedIds=await page.locator('.research-result-card').evaluateAll(nodes=>nodes.map(node=>node.dataset.productId))
  for(const id of displayedIds){const row=facts.get(id);assert.ok(row?.confirmed_present_ingredient_terms,'missing public ingredient facts');assert.ok(![...row.confirmed_present_ingredient_terms,...row.direct_evidence_ingredient_terms,...row.flavor_associated_ingredient_terms].includes('salmon'),'confirmed salmon must be excluded')}
  await capture('salmon-results','.research-workspace')
  const unresolved=page.locator('.result-evidence-group.is-unverified .research-result-card').filter({hasText:'연어 포함 여부'})
  const unresolvedIds=await unresolved.evaluateAll(nodes=>nodes.map(node=>node.dataset.productId))
  const unknownId=unresolvedIds.find(id=>facts.get(id)?.insufficient_evidence_ingredient_terms.includes('salmon'))
  assert.ok(unknownId,'expected a candidate whose salmon evidence is insufficient in the catalog')
  const unknown=unresolved.and(page.locator(`[data-product-id="${unknownId}"]`))
  await unknown.click();await quick.waitFor()
  const quickIngredientDisclosure=quick.locator('.ingredient-disclosure').first()
  const retryQuickIngredients=quick.locator('span').filter({hasText:/^원재료를 불러오지 못했습니다\.\s*다시 시도$/})
    .getByRole('button',{name:'다시 시도',exact:true}).first()
  await waitForCatalog(quickIngredientDisclosure,retryQuickIngredients,'explore-quick-view-ingredients')
  assert.match(await quick.innerText(),/연어 포함 여부/)
  await capture('salmon-unknown','.research-quick-view')
  await page.locator('.quick-view-actions button').first().click();await (await button('닫기 ×')).click()
  const reviewedCompare=page.locator(`[data-compare-product-id="${reviewedId}"]`)
  await reviewedCompare.click()
  if(width===390) await reviewedCompare.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}))
  const openCompare = await button('비교 보기 →')
  // Measure at activation, after layout updates and Playwright's scroll into view.
  if(width===390) await openCompare.evaluate(node => {
   node.addEventListener('click', () => { window.__qaCompareScroll = scrollY }, { capture: true, once: true })
  })
  await openCompare.click()
  const resultsScroll = width===390 ? await page.evaluate(() => window.__qaCompareScroll) : 0
  if(width===390) assert.ok(resultsScroll>0,'the comparison starts from a scrolled results list')
  await page.locator('.compare-stage').waitFor();assert.match(await page.locator('.compare-stage').innerText(),/연어/)
  if(width===390){
   const summary=page.locator('.compare-highlights-mobile .comparison-highlights')
   const firstView=await summary.evaluate(node=>{
    const inView=el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}
    const cards=[...node.querySelectorAll('.highlight-cards > article')]
    return {focused:document.activeElement===node,title:inView(node.querySelector('h2')),cards:cards.map(card=>inView(card.querySelector('h3'))&&inView(card.querySelector('.highlight-conditions')))}
   })
   assert.deepEqual(firstView,{focused:true,title:true,cards:[true,true]},'both products and the selected-ingredient results appear before scrolling')
  }
  await capture('salmon-comparison','.compare-stage')
  await page.getByRole('tab',{name:'원재료',exact:true}).click()
  // Scoped ingredient declarations can time out independently of the catalog
  // facts above. Retry through the visible comparison error, not via the API.
  const sourceReading=page.locator('.compare-ingredient-reading')
  const visibleSource=width===390
    ? page.locator('.compare-mobile-aligned-ingredients details').filter({has:sourceReading}).locator('summary').filter({visible:true}).first()
    : sourceReading.filter({visible:true}).first()
  const retryComparisonIngredients=page.locator('.compare-stage .compare-state[role="alert"]')
    .filter({hasText:'원재료 정보를 불러오지 못했습니다.'}).getByRole('button',{name:'다시 시도',exact:true})
  await visibleSource.or(retryComparisonIngredients).first().waitFor({timeout:45000})
  if(!await visibleSource.isVisible()&&await retryComparisonIngredients.isVisible()){
   report.retries??=[]
   report.retries.push({width,case:'comparison-ingredient-declarations'})
   await retryComparisonIngredients.click()
  }
  await visibleSource.waitFor({timeout:45000})
  if(width===390){
   const table=page.locator('.compare-mobile-aligned-ingredients table')
   for(const id of [unknownId,reviewedId]){
    const cell=table.locator(`td[headers$="-${id}"]`).filter({has:page.locator('.compare-ingredient-reading')})
    const reading=cell.locator('details').filter({has:page.locator('summary',{hasText:/^세부 원료 표시$/})})
    await reading.locator('summary').click({timeout:45000})
    await reading.locator('.compare-ingredient-reading').waitFor({timeout:45000})
    assert.ok((await reading.locator('.compare-ingredient-reading').innerText()).trim(),'selected product retains its ingredient reading')
   }
  }else await page.locator('.compare-ingredient-reading').filter({visible:true}).first().waitFor({timeout:45000})
  await capture('salmon-source-comparison','.compare-stage')
  await page.getByRole('button',{name:/제품 목록으로/}).filter({visible:true}).first().click()
  await page.locator('.research-result-card').first().waitFor()
  if(width===390) await page.waitForFunction(expected=>Math.abs(scrollY-expected)<=2,resultsScroll)
  const restored=new URL(page.url()).searchParams
  assert.equal(restored.get('avoidIngredients'),'salmon');assert.ok(restored.get('compare').includes(unknownId)&&restored.get('compare').includes(reviewedId))
  report.observations.push({width,case:'salmon',displayed:displayedIds.length,reviewedId,unknownId,positiveSalmonExcluded:true,returnPreserved:true})

  await page.goto(BASE,{waitUntil:'domcontentloaded'})
  await (await button('먹이던 사료와 비교하기 →')).click();await page.locator('.switch-find-search input').fill('AATU')
  const current=page.locator('.switch-find-result').filter({hasText:/연어/}).first()
  const retryCatalog=page.locator('.switch-state-message.is-error').getByRole('button',{name:'다시 시도',exact:true})
  await waitForCatalog(current,retryCatalog,'switch-catalog')
  await current.click({timeout:45000})
  const sku=page.locator('.switch-sku-option').filter({hasText:/1\s*kg|1[,.]?000\s*g/i}).first();await sku.waitFor();await sku.click();await page.locator('.switch-step-actions .switch-primary-action').click()
  await (await button('다른 브랜드로 보기')).click()
  await page.getByRole('heading',{name:'그대로 두고 싶은 점'}).waitFor()
  await (await button('건식 유지')).click();await page.locator('.switch-step-actions .switch-primary-action').click()
  await page.locator('.switch-candidate-row').first().waitFor({timeout:45000})
  const switchEnergyReadsBefore=energyReads.size
  injectEnergy=width===injectedWidth
  await (await button('후보 열량 살펴보기')).click()
  for(let attempt=0;attempt<2;attempt++){
   await page.waitForFunction(()=>document.querySelector('.switch-energy-baseline')?.textContent.includes('370')
     || [...document.querySelectorAll('button')].some(button=>button.textContent?.trim()==='열량 다시 불러오기'),null,{timeout:45000})
   if(await page.evaluate(()=>Boolean(document.querySelector('.switch-energy-baseline')?.textContent.includes('370'))))break
   report.energyRetries??=[];report.energyRetries.push({width,attempt:attempt+1})
   const retryEnergy=page.getByRole('button',{name:'열량 다시 불러오기',exact:true})
   try { await retryEnergy.click({timeout:5000}) }
   catch(error) {
    // A concurrent successful read can remove the retry control before the click.
    if(await retryEnergy.isVisible())throw error
   }
  }
  await page.waitForFunction(()=>document.querySelector('.switch-energy-baseline')?.textContent.includes('370'),null,{timeout:45000})
  await page.waitForFunction(()=>document.querySelector('.switch-energy-refinement')?.textContent.includes('열량 확인 포장 · 3 kg'),null,{timeout:45000})
  assert.match(await page.locator('.switch-energy-refinement').innerText(),/사용 규격과 다른 포장에서 확인/)
  // A transient HTTP failure plus user retry is not a duplicate successful read.
  // Preserve the stronger check that no new request (successful or not) starts after the list is ready.
  const setupReads=[...energyReads.values()].slice(switchEnergyReadsBefore)
  let expectedOffset=0, failed=false
  for(const {offset,status,error} of setupReads){
   // A visible retry can restart paging; a typed automatic retry repeats
   // only the page that failed. No retry is valid after success at that offset.
   if(offset===0&&expectedOffset>0&&failed)expectedOffset=0
   assert.equal(offset,expectedOffset,'energy paging proceeds in order within each successful attempt')
   failed=Boolean(error||status<200||status>=300)
   if(!failed)expectedOffset+=1000
  }
  assert.ok(!failed&&expectedOffset>0,'the last energy read must succeed')
  if(width===injectedWidth){
   assert.ok(injectedEnergy&&setupReads.some(({status})=>status===503),'fault fixture must fail a real energy request')
   assert.ok(report.energyRetries?.some(retry=>retry.width===width),'the existing retry button recovers the injected failure')
  }
  report.energyRequests??=[]
  report.energyRequests.push({width,setupReads,injectedEnergy})
  const switchEnergyReadyReads=energyReads.size
  await page.locator('.switch-energy-lower input').check()
  await page.locator('.switch-energy-refinement').scrollIntoViewIfNeeded()
  await capture('switch-energy-controls','.switch-energy-refinement')
  for(let i=0;i<25;i++){const more=page.getByRole('button',{name:/제품 더 보기/});if(!await more.count())break;await more.click()}
  await page.locator('.switch-candidate-row').first().scrollIntoViewIfNeeded()
  await capture('switch-lower-energy-list','.switch-candidate-pane')
  const energyRows=page.locator('.switch-candidate-row')
  let lowerCount=0,unknownCount=0
  for(let i=0;i<await energyRows.count();i++){
   const text=await energyRows.nth(i).locator('.switch-candidate-energy > strong').innerText()
   if(text==='열량 비교 미확인'){unknownCount++;continue}
   const amount=Number(text.replace(' kcal/100g','').replaceAll(',',''))
   assert.ok(amount>0&&amount<370,'rendered lower candidate must have a lower positive label value');lowerCount++
  }
  assert.ok(lowerCount>0&&unknownCount>0,'known lower and unknown candidates both remain')
  const unknownEnergyCandidate=energyRows.filter({has:page.locator('.switch-candidate-energy > strong').filter({hasText:'열량 비교 미확인'})}).first()
  await unknownEnergyCandidate.click();await page.locator('.switch-candidate-inspector').waitFor()
  assert.match(await page.locator('.switch-candidate-inspector .switch-candidate-energy').innerText(),/열량 비교 미확인/)
  await capture('switch-energy-unknown','.switch-candidate-inspector')
  await page.locator('.switch-preview-topline button').click()
  await page.getByRole('searchbox',{name:'후보 제품 검색'}).fill(lowerCandidateName)
  const lowerCandidate=page.locator('.switch-candidate-row').filter({hasText:lowerCandidateName}).first();await lowerCandidate.waitFor();await lowerCandidate.click()
  await page.waitForFunction(()=>!/열량 확인 포장 용량 확인 중/.test(document.querySelector('.switch-candidate-inspector')?.textContent||''),null,{timeout:45000})
  assert.match(await page.locator('.switch-candidate-inspector .switch-candidate-energy').innerText(),/현재 표기값보다.*낮음/)
  assert.match(await page.locator('.switch-candidate-inspector').innerText(),/열량 확인 포장 · 3 kg[\s\S]*사용 규격과 다른 포장에서 확인/)
  await page.locator('.switch-candidate-inspector').waitFor();await capture('switch-candidate','.switch-candidate-inspector')
  await (await button('현재 사료와 영양 비교 →')).click()
  const difference = page.locator('.compare-energy-difference').filter({visible:true}).first()
  const retryCurrent = page.getByRole('button', {name:'현재 사료 다시 시도', exact:true})
  const retryCandidate = page.getByRole('button', {name:'후보 다시 시도', exact:true})
  const retried = new Set()
  while (!await difference.isVisible()) {
    await difference.or(retryCurrent).or(retryCandidate).first().waitFor({timeout:45000})
    for (const [side, retry] of [['current-food', retryCurrent], ['candidate-nutrition', retryCandidate]]) {
      if (!await retry.isVisible()) continue
      assert.ok(!retried.has(side), side + ' nutrition lookup failed again after retry')
      retried.add(side)
      report.retries ??= []
      report.retries.push({width, case:side})
      await capture('switch-nutrition-retry-' + side, '.compare-stage')
      await retry.click()
      await retry.waitFor({state:'hidden'})
    }
  }
  assert.match(await difference.innerText(),/낮음/)
  assert.equal(await page.locator('.comparison-highlights').count(),0,'nutrition has one primary comparison')
  const exactPackage = page.getByText(/이 값은 3 kg 포장에서 확인/).filter({visible:true}).first()
  const retryPackage = page.getByRole('button',{name:'현재 사료 포장 용량 다시 불러오기',exact:true})
  await exactPackage.or(retryPackage).first().waitFor({timeout:45000})
  if (!await exactPackage.isVisible() && await retryPackage.isVisible()) {
    report.retries ??= []
    report.retries.push({width, case:'current-nutrition-package'})
    await retryPackage.click()
  }
  await exactPackage.waitFor({timeout:45000})
  assert.match(await page.locator('.compare-stage').innerText(),/이 값은 3 kg 포장에서 확인/)
  await capture('switch-nutrition','.compare-stage')
  report.observations.push({width,case:'current-food',energyDifference:await difference.innerText()})
  await page.getByRole('button',{name:'← 후보 화면으로',exact:true}).click();await page.locator('.switch-candidate-inspector').waitFor()
  assert.match(await page.locator('.switch-candidate-inspector').innerText(),/AATU/)
  assert.equal(await page.locator('.switch-energy-lower input').isChecked(),true)
  assert.equal(energyReads.size,switchEnergyReadyReads,'filter, inspector, comparison and return must reuse the completed energy read')
  await capture('switch-energy-return','.switch-candidate-inspector')
  report.observations.push({width,case:'switch-energy-list',lowerCount,unknownCount,sourcePackageMismatchVisible:true,lowerFilterPreserved:true})
  await context.close()
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.blocked,[])
}catch(e){report.failure=String(e);if(page&&!page.isClosed()){report.failureText=await page.locator('body').innerText();await page.screenshot({path:`${OUT}/failure.png`})}throw e}
finally{await Promise.allSettled(allApiFailureDetails);await browser.close();await writeFile(OUT+'/report.json',JSON.stringify(report,null,2))}
console.log(JSON.stringify({views:Object.keys(report.views),observations:report.observations,errors:report.errors,blocked:report.blocked},null,2))


