import type { CatalogProduct, CompareNutrition } from './api'
import type { CompareIngredientReason, CompareItem } from './CompareView'
import { usableEnergy } from './energy-refine'
import './comparison-highlights.css'

export type HighlightFact = { key: string; label: string; value: string; known: boolean; priority?: boolean }

export function differentFacts(baseline: HighlightFact[], candidate: HighlightFact[], deferBrand = false) {
  const differences = candidate.flatMap(fact => {
    const before = baseline.find(value => value.key === fact.key)
    if (!before || !before.known && !fact.known || before.known && fact.known && before.value === fact.value) return []
    return [{ ...fact, priority: fact.priority || before.priority, before: before.value, bothKnown: before.known && fact.known }]
  }).sort((a, b) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)))
  if (deferBrand) {
    // The product headers already identify brands. Keep other facts in their existing order.
    const brandIndex = differences.findIndex(fact => fact.key === 'brand')
    const lastKnownDifference = differences.reduce((last, fact, index) => fact.key !== 'brand' && fact.bothKnown ? index : last, -1)
    if (brandIndex >= 0 && brandIndex < lastKnownDifference) {
      const [brand] = differences.splice(brandIndex, 1)
      differences.splice(lastKnownDifference, 0, brand)
    }
  }
  return differences
}

// A numeric contrast follows the energy field's own market and formula source.
export function highlightEnergy(row?: CompareNutrition | null) {
  if (!row) return null
  const supplemental = row.supplemental_nutrition_fields?.includes('energy')
  const market = supplemental ? row.supplemental_market_code : row.market_code
  const matched = supplemental ? row.supplemental_is_current_resolved_formula : row.is_current_resolved_formula
  return market !== 'KR' && !matched ? null : usableEnergy(row)
}

function ProductThumbnail({ src, className }: { src: string; className: string }) {
  return <img key={src} className={className} src={src} alt="" onError={event => { event.currentTarget.hidden = true }} />
}

function CompactList({ values }: { values: (string | CompareIngredientReason)[] }) {
  if (!values.length) return null
  const renderLine = (value: string | CompareIngredientReason) => typeof value === 'string'
    ? <li key={value}>{value}</li>
    : <li className="highlight-ingredient-result" key={value.label}>
      <span>{value.label} 확인 결과</span><strong>{value.summary}</strong>
    </li>
  return <><ul>{values.slice(0, 3).map(renderLine)}</ul>{values.length > 3 ? <details><summary>나머지 {values.length - 3}개 보기</summary><ul>{values.slice(3).map(renderLine)}</ul></details> : null}</>
}

function ingredientLines(item: CompareItem, separateResults: boolean) {
  if (separateResults && item.ingredientReasons?.length) return item.ingredientReasons
  return [
    ...(item.ingredientConflicts ?? []).map(value => `피하려는 원료 확인 · ${value}`),
    ...(item.ingredientReasons?.map(({ label, summary }) => `${label} 포함 여부 · ${summary}`) ?? [
      ...(item.ingredientInsufficient ?? []).map(value => `${value} · 미확인 — 확인 자료 부족`),
      ...(item.ingredientReviewedNotFound ?? []).map(value => `${value} · 미확인 — 확인 자료에 표기 없음 (원료가 없다는 보장 아님)`),
    ]),
  ]
}

function conditionLines(item: CompareItem) {
  return [...new Set([
    ...(item.unknowns ?? []).map(value => `조건 미확인 · ${value}`),
    ...(item.changeMatches ?? []).map(value => `바꿀 조건 확인 · ${value}`),
    ...(item.keepMatches ?? []).map(value => `유지할 조건 확인 · ${value}`),
    ...(item.confirmedMatches ?? []).map(value => `선택 조건 확인 · ${value}`),
    ...(item.conditionDifferences ?? []).map(value => `선택 조건과 표기 다름 · ${value}`),
  ])]
}

export default function ComparisonHighlights({ items, baseline, facts, criteriaLabels, pairedFacts = false, onDetail, onRemove }: {
  items: CompareItem[]; baseline?: CatalogProduct; facts: (product: CatalogProduct) => HighlightFact[]; criteriaLabels: string[]
  pairedFacts?: boolean
  onDetail?: (id: string) => void; onRemove?: (id: string) => void
}) {
  const reference = baseline ?? items[0]?.product
  const compared = baseline ? items : items.slice(1)
  if (!reference || !compared.length) return null
  const before = facts(reference)
  const conditionsByItem = items.map(conditionLines)
  const commonConditions = conditionsByItem[0].filter(value => /조건 확인 ·/.test(value) && conditionsByItem.every(conditions => conditions.includes(value)))
  const commonFacts = before.filter(fact => fact.known && compared.every(item => facts(item.product).some(value => value.key === fact.key && value.known && value.value === fact.value)))
  // Only the actual, unfiltered two-product comparison uses aligned fact columns.
  // Keep item-specific condition or ingredient annotations in the original cards.
  const showPair = pairedFacts && !baseline && items.length === 2 && !criteriaLabels.length
    && items.every(item => !ingredientLines(item, true).length && !conditionLines(item).length)
  const pairDifferences = showPair ? differentFacts(before, facts(items[1].product), true) : []
  const confirmed = pairDifferences.filter(fact => fact.bothKnown)
  const oneSided = pairDifferences.filter(fact => !fact.bothKnown)
  function pairTable(rows: typeof pairDifferences, label: string, primary = false, compact = false) {
    return <table className="highlight-paired-table" aria-label={label}>
      <colgroup><col className="highlight-paired-label-column" /><col /><col /></colgroup>
      <thead><tr><th scope="col">비교 항목</th>{items.map(({ product }, index) =>
        <th key={product.product_id} scope="col" data-product-id={product.product_id} aria-label={compact ? `제품 ${index + 1} · ${product.brand} ${product.canonical_name}` : undefined}>
          {primary || compact ? <span className="highlight-pair-id">제품 {index + 1}</span> : null}
          {primary ? <>
            {product.display_image_url ? <ProductThumbnail className="highlight-paired-image" src={product.display_image_url} /> : null}
            <h3><span>{product.brand}</span>{onDetail
              ? <button type="button" className="highlight-product-name" aria-label={product.brand + ' ' + product.canonical_name + ' 상세 보기'} data-compare-detail={product.product_id} onClick={() => onDetail(product.product_id)}>{product.canonical_name}</button>
              : product.canonical_name}</h3>
          </> : compact ? null : <span className="highlight-paired-more-name">{product.brand} · {product.canonical_name}</span>}
        </th>)}</tr></thead>
      <tbody>{rows.map(fact => <tr key={fact.key} className={fact.bothKnown ? 'highlight-pair-confirmed' : undefined}><th scope="row">{fact.label}</th><td>{fact.before}</td><td>{fact.value}</td></tr>)}</tbody>
    </table>
  }
  const common = <>
    {commonConditions.length ? <p className="highlight-common">{baseline ? '후보 모두에서 확인' : '제품 모두에서 확인'} · {commonConditions.join(' / ')}</p> : null}
    {commonFacts.length ? <details className="highlight-common"><summary>함께 확인된 제품 표기 {commonFacts.length}개</summary><p>{commonFacts.map(fact => `${fact.label} · ${fact.value}`).join(' / ')}</p></details> : null}
  </>
  return <section className="comparison-highlights" aria-label="제품 비교 요약" tabIndex={-1}>
    <header><h2>제품 비교 요약</h2>
      {baseline ? <>
        <p>현재 사료 · {baseline.brand} {baseline.canonical_name}</p>
        {onDetail ? <div className="highlight-product-actions"><button type="button" data-compare-detail={baseline.product_id} onClick={() => onDetail(baseline.product_id)}>기준 제품 상세 보기</button></div> : null}
      </> : null}
    </header>
    {criteriaLabels.length ? <p className="highlight-priorities">내가 고른 조건 · {criteriaLabels.join(' · ')}</p> : null}
    {baseline ? common : null}
    {showPair ? <div className="highlight-paired">
      {confirmed.length > 0 ? <>
        <h3 className="highlight-group-title">확인된 차이</h3>
        {pairTable(confirmed.slice(0, 3), '확인된 차이', true)}
        {confirmed.length > 3 ? <details className="highlight-paired-more">
          <summary>확인된 차이 {confirmed.length - 3}개 더 보기</summary>
          {pairTable(confirmed.slice(3), '나머지 확인된 차이')}
        </details> : null}
      </> : null}
      {oneSided.length > 0 ? <>
        <h3 className="highlight-group-title">한쪽 자료만 확인된 항목</h3>
        {pairTable(oneSided, '한쪽 자료만 확인된 항목', !confirmed.length, confirmed.length > 0)}
      </> : null}
      {!pairDifferences.length ? pairTable([], '비교한 제품', true) : null}
      {!pairDifferences.length ? <p>확인된 기본 표기에서 기준 제품과의 차이를 찾지 못했습니다.</p> : null}
      {onRemove ? <details className="highlight-edit">
        <summary>비교 목록 편집</summary>
        <ul>{items.map(({ product }) => <li key={product.product_id}>
          <span>{product.brand} · {product.canonical_name}</span>
          <button type="button" aria-label={product.brand + ' ' + product.canonical_name + ' 비교에서 제거'} onClick={() => onRemove(product.product_id)}>비교에서 제거</button>
        </li>)}</ul>
      </details> : null}
    </div> : <div className="highlight-cards">{items.map((item, index) => {
      const isReference = !baseline && index === 0
      const differences = isReference ? [] : differentFacts(before, facts(item.product), !baseline)
      const confirmedLines = differences.filter(fact => fact.bothKnown).map(fact => `${fact.label}: ${fact.before} → ${fact.value}`)
      const oneSidedLines = differences.filter(fact => !fact.bothKnown).map(fact => `${fact.label}: ${fact.before} → ${fact.value}`)
      const ingredients = ingredientLines(item, !baseline)
      const conditions = isReference ? ingredients : [...ingredients, ...conditionsByItem[index].filter(value => !commonConditions.includes(value))]
      return <article key={item.product.product_id} data-product-id={item.product.product_id}>
        {item.product.display_image_url ? <ProductThumbnail className="highlight-product-image" src={item.product.display_image_url} /> : null}
        <h3><span>{item.product.brand}{isReference ? ' · 비교 기준' : ''}</span>{item.product.canonical_name}</h3>
        {conditions.length ? <div className="highlight-conditions"><CompactList values={conditions} /></div> : null}
        {confirmedLines.length > 0 ? <><h4 className="highlight-group-title">확인된 차이</h4><CompactList values={confirmedLines} /></> : null}
        {oneSidedLines.length > 0 ? <><h4 className="highlight-group-title">한쪽 자료만 확인된 항목</h4><CompactList values={oneSidedLines} /></> : null}
        {!isReference && !differences.length ? <p>확인된 기본 표기에서 기준 제품과의 차이를 찾지 못했습니다.</p> : null}
        <div className="highlight-product-actions">{onDetail ? <button type="button" data-compare-detail={item.product.product_id} onClick={() => onDetail(item.product.product_id)}>상세 보기</button> : null}{onRemove ? <button type="button" onClick={() => onRemove(item.product.product_id)}>비교에서 제거</button> : null}</div>
      </article>
    })}</div>}
    {baseline ? null : common}
  </section>
}
