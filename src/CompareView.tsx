import { variantSaleLabel } from './package-evidence'
import PublicLinkCopy from './PublicLinkCopy'
import { IngredientCompositionValue } from './IngredientComposition'
import { ingredientAvoidanceWording, ingredientDisclosureReading, ingredientDisclosureSummary, ingredientSourceScope, ingredientWordingExamples } from './ingredient-disclosure'
import { CatalogIngredientNotice, useCatalogIngredients, type CatalogIngredientLoad } from './catalog-ingredients'
import { Fragment, useEffect, useLayoutEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import type { SwitchDetailNavigation } from './ProductDetail'
import ProductDetailRoute from './ProductDetailRoute'
import { energyReferenceNote, nutritionInterpretationNote } from './nutrition-reading'
import {
  fetchCompareIngredients,
  fetchCompareNutrition,
  fetchProductVariants,
  type AdditionalNutrient,
  type CatalogProduct,
  type CompareIngredients,
  type CompareNutrition,
  type ProductVariant,
} from './api'
import type { CompareTab, DetailTab } from './navigation-state'
import ComparisonHighlights, { highlightEnergy, type HighlightFact } from './ComparisonHighlights'
import { DecisionPurposeSummary } from './DecisionPurpose'
import type { DecisionPurpose } from './journey-records'
import { hasRepresentativePackageOnly, INGREDIENT_AVOID_LABELS } from './search'

export type CompareIngredientReason = { label: string; summary: string }

export type CompareItem = {
  product: CatalogProduct
  confirmedMatches?: string[]
  brandMatched?: boolean
  keepMatches?: string[]
  changeMatches?: string[]
  conditionDifferences?: string[]
  unknowns?: string[]
  ingredientConflicts?: string[]
  ingredientReviewedNotFound?: string[]
  ingredientInsufficient?: string[]
  ingredientReasons?: CompareIngredientReason[]
}

type CompareRowTone = 'metric' | 'context'
type OverviewField = 'feedType' | 'lifeStage' | 'targets' | 'features' | 'recipeFamilies' | 'recipeDetails' | 'grainFree' | 'packages' | 'country'
const TABS: Array<[CompareTab, string]> = [['overview', '개요'], ['nutrition', '영양'], ['ingredients', '원재료']]
const LIFE_STAGE_LABELS: Record<string, string> = {
  kitten: '키튼', adult: '성묘', senior: '시니어', all_life_stages: '전연령',
  gestation_lactation_and_kitten: '임신·수유·키튼',
}
const TARGET_LABELS: Record<string, string> = { indoor: '실내묘', sterilized: '중성화묘' }
const FEATURE_LABELS: Record<string, string> = {
  weight_management: '체중 관리', stool: '변 상태', hairball: '헤어볼', digestive: '소화',
  urinary: '요로', skin_coat: '피부·피모', dental: '덴탈',
}
const RECIPE_LABELS: Record<string, string> = {
  carp: '잉어', crab: '게', duck_liver: '오리 간', pollock: '폴락', rockfish: '볼락류', sole: '가자미류(Sole)', squid: '오징어',
  eel: '장어', possum: '주머니쥐', veal: '송아지', beef_heart: '소 심장', lamb_heart: '양 심장', scallop: '가리비',
  poultry: '가금류', poultry_unspecified: '가금류(종류 미상)', meat: '육류', fish: '생선', chicken: '닭',
  duck: '오리', turkey: '칠면조', goose: '거위', quail: '메추리', beef: '소', lamb: '양', goat: '염소',
  boar: '멧돼지', rabbit: '토끼', salmon: '연어', tuna: '참치', herring: '청어', mackerel: '고등어',
  trout: '송어', cod: '대구', sardine: '정어리', anchovy: '멸치', menhaden: '멘헤이든', whitefish: '흰살생선',
  pork: '돼지', venison: '사슴', egg: '계란', beef_liver: '소 간', bonito: '보니토(Bonito)', bream: '도미류(Bream)',
  cheese: '치즈', chicken_liver: '닭 간', coconut_oil: '코코넛오일', green_mussel: '초록홍합', haddock: '해덕대구',
  hoki: '호키', kahawai: 'Kahawai', mussel: '홍합류', mutton: '양고기(Mutton)', pheasant: '꿩',
  poultry_hearts: '가금류 심장', poultry_liver: '가금류 간', pumpkin: '호박', rice: '쌀', rooster: '수탉',
  sea_bass: '농어류(Sea bass)', sea_bream: '도미류(Sea bream)', shirasu: '치어(Shirasu)', shrimp: '새우',
  skipjack_tuna: '가다랑어(Skipjack tuna)', southern_blue_whiting: '남방청대구', tuna_roe: '참치알', wallaby: '왈라비',
  wild_boar: '야생 멧돼지',
}
const ADDITIONAL_NUTRIENT_LABELS: Record<string, string> = { calcium: '칼슘', phosphorus: '인', magnesium: '마그네슘', taurine: '타우린' }
const BASIS_NUTRIENT_LABELS: Record<string, string> = { protein: '단백질', fat: '지방', fiber: '조섬유', moisture: '수분', ash: '조회분' }
const SUPPLEMENTAL_NUTRITION_LABELS: Record<string, string> = {
  energy: '열량', protein: '조단백질', fat: '조지방', fiber: '조섬유', moisture: '수분', ash: '조회분', additional_nutrients: '추가 영양성분',
}
const ADDITIONAL_NUTRIENT_ORDER = ['calcium', 'phosphorus', 'magnesium', 'taurine']
const countryNames = new Intl.DisplayNames(['ko'], { type: 'region' })

function labels(values: string[], map: Record<string, string>) {
  if (!values.length) return '—'
  return values.map((value) => map[value] ?? value.replaceAll('_', ' ')).join(' · ')
}
function formatNumber(value: number | null | undefined, suffix: string, qualifier?: string | null) {
  if (value == null) return '미확인'
  const q = qualifier === 'min' ? ' 이상' : qualifier === 'max' ? ' 이하' : qualifier === 'typical' ? ' 평균값' : qualifier && qualifier !== 'reported' && qualifier !== 'exact' ? ` ${qualifier}` : ''
  return `${Number(value).toLocaleString('ko-KR')}${suffix}${q}`
}
function formatWeight(value: number | null | undefined) {
  if (value == null) return null
  return value >= 1000 ? `${Number((value / 1000).toFixed(3)).toLocaleString('ko-KR')} kg` : `${Number(value).toLocaleString('ko-KR')} g`
}
function representativePackageLabel(product: CatalogProduct) {
  const packageLabels = product.available_package_labels ?? []
  if (packageLabels.length) return packageLabels.join(' · ')
  const size = product.representative_package_size_text ?? '판매 규격 미확인'
  const units = product.representative_units_per_sale ?? null
  const total = formatWeight(product.representative_sale_total_weight_g)
  const value = units && units > 1 ? `${size} × ${units}${total ? ` · 총 ${total}` : ''}` : size
  return hasRepresentativePackageOnly(product) ? `${value} (대표 규격)` : value
}
function overviewValue(product: CatalogProduct, field: OverviewField): ReactNode {
  if (field === 'feedType') return product.feed_type ?? '미확인'
  if (field === 'lifeStage') return product.life_stage ? LIFE_STAGE_LABELS[product.life_stage] ?? product.life_stage : '미확인'
  if (field === 'targets') return labels(product.official_targets, TARGET_LABELS)
  if (field === 'features') return labels(product.features, FEATURE_LABELS)
  if (field === 'recipeFamilies') return labels(product.recipe_families, RECIPE_LABELS)
  if (field === 'recipeDetails') return labels(product.recipe_details, RECIPE_LABELS)
  if (field === 'grainFree') return product.official_recipe_traits.includes('grain_free') ? '확인됨' : '공식 표기 미확인'
  if (field === 'packages') return representativePackageLabel(product)
  const countries = product.manufacturing_country_codes.map((code) => countryNames.of(code) ?? code).join(' · ') || '미확인'
  return product.manufacturing_has_variant_scope && product.manufacturing_country_codes.length ? `${countries} · 포장별 자료 포함` : countries
}
function additionalNutrient(row: CompareNutrition | undefined, key: string) { return (row?.additional_nutrients ?? []).find((item) => item.nutrient_key === key) }
function additionalNutrientLabel(key: string, rows: CompareNutrition[]) {
  const raw = rows.flatMap((row) => row.additional_nutrients ?? []).find((item) => item.nutrient_key === key)?.raw_name
  return ADDITIONAL_NUTRIENT_LABELS[key] ?? raw ?? key.replaceAll('_', ' ')
}
function formatAdditionalNutrient(value: AdditionalNutrient | undefined) {
  if (!value || value.amount == null) return '—'
  const unit = value.unit ?? ''
  return formatNumber(value.amount, unit === '%' ? '%' : unit ? ` ${unit}` : '', value.qualifier)
}
function selectedEnergy(detail: CompareNutrition | undefined | null) {
  if (!detail) return null
  if (detail.kcal_per_kg != null) {
    const amount = detail.kcal_per_kg / 10
    return {amount, comparable: formatNumber(amount, ' kcal/100g'), provided: formatNumber(detail.kcal_per_kg, ' kcal/kg')}
  }
  if (detail.kcal_per_100g != null) {
    const amount = detail.kcal_per_100g
    const provided = formatNumber(amount, ' kcal/100g')
    return {amount, comparable: provided, provided}
  }
  return null
}
function nutritionMetricNote(detail: CompareNutrition | null | undefined, field: CurrentNutritionEvidenceField) {
  return field === 'energy' && selectedEnergy(detail) ? energyReferenceNote(detail) : nutritionInterpretationNote(detail, field)
}
function graphEnergy(detail: CompareNutrition | null | undefined) {
  const selected = selectedEnergy(detail)
  return selected && Number.isFinite(selected.amount) && selected.amount >= 0 && !nutritionMetricNote(detail, 'energy') ? selected : null
}
function comparableEnergy(detail: CompareNutrition | undefined | null) {
  return selectedEnergy(detail)?.comparable ?? '미확인'
}
function CurrentEnergyDifference({ current, candidate }: { current: CompareNutrition | undefined | null; candidate: CompareNutrition | undefined }) {
  if (nutritionInterpretationNote(current, 'energy') || nutritionInterpretationNote(candidate, 'energy')) return null
  const baseline = highlightEnergy(current)
  const next = highlightEnergy(candidate)
  if (baseline == null || next == null || !Number.isFinite(baseline) || !Number.isFinite(next) || baseline < 0 || next < 0) return null
  const difference = Number((next - baseline).toFixed(3))
  return <small className="compare-energy-difference">{difference === 0 ? '100g당 표기 열량이 같아요' : <>표시된 값 기준<br />100g당 {formatNumber(Math.abs(difference), ' kcal')} {difference > 0 ? '높음' : '낮음'}</>}</small>
}
function sharedEnergyScale(details: Array<CompareNutrition | undefined | null>) {
  const amounts = details.map(detail => graphEnergy(detail)?.amount).filter((amount): amount is number => amount != null)
  if (!amounts.length) return null
  return Math.max(100, Math.ceil(Math.max(...amounts) / 100) * 100)
}
function EnergyComparisonValue({ detail, scale, text, showGraph }: { detail: CompareNutrition | undefined | null; scale: number | null; text: string; showGraph: boolean }) {
  const selected = showGraph ? graphEnergy(detail) : null
  if (!selected || scale == null) return <span className="compare-energy-number">{text}</span>
  const width = Math.max(0, Math.min(100, (selected.amount / scale) * 100))
  return <span className="compare-energy-value">
    <span className="compare-energy-bar" role="img" aria-label={`0부터 ${scale} kcal/100g 축에서 ${selected.comparable}`}>
      <span style={{ width: `${width}%` }} />
    </span>
    <span className="compare-energy-axis" aria-hidden="true"><span>0</span><span>{scale}</span></span>
    <span className="compare-energy-number">{text}</span>
  </span>
}
function hasNutritionGuarantees(details: Array<CompareNutrition | undefined | null>) {
  return details.some((row) => row && (
    ['protein', 'fat', 'fiber', 'moisture', 'ash'].some((key) => {
      const amount = row[(key + '_pct') as keyof CompareNutrition]
      const qualifier = row[(key + '_qualifier') as keyof CompareNutrition]
      return amount != null && (qualifier === 'min' || qualifier === 'max')
    }) || (row.additional_nutrients ?? []).some((item) => item.amount != null && (item.qualifier === 'min' || item.qualifier === 'max'))
  ))
}
function NutritionReadingTools({ showEnergyGraph, onToggleEnergyGraph, details }: {
  showEnergyGraph: boolean; onToggleEnergyGraph: () => void; details: Array<CompareNutrition | undefined | null>
}) {
  const hasGraph = details.some(row => graphEnergy(row) != null)
  return <div className="compare-nutrition-tools">
    <button type="button" aria-pressed={showEnergyGraph && hasGraph} disabled={!hasGraph} onClick={onToggleEnergyGraph}>열량 그래프<span className="compare-graph-state" aria-hidden="true">{showEnergyGraph && hasGraph ? '켬' : '끔'}</span></button>
    {hasNutritionGuarantees(details) ? <details>
      <summary>이상·이하 읽는 법</summary>
      <p>‘이상’은 최소값, ‘이하’는 최대값입니다. 표기값만으로 실제 함량 차이를 알 수는 없습니다.</p>
    </details> : null}
  </div>
}

function basisSpecificNutrient(row: CompareNutrition | undefined | null, key: string) {
  return (row?.basis_specific_nutrition_values ?? []).find((item) => item.nutrient_key === key && item.amount != null)
}
function formatStandardNutrient(row: CompareNutrition | undefined, key: string, value: number | null | undefined, qualifier?: string | null) {
  if (value != null) return formatNumber(value, '%', qualifier)
  return '—'
}
function hasStandardNutrient(rows: Array<CompareNutrition | undefined | null>, key: string) {
  return rows.some(row => row?.[(key + '_pct') as keyof CompareNutrition] != null)
}
function basisNutritionGroups(rows: Array<CompareNutrition | undefined | null>) {
  const groups = new Map<string, Set<string>>()
  for (const row of rows) for (const value of row?.basis_specific_nutrition_values ?? []) {
    if (value.amount == null) continue
    const basis = row?.basis_specific_nutrition_basis ?? 'unspecified'
    if (!groups.has(basis)) groups.set(basis, new Set())
    groups.get(basis)!.add(value.nutrient_key)
  }
  return [...groups].map(([basis, keys]) => ({ basis, keys: [...keys] }))
}
function basisNutritionTitle(basis: string) {
  return basis === 'dry_matter' ? '수분을 제외한 영양성분' : `${basis.replaceAll('_', ' ')} 기준 영양성분`
}
function basisNutritionValue(row: CompareNutrition | null | undefined, basis: string, key: string) {
  if ((row?.basis_specific_nutrition_basis ?? 'unspecified') !== basis) return '—'
  const value = basisSpecificNutrient(row, key)
  return value ? formatAdditionalNutrient(value) : '—'
}
function detailContext(detail: CompareNutrition | CompareIngredients | undefined, variants: ProductVariant[] = [], failed = false, loading = false) {
  if (!detail) return '확인값 없음'
  const market = detail.market_code === 'KR' ? '한국 판매 제품 자료' : detail.market_code ? `${countryNames.of(detail.market_code) ?? detail.market_code} 제품 자료` : ''
  let scope = detail.observation_scope === 'product' ? '제품 자료' : '자료 범위 미확인'
  if (detail.observation_scope === 'variant') {
    const variant = detail.variant_id ? variants.find((item) => item.variant_id === detail.variant_id) ?? null : null
    const size = variantSaleLabel(variant)
    scope = size ? `${size} 제품에서 확인` : loading ? '포장 용량 확인 중' : failed ? '포장 용량 조회 실패' : '확인한 포장 용량 정보 없음'
  } else if (detail.observation_scope === 'formula') {
    scope = detail.is_current_resolved_formula ? '같은 배합으로 확인된 제품 자료' : '한국 판매 제품과 배합이 같은지 확인되지 않은 자료'
  }
  return [market, scope].filter(Boolean).join(' · ')
}
function nutritionSupplementalFields(detail: CompareNutrition | undefined | null) {
  return detail?.supplemental_nutrition_fields ?? []
}
function nutritionScopeSummary(detail: CompareNutrition | undefined, variants: ProductVariant[] = [], failed = false, loading = false) {
  const context = detailContext(detail, variants, failed, loading)
  return nutritionSupplementalFields(detail).length ? `${context} · 보완 자료 포함` : context
}
function ingredientDetailContext(detail: CompareIngredients | undefined, variants: ProductVariant[] = [], failed = false, loading = false) {
  const context = detailContext(detail, variants, failed, loading)
  const hasSupplemental = Boolean(detail?.supplemental_full_raw_text?.trim() || detail?.supplemental_full_ingredient_names?.length)
  if (!hasSupplemental) return context
  return `${context} · ${detail?.supplemental_is_current_resolved_formula ? '현재 확인 배합 전체 목록 보완' : '별도 참고 전체 목록'}`
}
const PACKAGE_INGREDIENT_REFERENCE = '참고용 원료표 · 포장 확인 필요'

function IngredientReadingSummary({ row, packageReference = false, shownPhrases = [] }: { row?: CompareIngredients | null; packageReference?: boolean; shownPhrases?: string[] }) {
  const scope = ingredientSourceScope(row)
  const reading = ingredientDisclosureReading(row)
  const examples = reading.details.length
    ? reading.details.filter(detail => !shownPhrases.includes(detail.phrase)).map(detail => `${detail.phrase} — ${detail.note}`)
    : ingredientWordingExamples(row)
  const summary = reading.listLabel === '전체 원료표 확인'
    ? examples.slice(0, 2).join(' · ') || '—'
    : ingredientDisclosureSummary(row)
  return <span className="compare-ingredient-reading">
    <span>{summary}</span>
    {packageReference || (row && scope.needsCheck) ? <span className="ingredient-source-scope">자료 범위 · {packageReference ? PACKAGE_INGREDIENT_REFERENCE : scope.label}</span> : null}
  </span>
}
function hasOverviewListValue(product: CatalogProduct, field: 'targets' | 'features') {
  return field === 'targets' ? product.official_targets.length > 0 : product.features.length > 0
}
function CompareDisclosure({ children, label = '추가 정보 보기', className = '' }: { children: ReactNode; label?: string; className?: string }) {
  return <details className={`compare-disclosure${className ? ` ${className}` : ''}`}><summary>{label}</summary><div className="compare-disclosure-content">{children}</div></details>
}
function NutritionScope({ detail, variants = [], failed = false, loading = false }: { detail: CompareNutrition | undefined; variants?: ProductVariant[]; failed?: boolean; loading?: boolean }) {
  if (!detail) return <span className="compare-muted">확인값 없음</span>
  const fields = nutritionSupplementalFields(detail)
  const fieldLabels = fields.map((field) => SUPPLEMENTAL_NUTRITION_LABELS[field] ?? field.replaceAll('_', ' ')).join(' · ')
  const providedEnergy = selectedEnergy(detail)?.provided ?? null
  return <div className="compare-scope-summary">
    <CompareDisclosure label="원래 표기 보기" className="compare-evidence-disclosure">
      <div className="compare-evidence-details">
        <p><span>자료 범위</span><strong>{nutritionScopeSummary(detail, variants, failed, loading)}</strong></p>
        {providedEnergy ? <p><span>원래 열량 표기</span><strong>{providedEnergy}</strong></p> : null}
        {fields.length ? <>
          <p><span>추가 자료로 확인한 항목</span><strong>{fieldLabels}</strong></p>
          <p><span>추가 자료의 적용 범위</span><strong>{detail.supplemental_observation_scope === 'product' ? '제품' : detail.supplemental_observation_scope === 'formula' ? '배합' : detail.supplemental_observation_scope === 'variant' ? '포장' : '미확인'}{detail.supplemental_observation_scope === 'formula' ? detail.supplemental_is_current_resolved_formula ? ' · 현재 판매 배합으로 확인' : ' · 현재 판매 배합과 동일 여부 미확인' : ''}</strong></p>
        </> : null}
      </div>
    </CompareDisclosure>
  </div>
}
function IngredientAvoidanceResult({ product, term, load, source, separateSource = false }: {
  product: CatalogProduct | ProductVariant
  term: string
  load?: CatalogIngredientLoad
  source?: CompareIngredients | null
  separateSource?: boolean
}) {
  const wording = ingredientAvoidanceWording(product, term, source, { compact: true })
  const pending = product.confirmed_present_ingredient_terms == null || product.reviewed_not_found_ingredient_terms == null
  if (wording.state === 'unknown' && pending && load && load.status !== 'loaded') return <div className="compare-ingredient-verdict" data-evidence-state={load.status === 'error' ? 'error' : 'loading'}><strong>{load.status === 'error' ? '원료 확인 정보 조회 실패' : '원료 확인 정보를 불러오는 중'}</strong></div>
  return <div className="compare-ingredient-verdict" data-evidence-state={wording.state}><strong>{separateSource ? wording.sourceStatus ?? wording.summary : wording.summary}</strong></div>
}
function IngredientPairSummary({ products, currentProductId, currentVariantText, onDetail, onRemove, source, avoidance }: {
  products: CatalogProduct[]
  currentProductId?: string
  currentVariantText?: string
  onDetail: (productId: string) => void
  onRemove: (productId: string) => void
  source: (product: CatalogProduct) => ReactNode
  avoidance?: (product: CatalogProduct) => ReactNode
}) {
  const singleProduct = products.length === 1 ? products[0] : undefined
  return <section className="compare-ingredient-pair-summary"
    id={singleProduct ? 'compare-single-product-ingredients' : undefined}
    tabIndex={singleProduct ? -1 : undefined}
    aria-label={singleProduct ? `${singleProduct.brand} ${singleProduct.canonical_name} 원재료` : '두 제품 원재료 비교'}
  >
    <div className="compare-ingredient-pair">
      {products.map((product) => <div key={product.product_id}>
        <MobileProductHead
          role={product.product_id === currentProductId ? '현재 사료 · 기준' : currentProductId ? '후보' : '비교 제품'}
          product={product}
          variantText={product.product_id === currentProductId ? currentVariantText : undefined}
          ingredientVerdict={avoidance?.(product)}
          onDetail={() => onDetail(product.product_id)}
          onRemove={product.product_id === currentProductId ? undefined : () => onRemove(product.product_id)}
        />
        <div className="compare-ingredient-summary-values">
          {product.direct_evidence_ingredient_terms?.length ? <p>{labels(product.direct_evidence_ingredient_terms, RECIPE_LABELS)}</p> : null}
          {product.flavor_associated_ingredient_terms?.length ? <p><small>향미 관련</small>{labels(product.flavor_associated_ingredient_terms, RECIPE_LABELS)}</p> : null}
        </div>
        {source(product)}
      </div>)}
    </div>
  </section>
}

function MobileTwoProductIngredients({ items, terms, load, sourceFor, loading, error, onDetail, onRemove, renderDetails }: {
  items: CompareItem[]
  terms: string[]
  load?: CatalogIngredientLoad
  sourceFor: (product: CatalogProduct) => CompareIngredients | undefined
  loading: boolean
  error: string | null
  onDetail: (id: string) => void
  onRemove: (id: string) => void
  renderDetails: (product: CatalogProduct) => ReactNode
}) {
  const headerId = (item: CompareItem, index: number) => `compare-mobile-two-product-column-${index + 1}-${item.product.product_id}`
  const sourcePhrase = (product: CatalogProduct, term: string) => {
    if (loading || error) return null
    const row = sourceFor(product)
    const wording = ingredientAvoidanceWording(product, term, row, { compact: true })
    const pending = product.confirmed_present_ingredient_terms == null || product.reviewed_not_found_ingredient_terms == null
    if (wording.state === 'unknown' && pending && load && load.status !== 'loaded') return null
    return wording.sourcePhrase ? { phrase: wording.sourcePhrase, label: row?.is_manufacturer_source === true ? '제조사 표기' : '확인한 원료표' } : null
  }
  return <section className="compare-ingredient-pair-summary compare-mobile-aligned-ingredients" aria-label="두 제품 원재료 비교">
    <table className="compare-mobile-two-product-table">
      <caption className="compare-mobile-two-product-visually-hidden">두 제품 원재료 항목별 비교</caption>
      <thead className="compare-mobile-two-product-key">
        <tr>{items.map((item, index) => <th key={item.product.product_id} id={headerId(item, index)} scope="col"><span>{item.product.brand}</span><strong>{item.product.canonical_name}</strong></th>)}</tr>
      </thead>
      {terms.map(term => {
        const phrases = items.map(item => sourcePhrase(item.product, term))
        return <Fragment key={term}>
          <MobileTwoProductOverviewField fieldKey={`ingredient-${term}`} label={`${INGREDIENT_AVOID_LABELS[term] ?? term} 포함 여부`} items={items} render={item => <IngredientAvoidanceResult product={item.product} term={term} load={load} source={loading || error ? undefined : sourceFor(item.product)} separateSource />} />
          {phrases.some(Boolean) ? <MobileTwoProductOverviewField fieldKey={`ingredient-source-${term}`} label="관련 원료 원문" items={items} render={item => {
            const value = sourcePhrase(item.product, term)
            return value ? <div className="compare-aligned-ingredient-source"><small>{value.label}</small><span>{value.phrase}</span></div> : '—'
          }} /> : null}
        </Fragment>
      })}
      <MobileTwoProductOverviewField fieldKey="ingredient-packages" label="판매 규격" items={items} render={item => representativePackageLabel(item.product)} />
      <tbody><tr>{items.map((item, index) => <td className="compare-mobile-two-product-value" key={item.product.product_id} headers={headerId(item, index)}>{renderDetails(item.product)}</td>)}</tr></tbody>
      <tfoot className="compare-mobile-two-product-ingredient-actions">
        <tr>{items.map((item, index) => <td key={item.product.product_id} headers={headerId(item, index)}><div className="compare-mobile-two-product-actions"><button type="button" aria-label={`${item.product.brand} ${item.product.canonical_name} 상세 보기`} data-compare-detail={item.product.product_id} onClick={() => onDetail(item.product.product_id)}>상세 보기</button><button type="button" aria-label={`${item.product.brand} ${item.product.canonical_name} 비교에서 제거`} onClick={() => onRemove(item.product.product_id)}>제거</button></div></td>)}</tr>
      </tfoot>
    </table>
  </section>
}

function IngredientSourceDisclosure({ row, context }: { row: CompareIngredients | undefined; context: string }) {
  if (!row) return <span className="compare-muted">확인된 목록 없음</span>
  const primaryRaw = row.raw_text?.trim()
  const supplementalRaw = row.supplemental_full_raw_text?.trim()
  const primaryText = primaryRaw || row.ingredient_names.join(', ')
  const supplementalText = supplementalRaw || row.supplemental_full_ingredient_names?.join(', ')
  const namesOnlyLabel = '원료명 목록 (원문 미확인)'
  const supplementalMarket = row.supplemental_market_code
  const supplementalScope = ingredientSourceScope({
    market_code: supplementalMarket,
    observation_scope: row.supplemental_observation_scope ?? undefined,
    is_current_resolved_formula: row.supplemental_is_current_resolved_formula,
  })
  const supplementalScopeLabel = row.supplemental_observation_scope === 'variant'
    ? '특정 포장 자료 (용량 미확인)'
    : row.supplemental_observation_scope === 'formula' ? '배합 자료'
      : row.supplemental_observation_scope === 'product' ? '제품 자료' : '자료 적용 범위 미확인'
  const supplementalContext = [
    supplementalMarket ? `${countryNames.of(supplementalMarket) ?? supplementalMarket} 자료` : '자료 국가 미확인',
    supplementalScopeLabel,
    supplementalScope.needsCheck ? '한국 판매 제품과 같은 배합인지 미확인' : '',
  ].filter(Boolean).join(' · ')
  if (!primaryText && !supplementalText) return <span className="compare-muted">확인된 목록 없음</span>
  return <CompareDisclosure label={primaryRaw || supplementalRaw ? '출처 원문 보기' : '원료명 목록 보기'} className="compare-evidence-disclosure">
    <p className="compare-muted">{ingredientDisclosureReading(row).listLabel}</p>
    <p className="compare-muted">{context}</p>
    <div className="compare-source-layers">
      {primaryText ? <div><span className="compare-muted">대표 확인 자료 · {primaryRaw ? '출처 원문' : namesOnlyLabel}</span><p className="compare-ingredient-text">{primaryText}</p></div> : null}
      {supplementalText ? <div><span className="compare-muted">{row.supplemental_is_current_resolved_formula ? '현재 확인 배합 전체 목록' : '보조 전체 목록'} · {supplementalRaw ? '출처 원문' : namesOnlyLabel}</span><p className="compare-ingredient-text">{supplementalText}</p><p className="compare-muted">{supplementalContext}</p></div> : null}
    </div>
  </CompareDisclosure>
}

function ProductHead({ item, onRemove, onDetail, roleLabel }: { item: CompareItem; onRemove: () => void; onDetail: () => void; roleLabel?: string }) {
  const product = item.product
  return <div className="compare-product-head">
    <button className="compare-remove" type="button" onClick={onRemove} aria-label={`${product.canonical_name} 비교에서 제거`}>×</button>
    {roleLabel ? <span className="compare-column-role">{roleLabel}</span> : null}
    <div className="compare-product-identity">{product.display_image_url ? <img src={product.display_image_url} alt="" /> : <div className="compare-image-placeholder">이미지 없음</div>}<div className="compare-product-copy"><span>{product.brand}</span><strong>{product.canonical_name}</strong><small>판매 규격 · {representativePackageLabel(product)}</small></div></div>
    <button className="compare-detail-link" type="button" data-compare-detail={product.product_id} onClick={onDetail}>상세 보기 →</button>
  </div>
}
function CurrentProductHead({ product, variantText, evidenceNote }: { product: CatalogProduct; variantText?: string; evidenceNote?: ReactNode }) {
  return <div className="compare-product-head compare-current-product-head">
    <span className="compare-column-role">현재 사료 · 기준</span>
    <div className="compare-product-identity">{product.display_image_url ? <img src={product.display_image_url} alt="" /> : <div className="compare-image-placeholder">이미지 없음</div>}<div className="compare-product-copy"><span>{product.brand}</span><strong>{product.canonical_name}</strong><small>사용 규격 · {variantText || '사용 규격 모름'}</small>{evidenceNote ? <small className="compare-current-nutrition-evidence">{evidenceNote}</small> : null}<small>판매 규격 · {representativePackageLabel(product)}</small></div></div>
  </div>
}
function MobileProductHead({ role, product, variantText, ingredientVerdict, onDetail, onRemove }: {
  role: string
  product: CatalogProduct
  variantText?: string
  ingredientVerdict?: ReactNode
  onDetail?: () => void
  onRemove?: () => void
}) {
  return <div className={`compare-mobile-product-head${onRemove ? ' is-candidate' : ' is-current'}`}>
    <span>{role}</span>
    <small className="compare-mobile-product-brand">{product.brand}</small>
    <strong>{product.canonical_name}</strong>
    {variantText ? <small>사용 규격 · {variantText}</small> : null}
    {ingredientVerdict}
    <small>판매 규격 · {representativePackageLabel(product)}</small>
    {onDetail || onRemove ? <div className="compare-mobile-head-actions">{onDetail ? <button type="button" data-compare-detail={product.product_id} onClick={onDetail}>상세 보기 →</button> : null}{onRemove ? <button type="button" onClick={onRemove}>비교에서 제거</button> : null}</div> : null}
  </div>
}
function hasRelationData(item: CompareItem) {
  return item.brandMatched || [item.confirmedMatches, item.keepMatches, item.changeMatches, item.conditionDifferences, item.unknowns, item.ingredientConflicts, item.ingredientReviewedNotFound, item.ingredientInsufficient].some((values) => values?.length)
}
function RelationSummary({ item }: { item: CompareItem }) {
  const confirmed = [...(item.confirmedMatches ?? []), ...(item.brandMatched ? [`브랜드 · ${item.product.brand}`] : [])]
  const keep = item.keepMatches ?? [], change = item.changeMatches ?? [], differences = item.conditionDifferences ?? [], unknown = item.unknowns ?? [], reviewed = item.ingredientReviewedNotFound ?? [], insufficient = item.ingredientInsufficient ?? []
  if (!hasRelationData(item)) return <span className="compare-muted">비교할 검색 조건 없음</span>
  return <div className="compare-relations">
    {item.ingredientConflicts?.length ? <p className="is-different"><span>피하려는 원료 확인</span><strong>{item.ingredientConflicts.join(' · ')}</strong></p> : null}
    {confirmed.length ? <p className="is-confirmed"><span>확인됨</span><strong>{confirmed.join(' · ')}</strong></p> : null}
    {keep.length ? <p className="is-keep"><span>유지 조건</span><strong>{keep.join(' · ')}</strong></p> : null}
    {change.length ? <p className="is-change"><span>변경 조건</span><strong>{change.join(' · ')}</strong></p> : null}
    {differences.length ? <p className="is-different"><span>제품 표기 다름</span><strong>{differences.map((difference) => <span className="compare-condition-difference" key={difference}>{difference}</span>)}</strong></p> : null}
    {item.ingredientReasons ? item.ingredientReasons.map(({ label, summary }) => <p className="is-unknown" key={label}><strong>{label} 포함 여부 · {summary}</strong></p>) : <>
      {reviewed.length ? <p className="is-reviewed"><span>원료 미확인</span><strong>{reviewed.join(' · ')} · 확인 자료에 표기 없음</strong><small>원료가 없다는 보장은 아닙니다.</small></p> : null}
      {insufficient.length ? <p className="is-unknown"><span>원료 미확인</span><strong>{insufficient.join(' · ')} · 확인 자료 부족</strong></p> : null}
    </>}
    {unknown.length ? <p className="is-unknown"><span>미확인</span><strong>{unknown.join(' · ')}</strong></p> : null}
  </div>
}
function BaselineSummary() {
  return <div className="compare-baseline-summary"><strong>기준 제품</strong></div>
}
function CompareRow({ label, items, render, tone }: { label: string; items: CompareItem[]; render: (item: CompareItem) => ReactNode; tone?: CompareRowTone }) {
  if (items.every((item) => render(item) === '—')) return null
  return <div className={`compare-row${tone ? ` is-${tone}` : ''}`} style={{ '--compare-count': items.length } as CSSProperties}><div className="compare-row-label">{label}</div>{items.map((item) => <div className="compare-cell" key={item.product.product_id}>{render(item)}</div>)}</div>
}
function SwitchOverviewRow({ label, currentProduct, items, currentValue, candidateValue, tone }: { label: string; currentProduct: CatalogProduct; items: CompareItem[]; currentValue: (product: CatalogProduct) => ReactNode; candidateValue: (item: CompareItem) => ReactNode; tone?: CompareRowTone }) {
  if (currentValue(currentProduct) === '—' && items.every((item) => candidateValue(item) === '—')) return null
  return <div className={`compare-row compare-switch-overview-row${tone ? ` is-${tone}` : ''}`} style={{ '--compare-count': items.length + 1 } as CSSProperties}><div className="compare-row-label">{label}</div><div className="compare-cell is-current">{currentValue(currentProduct)}</div>{items.map((item) => <div className="compare-cell" key={item.product.product_id}>{candidateValue(item)}</div>)}</div>
}
function MobileOverviewRow({ label, current, candidate }: { label: string; current: ReactNode; candidate: ReactNode }) {
  if (current === '—' && candidate === '—') return null
  return <div className="compare-mobile-overview-row"><strong className="compare-mobile-row-label">{label}</strong><div className="compare-mobile-pair"><div><span>현재 사료</span><div>{current}</div></div><div><span>후보</span><div>{candidate}</div></div></div></div>
}
function MobileTwoProductOverviewField({ fieldKey, label, items, render, tone }: { fieldKey: string; label: string; items: CompareItem[]; render: (item: CompareItem) => ReactNode; tone?: CompareRowTone }) {
  if (items.every((item) => render(item) === '—')) return null
  const labelId = `compare-mobile-two-row-${fieldKey}`
  return <tbody className={`compare-mobile-two-product-field${tone ? ` is-${tone}` : ''}`}>
    <tr className="compare-mobile-two-product-label-row">
      <th className="compare-mobile-two-product-row-label" id={labelId} colSpan={2} scope="rowgroup">{label}</th>
    </tr>
    <tr className="compare-mobile-two-product-values">
      {items.map((item, index) => {
        const productHeaderId = `compare-mobile-two-product-column-${index + 1}-${item.product.product_id}`
        return <td className="compare-mobile-two-product-value" key={item.product.product_id} headers={`${labelId} ${productHeaderId}`}>{render(item)}</td>
      })}
    </tr>
  </tbody>
}

function MobileTwoProductSection({ title }: { title: string }) {
  return <tbody className="compare-mobile-two-product-section">
    <tr><th colSpan={2} scope="rowgroup">{title}</th></tr>
  </tbody>
}
function MobileSwitchNutritionField({ fieldKey, label, current, candidate, tone }: { fieldKey: string; label: string; current: ReactNode; candidate: ReactNode; tone?: CompareRowTone }) {
  const labelId = `compare-mobile-switch-row-${fieldKey}`
  return <tbody className={`compare-mobile-two-product-field${tone ? ` is-${tone}` : ''}`}>
    <tr className="compare-mobile-two-product-label-row"><th className="compare-mobile-two-product-row-label" id={labelId} colSpan={2} scope="rowgroup">{label}</th></tr>
    <tr className="compare-mobile-two-product-values">
      <td className="compare-mobile-two-product-value is-current" headers={`${labelId} compare-mobile-switch-current`}>{current}</td>
      <td className="compare-mobile-two-product-value is-candidate" headers={`${labelId} compare-mobile-switch-candidate`}>{candidate}</td>
    </tr>
  </tbody>
}

function MobileTwoProductHeads({ items, onDetail, onRemove }: { items: CompareItem[]; onDetail: (productId: string) => void; onRemove: (productId: string) => void }) {
  return <div className="compare-mobile-two-product-heads">
    {items.map((item, index) => {
      const product = item.product
      const nameId = `compare-mobile-two-product-name-${index + 1}-${product.product_id}`
      return <article className="compare-mobile-two-product-head" key={product.product_id} aria-labelledby={nameId}>
        <div className="compare-mobile-two-product-identity">
          {product.display_image_url ? <img src={product.display_image_url} alt="" /> : <div className="compare-image-placeholder">이미지 없음</div>}
          <div className="compare-mobile-two-product-meta">
            <span className="compare-mobile-two-product-slot">제품 {index + 1}</span>
            <span className="compare-mobile-two-product-brand">{product.brand}</span>
          </div>
        </div>
        <strong className="compare-mobile-two-product-name" id={nameId}>{product.canonical_name}</strong>
        <div className="compare-mobile-two-product-actions">
          <button type="button" aria-label={`${product.brand} ${product.canonical_name} 상세 보기`} data-compare-detail={product.product_id} onClick={() => onDetail(product.product_id)}>상세 보기</button>
          <button type="button" aria-label={`${product.brand} ${product.canonical_name} 비교에서 제거`} onClick={() => onRemove(product.product_id)}>제거</button>
        </div>
      </article>
    })}
  </div>
}

function MobileTwoProductOverview({ items, onDetail, onRemove, renderComposition, renderCountry }: { items: CompareItem[]; onDetail: (productId: string) => void; onRemove: (productId: string) => void; renderComposition?: (product: CatalogProduct) => ReactNode; renderCountry: (product: CatalogProduct) => ReactNode }) {
  const collapseTargets = items.length > 0 && items.every((item) => !hasOverviewListValue(item.product, 'targets'))
  const collapseFeatures = items.length > 0 && items.every((item) => !hasOverviewListValue(item.product, 'features'))
  return <div className="compare-mobile-two-product-overview">
    <MobileTwoProductHeads items={items} onDetail={onDetail} onRemove={onRemove} />

    <table className="compare-mobile-two-product-table">
      <caption className="compare-mobile-two-product-visually-hidden">2개 제품 개요 비교</caption>
      <thead className="compare-mobile-two-product-key">
        <tr>
          {items.map((item, index) => {
            const headerId = `compare-mobile-two-product-column-${index + 1}-${item.product.product_id}`
            return <th key={item.product.product_id} id={headerId} scope="col">
              <span>제품 {index + 1}</span>
              <strong>{item.product.canonical_name}</strong>
              <span className="compare-mobile-two-product-visually-hidden">{item.product.brand}</span>
            </th>
          })}
        </tr>
      </thead>

      {items.some(hasRelationData) ? <>
        <MobileTwoProductOverviewField fieldKey="relation" label="선택한 조건과 비교" items={items} render={(item) => <RelationSummary item={item} />} />
      </> : null}

      <MobileTwoProductSection title="제품 기본 정보" />
      <MobileTwoProductOverviewField fieldKey="feed-type" label="사료 형태" items={items} render={(item) => overviewValue(item.product, 'feedType')} />
      <MobileTwoProductOverviewField fieldKey="life-stage" label="대상 연령" items={items} render={(item) => overviewValue(item.product, 'lifeStage')} />
      {!collapseTargets ? <MobileTwoProductOverviewField fieldKey="targets" label="제품 표기 대상" items={items} render={(item) => overviewValue(item.product, 'targets')} /> : null}
      {!collapseFeatures ? <MobileTwoProductOverviewField fieldKey="features" label="제품 특징" items={items} render={(item) => overviewValue(item.product, 'features')} /> : null}

      <MobileTwoProductSection title="레시피 · 판매 정보" />
      <MobileTwoProductOverviewField fieldKey="recipe-families" label="레시피 종류" items={items} render={(item) => overviewValue(item.product, 'recipeFamilies')} />
      {items.some(item => item.product.recipe_details.length) ? <MobileTwoProductOverviewField fieldKey="recipe-details" label="주요 레시피" items={items} render={(item) => overviewValue(item.product, 'recipeDetails')} /> : null}
      {renderComposition ? <MobileTwoProductOverviewField fieldKey="ingredient-composition" label="원료 구성" items={items} render={(item) => renderComposition(item.product)} /> : null}
      <MobileTwoProductOverviewField fieldKey="grain-free" label="Grain-Free 표기" items={items} render={(item) => overviewValue(item.product, 'grainFree')} />
      <MobileTwoProductOverviewField fieldKey="packages" label="판매 규격" items={items} render={(item) => overviewValue(item.product, 'packages')} />
      <MobileTwoProductOverviewField fieldKey="country" label="제조국" items={items} render={(item) => renderCountry(item.product)} />
    </table>
  </div>
}
function MobileTwoProductNutrition({
  items,
  nutrition,
  nutritionByProduct,
  additionalNutrientKeys,
  variantsByProduct,
  variantLookupFailures,
  variantsLoading,
  hasBasisSpecificNutrition,
  showEnergyGraph,
  onDetail,
  onRemove,
}: {
  items: CompareItem[]
  nutrition: CompareNutrition[]
  nutritionByProduct: Map<string, CompareNutrition>
  additionalNutrientKeys: string[]
  variantsByProduct: Record<string, ProductVariant[]>
  variantLookupFailures: string[]
  variantsLoading: boolean
  hasBasisSpecificNutrition: boolean
  showEnergyGraph: boolean
  onDetail: (productId: string) => void
  onRemove: (productId: string) => void
}) {
  const energyScale = sharedEnergyScale(items.map((item) => nutritionByProduct.get(item.product.product_id)))
  return <div className="compare-mobile-two-product-nutrition">
    <table className="compare-mobile-two-product-table compare-mobile-two-product-nutrition-table">
      <caption className="compare-mobile-two-product-visually-hidden">2개 제품 영양 비교</caption>
      <thead className="compare-mobile-two-product-key">
        <tr className="compare-nutrition-photos">
          {items.map((item, index) => <td key={item.product.product_id} headers={`compare-mobile-two-product-column-${index + 1}-${item.product.product_id}`}>
            {item.product.display_image_url ? <img src={item.product.display_image_url} alt="" /> : <div className="compare-image-placeholder">이미지 없음</div>}
          </td>)}
        </tr>
        <tr>
          {items.map((item, index) => {
            const headerId = `compare-mobile-two-product-column-${index + 1}-${item.product.product_id}`
            return <th key={item.product.product_id} id={headerId} scope="col">
              <span className="compare-mobile-two-product-key-brand">{item.product.brand}</span>
              <strong>{item.product.canonical_name}</strong>
            </th>
          })}
        </tr>
        <tr className="compare-nutrition-actions">
          {items.map((item, index) => <td key={item.product.product_id} headers={`compare-mobile-two-product-column-${index + 1}-${item.product.product_id}`}>
            <div className="compare-mobile-two-product-actions">
              <button type="button" aria-label={`${item.product.brand} ${item.product.canonical_name} 상세 보기`} data-compare-detail={item.product.product_id} onClick={() => onDetail(item.product.product_id)}>상세 보기</button>
              <button type="button" aria-label={`${item.product.brand} ${item.product.canonical_name} 비교에서 제거`} onClick={() => onRemove(item.product.product_id)}>제거</button>
            </div>
          </td>)}
        </tr>
      </thead>

      <MobileTwoProductSection title="영양 성분" />
      <MobileTwoProductOverviewField fieldKey="nutrition-energy" label="열량" items={items} tone="metric" render={(item) => {
        const row = nutritionByProduct.get(item.product.product_id)
        if (!row) return '미확인'
        return <NutritionValue detail={row} field="energy"><EnergyComparisonValue showGraph={showEnergyGraph} detail={row} scale={energyScale} text={comparableEnergy(row)} /></NutritionValue>
      }} />
      {hasStandardNutrient(nutrition, 'protein') ? <MobileTwoProductOverviewField fieldKey="nutrition-protein" label="조단백질" items={items} tone="metric" render={(item) => {
        const row = nutritionByProduct.get(item.product.product_id)
        return <NutritionValue detail={row} field="protein">{formatStandardNutrient(row, 'protein', row?.protein_pct, row?.protein_qualifier)}</NutritionValue>
      }} /> : null}
      {hasStandardNutrient(nutrition, 'fat') ? <MobileTwoProductOverviewField fieldKey="nutrition-fat" label="조지방" items={items} tone="metric" render={(item) => {
        const row = nutritionByProduct.get(item.product.product_id)
        return <NutritionValue detail={row} field="fat">{formatStandardNutrient(row, 'fat', row?.fat_pct, row?.fat_qualifier)}</NutritionValue>
      }} /> : null}
      {hasStandardNutrient(nutrition, 'fiber') ? <MobileTwoProductOverviewField fieldKey="nutrition-fiber" label="조섬유" items={items} tone="metric" render={(item) => {
        const row = nutritionByProduct.get(item.product.product_id)
        return <NutritionValue detail={row} field="fiber">{formatStandardNutrient(row, 'fiber', row?.fiber_pct, row?.fiber_qualifier)}</NutritionValue>
      }} /> : null}
      {hasStandardNutrient(nutrition, 'moisture') ? <MobileTwoProductOverviewField fieldKey="nutrition-moisture" label="수분" items={items} tone="metric" render={(item) => {
        const row = nutritionByProduct.get(item.product.product_id)
        return <NutritionValue detail={row} field="moisture">{formatStandardNutrient(row, 'moisture', row?.moisture_pct, row?.moisture_qualifier)}</NutritionValue>
      }} /> : null}
      {hasStandardNutrient(nutrition, 'ash') ? <MobileTwoProductOverviewField fieldKey="nutrition-ash" label="조회분" items={items} tone="metric" render={(item) => {
        const row = nutritionByProduct.get(item.product.product_id)
        return <NutritionValue detail={row} field="ash">{formatStandardNutrient(row, 'ash', row?.ash_pct, row?.ash_qualifier)}</NutritionValue>
      }} /> : null}
      {additionalNutrientKeys.map((key) => <MobileTwoProductOverviewField key={key} fieldKey={`nutrition-additional-${key}`} label={additionalNutrientLabel(key, nutrition)} items={items} tone="metric" render={(item) => <NutritionValue detail={nutritionByProduct.get(item.product.product_id)} field="additional_nutrients">{formatAdditionalNutrient(additionalNutrient(nutritionByProduct.get(item.product.product_id), key))}</NutritionValue>} />)}

      {hasBasisSpecificNutrition ? basisNutritionGroups(nutrition).map(({ basis, keys }) => <Fragment key={basis}>
        <MobileTwoProductSection title={basisNutritionTitle(basis)} />
        {keys.map(key => <MobileTwoProductOverviewField key={key} fieldKey={`nutrition-basis-${basis}-${key}`} label={BASIS_NUTRIENT_LABELS[key] ?? key} items={items} tone="metric" render={item => basisNutritionValue(nutritionByProduct.get(item.product.product_id), basis, key)} />)}
      </Fragment>) : null}
      <MobileTwoProductOverviewField fieldKey="nutrition-scope" label="원래 표기·자료" items={items} tone="context" render={(item) => <NutritionScope detail={nutritionByProduct.get(item.product.product_id)} variants={variantsByProduct[item.product.product_id]} failed={variantLookupFailures.includes(item.product.product_id)} loading={variantsLoading} />} />
    </table>
  </div>
}

function NutritionValue({ detail, field, children }: { detail: CompareNutrition | undefined; field: CurrentNutritionEvidenceField; children: ReactNode }) {
  const note = nutritionMetricNote(detail, field)
  return note ? <div className="compare-nutrition-metric"><span>{children}</span><small className="compare-nutrition-exception">{note}</small></div> : <>{children}</>
}
function NutritionIdentity({ products, hasCurrent = false }: { products: CatalogProduct[]; hasCurrent?: boolean }) {
  return <div className="compare-nutrition-key compare-row" style={{ '--compare-count': products.length } as CSSProperties}>
    <div className="compare-row-label">영양 비교</div>
    {products.map((product, index) => <div className="compare-cell" key={product.product_id}>
      {hasCurrent ? <small>{index === 0 ? '현재 사료' : '후보'}</small> : null}
      <span>{product.brand}</span><strong>{product.canonical_name}</strong>
    </div>)}
  </div>
}
function currentUsePackageLabel(currentVariantId: string | null | undefined, currentVariantText?: string) {
  if (!currentVariantId) return currentVariantText === '사용 규격 모름' ? '사용 규격 · 모름' : '사용 규격 · 미선택'
  return `사용 규격 · ${currentVariantText || '확인 중'}`
}
type CurrentNutritionEvidenceField = 'energy' | 'protein' | 'fat' | 'fiber' | 'moisture' | 'ash' | 'additional_nutrients'
function currentNutritionMetricEvidence(
  detail: CompareNutrition | null,
  variants: ProductVariant[],
  currentVariantId: string | null | undefined,
  variantFailed: boolean,
  variantLoading: boolean,
  field: CurrentNutritionEvidenceField,
) {
  const note = nutritionMetricNote(detail, field)
  if (note) return note
  if (!detail || nutritionSupplementalFields(detail).includes(field)) return null
  if (detail.observation_scope !== 'variant' || !currentVariantId || !detail.variant_id || currentVariantId === detail.variant_id) return null
  const evidenceVariant = variants.find((variant) => variant.variant_id === detail.variant_id) ?? null
  const evidenceSize = variantSaleLabel(evidenceVariant)
  if (evidenceSize) return `이 값은 ${evidenceSize} 포장에서 확인`
  if (variantLoading) return '이 값은 사용 규격과 다른 포장에서 확인 · 포장 용량 확인 중'
  if (variantFailed) return '이 값은 사용 규격과 다른 포장에서 확인 · 포장 용량 조회 실패'
  return '이 값은 사용 규격과 다른 포장에서 확인'
}
function CurrentNutritionMetric({ value, detail, variants, currentVariantId, variantFailed, variantLoading, evidenceField }: {
  value: ReactNode
  detail: CompareNutrition | null
  variants: ProductVariant[]
  currentVariantId?: string | null
  variantFailed: boolean
  variantLoading: boolean
  evidenceField: CurrentNutritionEvidenceField
}) {
  const evidence = currentNutritionMetricEvidence(detail, variants, currentVariantId, variantFailed, variantLoading, evidenceField)
  return <div className="compare-current-nutrition-metric"><span>{value}</span>{evidence ? <small>{evidence}</small> : null}</div>
}
function nutritionLoadValue(row: CompareNutrition | undefined | null, loading: boolean, error: string | null, render: (detail: CompareNutrition) => ReactNode, emptyLabel: string) {
  if (loading) return '조회 중'
  if (error) return '조회 실패'
  if (!row) return emptyLabel
  return render(row)
}
function CompareSection({ title, note }: { title: string; note?: string }) { return <div className="compare-section-row"><strong>{title}</strong>{note ? <span>{note}</span> : null}</div> }
function AppliedCriteriaSummary({ labels }: { labels: string[] }) {
  return <div className="compare-applied-criteria" aria-label="현재 적용한 조건"><strong>적용 조건</strong><div>{labels.map((label) => <span key={label}>{label}</span>)}</div></div>
}

export default function CompareView({ ingredientConditionsPending = false, ingredientLoad, ingredientAvoidTerms = [], items, criteriaLabels = [], decisionPurpose, sourceViewLabel, currentProduct, currentVariantId, currentVariantText, onClose, onRemove, initialTab = 'overview', onTabChange, detailProductId: controlledDetailProductId, initialPairIds, detailTab = 'overview', onDetailOpen, onDetailClose, onDetailTabChange, switchDetailNavigation, requestedCandidateId, onCandidateChange, detailContext, reviewActions, reviewSummary, reviewShortcut, onDisplayedCandidates, mobileOverviewRef, generalHeadingRef, catalogPackages, energyCriteriaLoad }: {
  decisionPurpose?: DecisionPurpose
  sourceViewLabel?: string
  requestedCandidateId?: string | null
  onCandidateChange?: (productId: string) => void
  detailContext?: (product: CatalogProduct, selectTab: (tab: DetailTab) => void) => ReactNode
  items: CompareItem[]
  reviewActions?: (product: CatalogProduct) => ReactNode
  reviewSummary?: ReactNode
  reviewShortcut?: ReactNode
  onDisplayedCandidates?: (ids: string[]) => void
  mobileOverviewRef?: (overview: HTMLDivElement | null) => void
  generalHeadingRef?: (heading: HTMLHeadingElement | null) => void
  catalogPackages?: { status: 'loading' | 'loaded' | 'error'; onRetry: () => void }
  energyCriteriaLoad?: { failed: boolean; onRetry: () => void }
  ingredientConditionsPending?: boolean
  ingredientLoad?: CatalogIngredientLoad
  ingredientAvoidTerms?: string[]
  criteriaLabels?: string[]
  currentProduct?: CatalogProduct | null
  currentVariantId?: string | null
  currentVariantText?: string
  onClose: () => void
  onRemove: (productId: string) => void
  initialTab?: CompareTab
  onTabChange?: (tab: CompareTab) => void
  detailProductId?: string | null
  initialPairIds?: string[]
  detailTab?: import('./navigation-state').DetailTab
  onDetailOpen?: (productId: string, pair: string[], tab: import('./navigation-state').DetailTab) => void
  onDetailClose?: () => void
  onDetailTabChange?: (tab: import('./navigation-state').DetailTab) => void
  switchDetailNavigation?: SwitchDetailNavigation
}) {
  const [tab, setTab] = useState<CompareTab>(initialTab)
  const [showEnergyGraph, setShowEnergyGraph] = useState(false)
  const [showFullOverview, setShowFullOverview] = useState(false)
  const [reload, setReload] = useState(0)
  const [nutrition, setNutrition] = useState<CompareNutrition[]>([])
  const [currentIngredients, setCurrentIngredients] = useState<CompareIngredients | null>(null)
  const [currentIngredientsLoading, setCurrentIngredientsLoading] = useState(Boolean(currentProduct && initialTab === 'ingredients'))
  const [currentIngredientsError, setCurrentIngredientsError] = useState<string | null>(null)
  const [currentIngredientsReload, setCurrentIngredientsReload] = useState(0)
  const currentIngredientsLoaded = useRef<string | null>(null)
  const currentIngredientsFailed = useRef<string | null>(null)
  const [currentNutrition, setCurrentNutrition] = useState<CompareNutrition | null>(null)
  const [currentNutritionLoading, setCurrentNutritionLoading] = useState(Boolean(currentProduct && initialTab === 'nutrition'))
  const [currentNutritionError, setCurrentNutritionError] = useState<string | null>(null)
  const [currentNutritionReload, setCurrentNutritionReload] = useState(0)
  const [currentVariants, setCurrentVariants] = useState<ProductVariant[]>([])
  const [currentVariantsLoading, setCurrentVariantsLoading] = useState(Boolean(currentProduct && initialTab === 'nutrition'))
  const [currentVariantLookupFailed, setCurrentVariantLookupFailed] = useState(false)
  const [currentVariantsReload, setCurrentVariantsReload] = useState(0)
  const [ingredients, setIngredients] = useState<CompareIngredients[]>([])
  const [variantsByProduct, setVariantsByProduct] = useState<Record<string, ProductVariant[]>>({})
  const [variantLookupFailures, setVariantLookupFailures] = useState<string[]>([])
  const [variantsReload, setVariantsReload] = useState(0)
  const [variantsLoading, setVariantsLoading] = useState(initialTab !== 'overview')
  const [nutritionLoading, setNutritionLoading] = useState(initialTab === 'nutrition')
  const [ingredientsLoading, setIngredientsLoading] = useState(initialTab === 'ingredients')
  const [nutritionError, setNutritionError] = useState<string | null>(null)
  const [ingredientsError, setIngredientsError] = useState<string | null>(null)
  const [localDetailProductId, setLocalDetailProductId] = useState<string | null>(null)
  const [localDetailTab, setLocalDetailTab] = useState(detailTab)
  const [mobileCandidateId, setMobileCandidateId] = useState<string | null>(() => items.some((item) => item.product.product_id === requestedCandidateId) ? requestedCandidateId ?? null : items[0]?.product.product_id ?? null)
  const [mobileCandidatePickerOpen, setMobileCandidatePickerOpen] = useState(false)
  const [mobilePairIds, setMobilePairIds] = useState<[string | null, string | null]>(() => {
    const first = initialPairIds?.[0] ?? items[0]?.product.product_id ?? null
    const linkedProduct = !currentProduct && controlledDetailProductId !== first ? controlledDetailProductId : null
    return [first, initialPairIds?.[1] ?? linkedProduct ?? items[1]?.product.product_id ?? null]
  })
  const detailProductId = controlledDetailProductId === undefined ? localDetailProductId : controlledDetailProductId
  useCatalogIngredients(ingredientLoad, tab === 'ingredients' && !detailProductId)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const mobileCandidateToggleRef = useRef<HTMLButtonElement | null>(null)
  const switchCompareHeadingRef = useRef<HTMLHeadingElement | null>(null)
  const pendingSwitchRemovalFocusRef = useRef<{ remainingCount: number; trigger: Element | null } | null>(null)

  useLayoutEffect(() => {
    if (currentProduct) switchCompareHeadingRef.current?.focus({ preventScroll: true })
  }, [currentProduct?.product_id])
  const mobilePairSelectRefs = useRef<Array<HTMLSelectElement | null>>([])
  const pendingRemovalFocusRef = useRef<{ slot: 0 | 1 | null; remainingCount: number } | null>(null)
  const nutritionLoadedKeyRef = useRef<string | null>(null)
  const ingredientsLoadedKeyRef = useRef<string | null>(null)
  const variantsLoadedKeyRef = useRef<string | null>(null)
  const variantRetryIds = useRef<string[] | null>(null)
  const currentNutritionLoadedProductRef = useRef<string | null>(null)
  const currentVariantsLoadedProductRef = useRef<string | null>(null)
  const nutritionErrorKeyRef = useRef<string | null>(null)
  const ingredientsErrorKeyRef = useRef<string | null>(null)
  const currentNutritionErrorProductRef = useRef<string | null>(null)
  const mobileCandidateOptionsId = useId()

  useEffect(() => {
    setTab(initialTab)
    const key = items.map((item) => item.product.product_id).join('|')
    if (initialTab === 'nutrition') {
      if (nutritionLoadedKeyRef.current !== key && nutritionErrorKeyRef.current !== key) setNutritionLoading(true)
      if (variantsLoadedKeyRef.current !== key) setVariantsLoading(true)
      if (currentProduct) {
        if (currentNutritionLoadedProductRef.current !== currentProduct.product_id && currentNutritionErrorProductRef.current !== currentProduct.product_id) setCurrentNutritionLoading(true)
        if (currentVariantsLoadedProductRef.current !== currentProduct.product_id) setCurrentVariantsLoading(true)
      }
    } else if (initialTab === 'ingredients') {
      if (ingredientsLoadedKeyRef.current !== key && ingredientsErrorKeyRef.current !== key) setIngredientsLoading(true)
      if (variantsLoadedKeyRef.current !== key) setVariantsLoading(true)
    }
  }, [initialTab])
  function selectTab(next: CompareTab, focus = false) {
    const key = items.map((item) => item.product.product_id).join('|')
    if (next === 'nutrition') {
      if (nutritionLoadedKeyRef.current !== key && nutritionErrorKeyRef.current !== key) setNutritionLoading(true)
      if (variantsLoadedKeyRef.current !== key) setVariantsLoading(true)
      if (currentProduct) {
        if (currentNutritionLoadedProductRef.current !== currentProduct.product_id && currentNutritionErrorProductRef.current !== currentProduct.product_id) setCurrentNutritionLoading(true)
        if (currentVariantsLoadedProductRef.current !== currentProduct.product_id) setCurrentVariantsLoading(true)
      }
    } else if (next === 'ingredients') {
      if (ingredientsLoadedKeyRef.current !== key && ingredientsErrorKeyRef.current !== key) setIngredientsLoading(true)
      if (variantsLoadedKeyRef.current !== key) setVariantsLoading(true)
    }
    setTab(next); onTabChange?.(next)
    if (focus) tabRefs.current[TABS.findIndex(([key]) => key === next)]?.focus()
  }
  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = TABS.length - 1
    else return
    event.preventDefault(); selectTab(TABS[next][0], true)
  }

  const productIds = useMemo(() => items.map((item) => item.product.product_id), [items])
  const productKey = productIds.join('|')
  const needsComposition = items.some(item => !item.product.recipe_details.length) || Boolean(currentProduct && !currentProduct.recipe_details.length)
  function renderComposition(product: CatalogProduct) {
    const current = product.product_id === currentProduct?.product_id
    const row = current ? currentIngredients : ingredients.find(value => value.product_id === product.product_id)
    const error = current ? currentIngredientsError : ingredientsError
    const ready = current ? currentIngredientsLoaded.current === product.product_id : ingredientsLoadedKeyRef.current === productKey
    return <IngredientCompositionValue row={row} loading={!ready && !error} error={error} onRetry={() => {
      if (current) { currentIngredientsFailed.current = null; setCurrentIngredientsError(null); setCurrentIngredientsReload(value => value + 1) }
      else { ingredientsErrorKeyRef.current = null; setIngredientsError(null); setReload(value => value + 1) }
    }} />
  }
  const mobilePairItems = useMemo(() => {
    const [leftId, rightId] = mobilePairIds
    const right = rightId !== leftId ? items.find(item => item.product.product_id === rightId) : undefined
    const left = items.find(item => item.product.product_id === leftId) ?? items.find(item => item !== right)
    return [left, right ?? items.find(item => item !== left)].filter((item): item is CompareItem => item !== undefined)
  }, [items, mobilePairIds])
  const mobilePairProductIds = mobilePairItems.map((item) => item.product.product_id)
  const nutritionByProduct = useMemo(() => new Map(nutrition.map((row) => [row.product_id, row])), [nutrition])
  const mobilePairNutrition = useMemo(
    () => nutrition.filter((row) => mobilePairProductIds.includes(row.product_id)),
    [nutrition, mobilePairProductIds.join('|')],
  )
  const ingredientsByProduct = useMemo(() => new Map(ingredients.map((row) => [row.product_id, row])), [ingredients])
  const currentIngredientVariant = currentVariants.find(variant => variant.product_id === currentProduct?.product_id && variant.variant_id === currentVariantId)
  const currentIngredientProduct = currentProduct && currentVariantId ? {
    ...currentProduct,
    direct_evidence_ingredient_terms: currentIngredientVariant?.direct_evidence_ingredient_terms ?? [],
    flavor_associated_ingredient_terms: currentIngredientVariant?.flavor_associated_ingredient_terms ?? [],
  } : currentProduct
  // Product-level ingredient lists remain readable, but an empty package
  // classification with no confirmed link is not evidence of absence.
  const currentPackageClassificationUnverified = Boolean(currentProduct && currentVariantId
    && currentVariantsLoadedProductRef.current === currentProduct.product_id
    && !currentVariantLookupFailed
    && currentIngredientVariant?.formula_evidence_status !== 'confirmed'
    && !currentIngredientVariant?.direct_evidence_ingredient_terms?.length
    && !currentIngredientVariant?.flavor_associated_ingredient_terms?.length)
  const currentIngredientPackageReference = Boolean(currentVariantId && currentIngredients && (
    currentIngredients.observation_scope === 'formula' && currentIngredientVariant?.formula_evidence_status !== 'confirmed'
    || currentIngredients.observation_scope === 'variant' && currentIngredients.variant_id !== currentVariantId
  ))
  function renderIngredientAvoidance(product: CatalogProduct, term: string) {
    const isCurrent = product.product_id === currentProduct?.product_id
    const source = isCurrent ? currentIngredients : ingredientsByProduct.get(product.product_id)
    if (!isCurrent || !currentVariantId) {
      return <IngredientAvoidanceResult product={product} term={term} load={ingredientLoad} source={source} />
    }
    if (currentVariantsLoadedProductRef.current !== product.product_id) {
      return <div className="compare-ingredient-verdict" data-evidence-state="loading"><strong>선택한 포장 정보를 불러오는 중</strong></div>
    }
    if (currentVariantLookupFailed) {
      return <div className="compare-ingredient-verdict" data-evidence-state="error"><strong>선택한 포장 정보 조회 실패</strong></div>
    }
    if (!currentIngredientVariant) {
      return <div className="compare-ingredient-verdict" data-evidence-state="unknown"><strong>포장 확인 필요</strong></div>
    }
    const packageSource = source?.observation_scope === 'variant' && source.variant_id === currentVariantId ? source : null
    return <IngredientAvoidanceResult product={currentIngredientVariant} term={term} source={packageSource} />
  }
  function renderIngredientReading(product: CatalogProduct, row?: CompareIngredients | null, packageReference = false) {
    const selectedPackage = product.product_id === currentProduct?.product_id && currentVariantId
    const verdictProduct = selectedPackage ? currentIngredientVariant : product
    const applicable = !selectedPackage || (row?.observation_scope === 'variant' && row.variant_id === currentVariantId)
    const shownPhrases = verdictProduct && applicable && !packageReference && (!selectedPackage || !currentVariantLookupFailed && currentVariantsLoadedProductRef.current === product.product_id)
      ? ingredientAvoidTerms.flatMap(term => {
        const wording = ingredientAvoidanceWording(verdictProduct, term, row, { compact: true })
        const pending = verdictProduct.confirmed_present_ingredient_terms == null || verdictProduct.reviewed_not_found_ingredient_terms == null
        return wording.sourcePhrase && !(wording.state === 'unknown' && pending && ingredientLoad && ingredientLoad.status !== 'loaded') ? [wording.sourcePhrase] : []
      }) : []
    return <IngredientReadingSummary row={row} packageReference={packageReference} shownPhrases={shownPhrases} />
  }
  const additionalNutrientKeys = useMemo(() => {
    const keys = new Set<string>()
    nutrition.forEach((row) => (row.additional_nutrients ?? []).forEach((value) => { if (value.amount != null) keys.add(value.nutrient_key) }))
    return [...keys].sort((a, b) => {
      const ai = ADDITIONAL_NUTRIENT_ORDER.indexOf(a), bi = ADDITIONAL_NUTRIENT_ORDER.indexOf(b)
      if (ai >= 0 || bi >= 0) { if (ai < 0) return 1; if (bi < 0) return -1; return ai - bi }
      return a.localeCompare(b, 'ko-KR')
    })
  }, [nutrition])
  const mobilePairAdditionalNutrientKeys = useMemo(() => {
    const keys = new Set<string>()
    mobilePairNutrition.forEach((row) => (row.additional_nutrients ?? []).forEach((value) => { if (value.amount != null) keys.add(value.nutrient_key) }))
    return [...keys].sort((a, b) => {
      const ai = ADDITIONAL_NUTRIENT_ORDER.indexOf(a), bi = ADDITIONAL_NUTRIENT_ORDER.indexOf(b)
      if (ai >= 0 || bi >= 0) { if (ai < 0) return 1; if (bi < 0) return -1; return ai - bi }
      return a.localeCompare(b, 'ko-KR')
    })
  }, [mobilePairNutrition])
  const switchAdditionalNutrientKeys = useMemo(() => {
    const keys = new Set<string>()
    ;[...(currentNutrition ? [currentNutrition] : []), ...nutrition].forEach((row) => (row.additional_nutrients ?? []).forEach((value) => { if (value.amount != null) keys.add(value.nutrient_key) }))
    return [...keys].sort((a, b) => {
      const ai = ADDITIONAL_NUTRIENT_ORDER.indexOf(a), bi = ADDITIONAL_NUTRIENT_ORDER.indexOf(b)
      if (ai >= 0 || bi >= 0) { if (ai < 0) return 1; if (bi < 0) return -1; return ai - bi }
      return a.localeCompare(b, 'ko-KR')
    })
  }, [currentNutrition, nutrition])
  const hasBasisSpecificNutrition = useMemo(() => nutrition.some((row) => row.basis_specific_nutrition_values?.some((value) => value.amount != null)), [nutrition])
  const mobilePairHasBasisSpecificNutrition = useMemo(
    () => mobilePairNutrition.some((row) => row.basis_specific_nutrition_values?.some((value) => value.amount != null)),
    [mobilePairNutrition],
  )
  const hasSwitchBasisSpecificNutrition = Boolean(currentNutrition?.basis_specific_nutrition_values?.some((value) => value.amount != null)) || hasBasisSpecificNutrition
  const isBaselineDetail = Boolean(currentProduct && currentProduct.product_id === detailProductId)
  const detailProduct = isBaselineDetail ? currentProduct : items.find(item => item.product.product_id === detailProductId)?.product
  const comparisonRef = useRef<HTMLElement>(null)
  const detailOrigin = useRef<{ productId: string; index: number } | null>(null)

  function detailButtons(productId: string) {
    return Array.from(comparisonRef.current?.querySelectorAll<HTMLButtonElement>('button[data-compare-detail]') ?? [])
      .filter(button => button.dataset.compareDetail === productId)
  }

  useLayoutEffect(() => {
    const origin = detailOrigin.current
    if (detailProductId) {
      if (origin?.productId !== detailProductId) detailOrigin.current = { productId: detailProductId, index: -1 }
      return
    }
    if (!origin) return
    const buttons = detailButtons(origin.productId)
    const target = buttons[origin.index]
    target?.focus()
    if (!target || document.activeElement !== target) {
      buttons.find(button => button.getClientRects().length > 0)?.focus()
    }
  }, [detailProductId])
  const mobileCandidate = items.find((item) => item.product.product_id === mobileCandidateId) ?? items[0] ?? null
  const mobileCandidateIndex = mobileCandidate ? items.findIndex((item) => item.product.product_id === mobileCandidate.product.product_id) : -1
  const displayedCallback = useRef(onDisplayedCandidates)
  displayedCallback.current = onDisplayedCandidates
  const [mobileViewport, setMobileViewport] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 760px)').matches))
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 760px)')
    if (!query) return
    const update = () => setMobileViewport(query.matches)
    update(); query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])
  const displayedIds = mobileViewport
    ? currentProduct ? [mobileCandidate?.product.product_id].filter((id): id is string => Boolean(id)) : mobilePairItems.map((item) => item.product.product_id)
    : items.map((item) => item.product.product_id)
  const displayedKey = displayedIds.join('|')
  useEffect(() => { if (!detailProductId) displayedCallback.current?.(displayedIds) }, [displayedKey, detailProductId])

  useLayoutEffect(() => {
    const pending = pendingSwitchRemovalFocusRef.current
    if (!pending || !currentProduct || items.length !== pending.remainingCount) return
    pendingSwitchRemovalFocusRef.current = null
    if (document.activeElement !== pending.trigger && document.activeElement !== document.body) return
    const mobile = window.matchMedia?.('(max-width: 760px)').matches ?? true
    const target = mobile && items.length > 1
      ? mobileCandidateToggleRef.current
      : tabRefs.current[TABS.findIndex(([key]) => key === tab)]
    target?.focus({ preventScroll: true })
  }, [currentProduct, productKey, mobileCandidate?.product.product_id, tab])


  useEffect(() => {
    setMobileCandidateId((current) => current && productIds.includes(current) ? current : productIds[0] ?? null)
    setMobileCandidatePickerOpen(false)
  }, [productIds.join('|')])

  useEffect(() => {
    if (requestedCandidateId && productIds.includes(requestedCandidateId)) setMobileCandidateId(requestedCandidateId)
  }, [requestedCandidateId])

  const [leftProductId = null, rightProductId = null] = mobilePairProductIds
  useEffect(() => {
    setMobilePairIds(current => current[0] === leftProductId && current[1] === rightProductId
      ? current : [leftProductId, rightProductId])
  }, [leftProductId, rightProductId])

  useEffect(() => {
    const pending = pendingRemovalFocusRef.current
    if (!pending || currentProduct || productIds.length !== pending.remainingCount) return
    if (document.activeElement && document.activeElement !== document.body) {
      pendingRemovalFocusRef.current = null
      return
    }
    const panel = comparisonRef.current?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')
    const mobile = window.matchMedia?.('(max-width: 760px)').matches ?? true
    const useMobilePairSelect = mobile
      && pending.slot != null
      && pending.remainingCount > 2
    const singleSummary = mobile && tab === 'ingredients' && pending.remainingCount === 1
      ? document.getElementById('compare-single-product-ingredients') : null
    const target = useMobilePairSelect && pending.slot != null
      ? mobilePairSelectRefs.current[pending.slot] ?? panel
      : singleSummary ?? panel
    target?.focus({ preventScroll: target !== singleSummary })
    pendingRemovalFocusRef.current = null
  }, [currentProduct, productIds.join('|'), mobilePairProductIds.join('|'), tab])

  useEffect(() => {
    nutritionLoadedKeyRef.current = null
    ingredientsLoadedKeyRef.current = null
    variantsLoadedKeyRef.current = null
    variantRetryIds.current = null
    nutritionErrorKeyRef.current = null
    ingredientsErrorKeyRef.current = null
    setNutrition([])
    setIngredients([])
    setVariantsByProduct({})
    setVariantLookupFailures([])
    setNutritionError(null)
    setIngredientsError(null)
    setNutritionLoading(tab === 'nutrition')
    setIngredientsLoading(tab === 'ingredients')
    setVariantsLoading(tab !== 'overview')
  }, [productKey])

  useEffect(() => {
    if (tab !== 'nutrition' || !productIds.length) return
    if (nutritionLoadedKeyRef.current === productKey || nutritionErrorKeyRef.current === productKey) {
      setNutritionLoading(false)
      return
    }
    const controller = new AbortController(); let active = true
    setNutritionLoading(true)
    fetchCompareNutrition(productIds, controller.signal).then((rows) => {
      if (!active) return
      setNutrition(rows)
      nutritionLoadedKeyRef.current = productKey
      nutritionErrorKeyRef.current = null
      setNutritionError(null)
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (active) {
        nutritionErrorKeyRef.current = productKey
        setNutritionError('영양 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
      }
    }).finally(() => { if (active) setNutritionLoading(false) })
    return () => { active = false; controller.abort() }
  }, [tab, productKey, reload])

  useEffect(() => {
    if (detailProductId && tab === 'overview') return
    if ((tab !== 'ingredients' && !(tab === 'overview' && needsComposition)) || !productIds.length) return
    if (ingredientsLoadedKeyRef.current === productKey || ingredientsErrorKeyRef.current === productKey) {
      setIngredientsLoading(false)
      return
    }
    const controller = new AbortController(); let active = true
    setIngredientsLoading(true)
    fetchCompareIngredients(productIds, controller.signal).then((rows) => {
      if (!active) return
      setIngredients(rows)
      ingredientsLoadedKeyRef.current = productKey
      ingredientsErrorKeyRef.current = null
      setIngredientsError(null)
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (active) {
        ingredientsErrorKeyRef.current = productKey
        setIngredientsError('원재료 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
      }
    }).finally(() => { if (active) setIngredientsLoading(false) })
    return () => { active = false; controller.abort() }
  }, [tab, productKey, reload, needsComposition, detailProductId])

  const showsEvidencePackages = tab !== 'overview'
  useEffect(() => {
    if (!showsEvidencePackages) return
    const ids = variantRetryIds.current ?? (variantsLoadedKeyRef.current === productKey ? [] : productIds)
    if (!ids.length) {
      setVariantsLoading(false)
      return
    }
    const controller = new AbortController()
    let active = true
    setVariantsLoading(true)
    Promise.allSettled(ids.map(id => fetchProductVariants(id, controller.signal))).then(results => {
      if (!active) return
      const next: Record<string, ProductVariant[]> = {}, failures: string[] = []
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') next[ids[index]] = result.value
        else failures.push(ids[index])
      })
      setVariantsByProduct(previous => ({ ...previous, ...next }))
      setVariantLookupFailures(failures)
      variantRetryIds.current = null
      variantsLoadedKeyRef.current = productKey
      setVariantsLoading(false)
    })
    return () => { active = false; controller.abort() }
  }, [showsEvidencePackages, productKey, variantsReload])

  useEffect(() => {
    currentIngredientsLoaded.current = null
    currentIngredientsFailed.current = null
    setCurrentIngredients(null)
    setCurrentIngredientsError(null)
    setCurrentIngredientsLoading(Boolean(currentProduct && tab === 'ingredients'))
    currentNutritionLoadedProductRef.current = null
    currentVariantsLoadedProductRef.current = null
    currentNutritionErrorProductRef.current = null
    setCurrentNutrition(null)
    setCurrentNutritionError(null)
    setCurrentVariants([])
    setCurrentVariantLookupFailed(false)
    setCurrentNutritionLoading(Boolean(currentProduct && tab === 'nutrition'))
    setCurrentVariantsLoading(Boolean(currentProduct && tab === 'nutrition'))
  }, [currentProduct?.product_id])

  useEffect(() => {
    if (!currentProduct || tab !== 'nutrition') return
    const productId = currentProduct.product_id
    if (currentNutritionLoadedProductRef.current === productId || currentNutritionErrorProductRef.current === productId) {
      setCurrentNutritionLoading(false)
      return
    }
    const controller = new AbortController(); let active = true
    setCurrentNutritionLoading(true)
    fetchCompareNutrition([productId], controller.signal).then((rows) => {
      if (!active) return
      setCurrentNutrition(rows[0] ?? null)
      currentNutritionLoadedProductRef.current = productId
      currentNutritionErrorProductRef.current = null
      setCurrentNutritionError(null)
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (active) {
        currentNutritionErrorProductRef.current = productId
        setCurrentNutritionError('현재 사료 영양 정보를 불러오지 못했습니다.')
      }
    }).finally(() => { if (active) setCurrentNutritionLoading(false) })
    return () => { active = false; controller.abort() }
  }, [currentProduct?.product_id, tab, currentNutritionReload])

  useEffect(() => {
    if (!currentProduct || (tab !== 'nutrition' && tab !== 'ingredients')) return
    const productId = currentProduct.product_id
    if (currentVariantsLoadedProductRef.current === productId) {
      setCurrentVariantsLoading(false)
      return
    }
    const controller = new AbortController(); let active = true
    setCurrentVariantsLoading(true)
    setCurrentVariantLookupFailed(false)
    fetchProductVariants(productId, controller.signal).then((rows) => {
      if (active) setCurrentVariants(rows)
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (active) setCurrentVariantLookupFailed(true)
    }).finally(() => {
      if (!active) return
      currentVariantsLoadedProductRef.current = productId
      setCurrentVariantsLoading(false)
    })
    return () => { active = false; controller.abort() }
  }, [currentProduct?.product_id, tab, currentVariantsReload])

  useEffect(() => {
    if (detailProductId && tab === 'overview') return
    if (!currentProduct || (tab !== 'ingredients' && !(tab === 'overview' && needsComposition))) return
    const id = currentProduct.product_id
    if (currentIngredientsLoaded.current === id || currentIngredientsFailed.current === id) { setCurrentIngredientsLoading(false); return }
    let active = true
    const controller = new AbortController()
    setCurrentIngredientsLoading(true)
    fetchCompareIngredients([id], controller.signal).then((rows) => {
      if (!active) return
      setCurrentIngredients(rows[0] ?? null)
      currentIngredientsLoaded.current = id
      setCurrentIngredientsError(null)
    }).catch((error: unknown) => {
      if (!active || error instanceof DOMException && error.name === 'AbortError') return
      currentIngredientsFailed.current = id
      setCurrentIngredientsError('현재 사료 원재료를 불러오지 못했습니다.')
    }).finally(() => { if (active) setCurrentIngredientsLoading(false) })
    return () => { active = false; controller.abort() }
  }, [currentProduct?.product_id, tab, currentIngredientsReload, needsComposition, detailProductId])

  function openDetail(productId: string, initialDetailTab: import('./navigation-state').DetailTab = 'overview') {
    const index = detailButtons(productId).findIndex(button => button === document.activeElement)
    detailOrigin.current = { productId, index }
    if (onDetailOpen) onDetailOpen(productId, mobilePairProductIds, initialDetailTab)
    else { setLocalDetailProductId(productId); setLocalDetailTab(initialDetailTab) }
  }
  function renderCountry(product: CatalogProduct) {
    const value = overviewValue(product, 'country')
    if (!product.manufacturing_has_variant_scope || !product.manufacturing_country_codes.length) return value
    return <div className="compare-manufacturing-evidence">
      {value}
      <button type="button" className="secondary-action" data-compare-detail={product.product_id}
        aria-label={`제조 자료 범위 보기: ${product.brand} · ${product.canonical_name}`}
        onClick={() => openDetail(product.product_id, 'context')}>제조 자료 범위 보기</button>
    </div>
  }
  function selectMobileCandidate(productId: string) {
    setMobileCandidateId(productId)
    onCandidateChange?.(productId)
    setMobileCandidatePickerOpen(false)
    requestAnimationFrame(() => mobileCandidateToggleRef.current?.focus({ preventScroll: true }))
  }
  function renderMobileCandidatePicker() {
    if (!mobileCandidate || items.length <= 1) return null
    return <div className={`compare-mobile-candidate-picker${mobileCandidatePickerOpen ? ' is-open' : ''}`} role="group" aria-label="표시할 후보">
      <button
        ref={mobileCandidateToggleRef}
        className="compare-mobile-candidate-toggle"
        type="button"
        aria-expanded={mobileCandidatePickerOpen}
        aria-controls={mobileCandidateOptionsId}
        onClick={() => setMobileCandidatePickerOpen((open) => !open)}
      >
        <span className="compare-mobile-candidate-meta">후보 {items.length}개 · {Math.max(mobileCandidateIndex + 1, 1)}/{items.length}</span>
        <span className="compare-mobile-candidate-current">
          <span className="compare-mobile-candidate-brand">{mobileCandidate.product.brand}</span>
          <strong className="compare-mobile-candidate-name">{mobileCandidate.product.canonical_name}</strong>
        </span>
        <span className="compare-mobile-candidate-chevron" aria-hidden="true">⌄</span>
      </button>
      <div id={mobileCandidateOptionsId} className="compare-mobile-candidate-options" hidden={!mobileCandidatePickerOpen}>
        {items.map((item, index) => <button
          key={item.product.product_id}
          data-product-id={item.product.product_id}
          type="button"
          aria-pressed={mobileCandidate.product.product_id === item.product.product_id}
          className={mobileCandidate.product.product_id === item.product.product_id ? 'is-active' : ''}
          onClick={() => selectMobileCandidate(item.product.product_id)}
          aria-label={`후보 ${index + 1}: ${item.product.brand} ${item.product.canonical_name} 표시`}
        >{item.product.brand} · {item.product.canonical_name}</button>)}
      </div>
    </div>
  }
  function selectMobilePairProduct(slot: 0 | 1, productId: string) {
    const otherId = mobilePairItems[slot === 0 ? 1 : 0]?.product.product_id ?? null
    if (!productId || productId === otherId) return
    setMobilePairIds((current) => {
      const next: [string | null, string | null] = [current[0], current[1]]
      next[slot] = productId
      return next
    })
  }
  function renderMobileGeneralPairPicker() {
    if (items.length <= 2 || mobilePairItems.length < 2) return null
    return <div className="compare-mobile-general-pair-picker" role="group" aria-label={`담은 ${items.length}개 제품 중 표시할 두 제품`}>
      <div className="compare-mobile-general-pair-summary">
        <strong>표시할 두 제품</strong>
        <span>담은 제품 {items.length}개 · 현재 2개 표시</span>
      </div>
      <div className="compare-mobile-general-pair-controls">
        {([0, 1] as const).map((slot) => {
          const selectedId = mobilePairItems[slot]?.product.product_id ?? ''
          const otherId = mobilePairItems[slot === 0 ? 1 : 0]?.product.product_id ?? null
          return <label key={slot}>
            <span>제품 {slot + 1}</span>
            <select
              ref={(node) => { mobilePairSelectRefs.current[slot] = node }}
              value={selectedId}
              aria-label={`표시 제품 ${slot + 1} 선택`}
              onChange={(event) => selectMobilePairProduct(slot, event.target.value)}
            >
              {items.map((item) => <option
                key={item.product.product_id}
                value={item.product.product_id}
                disabled={item.product.product_id === otherId}
              >{item.product.brand} · {item.product.canonical_name}</option>)}
            </select>
          </label>
        })}
      </div>
    </div>
  }
  function removeComparedProduct(productId: string) {
    if (mobileCandidateId === productId) {
      const index = items.findIndex((item) => item.product.product_id === productId)
      const fallback = items[index + 1] ?? items[index - 1] ?? null
      setMobileCandidateId(fallback?.product.product_id ?? null)
      setMobileCandidatePickerOpen(false)
    }
    const mobilePairSlot = mobilePairItems.findIndex((item) => item.product.product_id === productId)
    if (!currentProduct && items.length > 1) {
      pendingRemovalFocusRef.current = {
        slot: mobilePairSlot === 0 || mobilePairSlot === 1 ? mobilePairSlot : null,
        remainingCount: items.length - 1,
      }
    }
    if (currentProduct && items.length > 1) {
      pendingSwitchRemovalFocusRef.current = { remainingCount: items.length - 1, trigger: document.activeElement }
    }
    onRemove(productId)
  }

  const activeNutritionError = nutritionErrorKeyRef.current === productKey ? nutritionError : null
  const activeIngredientsError = ingredientsErrorKeyRef.current === productKey ? ingredientsError : null
  const activeCurrentNutritionError = currentProduct && currentNutritionErrorProductRef.current === currentProduct.product_id ? currentNutritionError : null

  function energyDifference(productId: string) {
    if (nutritionLoading || currentNutritionLoading || activeNutritionError || activeCurrentNutritionError || !currentProduct || currentNutrition?.product_id !== currentProduct.product_id) return null
    if (!['건식', '습식', '동결건조'].includes(currentProduct.feed_type ?? '') || items.find(item => item.product.product_id === productId)?.product.feed_type !== currentProduct.feed_type) return null
    return <CurrentEnergyDifference current={currentNutrition} candidate={nutritionByProduct.get(productId)} />
  }

  if (detailProduct) return <ProductDetailRoute embedded={!switchDetailNavigation} focusBackOnOpen product={detailProduct} onClose={() => onDetailClose ? onDetailClose() : setLocalDetailProductId(null)} backLabel="← 비교로 돌아가기" initialTab={controlledDetailProductId === undefined ? localDetailTab : detailTab} onTabChange={onDetailTabChange} switchNavigation={switchDetailNavigation} selectionContext={!isBaselineDetail && detailContext ? (selectTab) => detailContext(detailProduct, selectTab) : undefined} reviewActions={isBaselineDetail ? undefined : reviewActions?.(detailProduct)} reviewSummary={reviewSummary} />

  const panelId = `compare-panel-${tab}`
  const tabId = `compare-tab-${tab}`
  const switchCompare = Boolean(currentProduct)
  const switchOverview = Boolean(currentProduct && tab === 'overview')
  const overviewHasHighlights = currentProduct ? items.length > 0 : items.length >= 2
  const switchNutrition = Boolean(currentProduct && tab === 'nutrition')
  const twoProductOverview = !switchCompare && tab === 'overview' && items.length >= 2
  const twoProductNutrition = !switchCompare && tab === 'nutrition' && items.length >= 2 && !nutritionLoading && !activeNutritionError
  const overviewProducts = currentProduct ? [currentProduct, ...items.map((item) => item.product)] : items.map((item) => item.product)
  const collapseTargets = overviewProducts.length > 0 && overviewProducts.every((product) => !hasOverviewListValue(product, 'targets'))
  const collapseFeatures = overviewProducts.length > 0 && overviewProducts.every((product) => !hasOverviewListValue(product, 'features'))
  const stageClassName = `compare-stage${switchCompare ? ' is-switch-compare' : ' is-general-compare'}${switchOverview ? ' is-switch-overview' : ''}${switchNutrition ? ' is-switch-nutrition' : ''}${switchCompare && tab === 'ingredients' ? ' is-switch-ingredients' : ''}${!switchCompare && tab === 'overview' ? ' is-general-overview' : ''}${!switchCompare && tab === 'nutrition' ? ' is-general-nutrition' : ''}`
  const generalEnergyScale = sharedEnergyScale(items.map((item) => nutritionByProduct.get(item.product.product_id)))
  const switchEnergyScale = sharedEnergyScale([currentNutrition, ...items.map((item) => nutritionByProduct.get(item.product.product_id))])
  const singleGeneralProduct = !currentProduct && items.length === 1
  const headerCopy = currentProduct
    ? tab === 'overview'
      ? `현재 사료와 ${items.length}개 후보의 제품 정보를 같은 항목으로 비교합니다.`
      : tab === 'nutrition'
        ? `현재 사료를 기준으로 담아둔 ${items.length}개 후보의 영양 정보를 같은 항목에서 비교합니다.`
        : `현재 사료와 담아둔 ${items.length}개 후보의 원재료를 살펴봅니다.`
    : singleGeneralProduct ? '목록에서 제품을 더 담으면 나란히 비교할 수 있습니다.'
      : `${items.length}개 제품을 나란히 비교합니다. 최대 5개까지 선택할 수 있습니다.`

  function highlightFacts(product: CatalogProduct): HighlightFact[] {
    const chosen = new Set(criteriaLabels.flatMap(value => value.split(' · ')))
    const representativeOnly = hasRepresentativePackageOnly(product)
    const fields: Array<[OverviewField, string, boolean]> = [
      ['feedType', '사료 형태', Boolean(product.feed_type)],
      ['lifeStage', '대상 연령', Boolean(product.life_stage)],
      ['targets', '제품 표기 대상', Boolean(product.official_targets.length)],
      ['features', '제품 특징', Boolean(product.features.length)],
      ['recipeFamilies', '레시피 종류', Boolean(product.recipe_families.length)],
      ['recipeDetails', '주요 레시피', Boolean(product.recipe_details.length)],
      ['grainFree', 'Grain-Free 표기', product.official_recipe_traits.includes('grain_free')],
      ['packages', '판매 규격', !representativeOnly && Boolean(product.available_package_labels?.length || product.representative_package_size_text)],
    ]
    return [{ key: 'brand', label: '브랜드', value: product.brand, known: Boolean(product.brand), priority: criteriaLabels.some(label => /브랜드/.test(label)) }, ...fields.map(([key, label, known]) => {
      const value = known || (key === 'packages' && representativeOnly) ? String(overviewValue(product, key)).split(' · ').sort().join(' · ') : '미확인'
      return { key, label, value, known, priority: chosen.has(label) || value.split(' · ').some(part => chosen.has(part)) }
    })]
  }
  const pairedHighlights = !currentProduct && items.length === 2 && !criteriaLabels.length
    && !ingredientAvoidTerms.length && !ingredientConditionsPending
  function renderHighlights(visibleItems: CompareItem[], baseline?: CatalogProduct) {
    return <ComparisonHighlights items={visibleItems} baseline={baseline} facts={highlightFacts} criteriaLabels={criteriaLabels} pairedFacts={pairedHighlights} onDetail={openDetail} onRemove={removeComparedProduct} />
  }

  const showOverviewSummary = tab === 'overview' && overviewHasHighlights
  const panelProps = { id: panelId, role: 'tabpanel', 'aria-labelledby': tabId, tabIndex: 0 }
  const failedVisibleEvidencePackages = tab !== 'overview' && variantLookupFailures.some(id => {
    const evidence = (tab === 'nutrition' ? nutritionByProduct : ingredientsByProduct).get(id)
    return evidence?.observation_scope === 'variant' && Boolean(evidence.variant_id)
  })
  function focusActiveEvidenceTab() {
    tabRefs.current[TABS.findIndex(([key]) => key === tab)]?.focus()
  }
  function retryCurrentEvidencePackage() {
    if (!currentProduct || currentVariantsLoading) return
    focusActiveEvidenceTab()
    currentVariantsLoadedProductRef.current = null
    setCurrentVariantLookupFailed(false)
    setCurrentVariantsLoading(true)
    setCurrentVariantsReload(value => value + 1)
  }
  function retryCandidateNutrition() {
    focusActiveEvidenceTab()
    nutritionLoadedKeyRef.current = null
    nutritionErrorKeyRef.current = null
    setNutritionError(null)
    setNutritionLoading(true)
    setReload(value => value + 1)
  }
  function retryEvidencePackages() {
    if (variantsLoading) return
    variantRetryIds.current = variantLookupFailures
    setVariantsLoading(true)
    setVariantsReload(value => value + 1)
    tabRefs.current[TABS.findIndex(([key]) => key === tab)]?.focus({ preventScroll: true })
  }
  const comparisonTable = <section className={tab === 'ingredients' && mobileViewport ? undefined : `compare-table-wrap${twoProductOverview ? ' is-mobile-two-product-overview' : ''}${twoProductNutrition || switchNutrition ? ' is-mobile-two-product-nutrition' : ''}`} {...(showOverviewSummary ? {} : panelProps)}>
      {tab === 'ingredients' && activeIngredientsError ? <div className="compare-state is-error" role="alert"><p>{activeIngredientsError}</p><button type="button" onClick={() => { focusActiveEvidenceTab(); ingredientsLoadedKeyRef.current = null; ingredientsErrorKeyRef.current = null; setIngredientsError(null); setIngredientsLoading(true); setReload((value) => value + 1) }}>다시 시도</button></div> : null}
      {tab === 'ingredients' && currentProduct && currentVariantId && currentVariantLookupFailed ? <div className="compare-state is-error compare-current-ingredient-package-error" role="alert"><p>현재 사료의 포장 정보를 불러오지 못했습니다. 이미 확인한 원료표와 후보 자료는 그대로입니다.</p><button type="button" onClick={retryCurrentEvidencePackage}>현재 사료 포장 정보 다시 불러오기</button></div> : null}
      {tab === 'ingredients' && currentPackageClassificationUnverified ? <p className="compare-state compare-current-package-classification">현재 사료: 선택한 포장에 적용되는 원료 분류는 확인하지 못했습니다. 원료표는 확인된 자료 범위로 표시합니다.</p> : null}
      {tab === 'ingredients' && ingredientsLoading ? <div className="compare-state">원재료 정보를 불러오는 중입니다.</div> : null}
      {tab === 'ingredients' ? <div className="compare-ingredient-mobile-summary">
        {currentProduct ? renderMobileCandidatePicker() : renderMobileGeneralPairPicker()}
        <CatalogIngredientNotice load={ingredientAvoidTerms.length || ingredientLoad?.status === 'error' ? ingredientLoad : undefined} />
        {!currentProduct && mobilePairItems.length === 2 ? <MobileTwoProductIngredients items={mobilePairItems} terms={ingredientAvoidTerms} load={ingredientLoad} sourceFor={product => ingredientsByProduct.get(product.product_id)} loading={ingredientsLoading} error={activeIngredientsError} onDetail={openDetail} onRemove={removeComparedProduct} renderDetails={product => {
          const row = ingredientsByProduct.get(product.product_id)
          const direct = product.direct_evidence_ingredient_terms ?? []
          const flavor = product.flavor_associated_ingredient_terms ?? []
          return <>
            {direct.length || flavor.length ? <CompareDisclosure label="확인 원료 정보" className="compare-ingredient-summary-values">{direct.length ? <p><small>직접 확인 원료</small>{labels(direct, RECIPE_LABELS)}</p> : null}{flavor.length ? <p><small>향미 관련</small>{labels(flavor, RECIPE_LABELS)}</p> : null}</CompareDisclosure> : <div className="compare-ingredient-summary-values" />}
            {ingredientsLoading ? <p role="status">원재료를 불러오는 중입니다.</p> : activeIngredientsError ? <p role="alert">원재료를 불러오지 못했습니다.</p> : row ? <><CompareDisclosure label="세부 원료 표시"><p className="compare-ingredient-context">{renderIngredientReading(product, row)}</p></CompareDisclosure><IngredientSourceDisclosure row={row} context={ingredientDetailContext(row, variantsByProduct[product.product_id], variantLookupFailures.includes(product.product_id), variantsLoading)} /></> : <span className="compare-muted">확인된 목록 없음</span>}
          </>
        }} /> : <IngredientPairSummary products={currentIngredientProduct && mobileCandidate ? [currentIngredientProduct, mobileCandidate.product] : mobilePairItems.map((item) => item.product)} currentProductId={currentProduct?.product_id} currentVariantText={currentVariantText} onDetail={openDetail} onRemove={removeComparedProduct} avoidance={ingredientAvoidTerms.length ? product => <dl className="compare-ingredient-avoidance">{ingredientAvoidTerms.map(term => <div key={term}><dt>{INGREDIENT_AVOID_LABELS[term] ?? term} 확인 결과</dt><dd>{renderIngredientAvoidance(product, term)}</dd></div>)}</dl> : undefined} source={(product) => {
          const isCurrent = product.product_id === currentProduct?.product_id
          const loading = isCurrent ? currentIngredientsLoading : ingredientsLoading
          const error = isCurrent ? currentIngredientsError : activeIngredientsError
          const row = isCurrent ? currentIngredients ?? undefined : ingredientsByProduct.get(product.product_id)
          return loading ? <p role="status">원재료를 불러오는 중입니다.</p> : error ? <p role="alert">원재료를 불러오지 못했습니다.</p> : <>
            <p className="compare-ingredient-context">{renderIngredientReading(product, row, isCurrent && currentIngredientPackageReference)}</p>
            <IngredientSourceDisclosure row={row} context={isCurrent && currentIngredientPackageReference ? PACKAGE_INGREDIENT_REFERENCE : ingredientDetailContext(row, isCurrent ? currentVariants : variantsByProduct[product.product_id], isCurrent ? currentVariantLookupFailed : variantLookupFailures.includes(product.product_id), isCurrent ? currentVariantsLoading : variantsLoading)} />
          </>
        }} />}
      </div> : null}
      {tab === 'nutrition' ? <>
        <div className="compare-nutrition-tools-desktop"><NutritionReadingTools showEnergyGraph={showEnergyGraph} onToggleEnergyGraph={() => setShowEnergyGraph((value) => !value)} details={currentProduct ? [currentNutrition, ...nutrition] : nutrition} /></div>
        <div className="compare-nutrition-tools-mobile"><NutritionReadingTools showEnergyGraph={showEnergyGraph} onToggleEnergyGraph={() => setShowEnergyGraph((value) => !value)} details={currentProduct ? [currentNutrition, nutritionByProduct.get(mobileCandidate?.product.product_id ?? '')] : mobilePairNutrition} /></div>
      </> : null}
      {ingredientConditionsPending && tab === 'overview' ? <CatalogIngredientNotice load={ingredientLoad} /> : null}
      {!switchCompare && tab === 'overview' && criteriaLabels.length ? <AppliedCriteriaSummary labels={criteriaLabels} /> : null}
      {tab === 'overview' && overviewHasHighlights ? <button className="compare-full-record-toggle" type="button" aria-expanded={showFullOverview} aria-controls="compare-full-overview" onClick={() => setShowFullOverview(value => !value)}>{showFullOverview ? '전체 항목 접기' : '전체 항목 비교하기'}</button> : null}
      <div className="compare-full-record" id="compare-full-overview" hidden={tab === 'overview' && overviewHasHighlights && !showFullOverview}>
      {switchOverview && currentProduct ? <>
        <div className="compare-table compare-switch-overview-desktop" style={{ '--compare-count': items.length + 1 } as CSSProperties}>
          <div className="compare-head-row" style={{ '--compare-count': items.length + 1 } as CSSProperties}><div className="compare-corner">비교 항목</div><CurrentProductHead product={currentProduct} variantText={currentVariantText} />{items.map((item) => <ProductHead key={item.product.product_id} item={item} roleLabel="후보" onRemove={() => removeComparedProduct(item.product.product_id)} onDetail={() => openDetail(item.product.product_id)} />)}</div>
          <CompareSection title="제품 기본 정보" />
          <SwitchOverviewRow label="사료 형태" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'feedType')} candidateValue={(item) => overviewValue(item.product, 'feedType')} />
          <SwitchOverviewRow label="대상 연령" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'lifeStage')} candidateValue={(item) => overviewValue(item.product, 'lifeStage')} />
          {!collapseTargets ? <SwitchOverviewRow label="제품 표기 대상" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'targets')} candidateValue={(item) => overviewValue(item.product, 'targets')} /> : null}
          {!collapseFeatures ? <SwitchOverviewRow label="제품 특징" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'features')} candidateValue={(item) => overviewValue(item.product, 'features')} /> : null}
          <CompareSection title="레시피 · 판매 정보" note="사용 규격과 제품의 판매 규격을 구분해 표시합니다." />
          <SwitchOverviewRow label="레시피 종류" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'recipeFamilies')} candidateValue={(item) => overviewValue(item.product, 'recipeFamilies')} />
          {[currentProduct, ...items.map(item => item.product)].some(product => product.recipe_details.length) ? <SwitchOverviewRow label="주요 레시피" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'recipeDetails')} candidateValue={(item) => overviewValue(item.product, 'recipeDetails')} /> : null}
          {needsComposition ? <SwitchOverviewRow label="원료 구성" currentProduct={currentProduct} items={items} currentValue={renderComposition} candidateValue={item => renderComposition(item.product)} /> : null}
          <SwitchOverviewRow label="Grain-Free 표기" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'grainFree')} candidateValue={(item) => overviewValue(item.product, 'grainFree')} />
          <SwitchOverviewRow label="판매 규격" currentProduct={currentProduct} items={items} currentValue={(product) => overviewValue(product, 'packages')} candidateValue={(item) => overviewValue(item.product, 'packages')} />
          <SwitchOverviewRow label="제조국" currentProduct={currentProduct} items={items} currentValue={renderCountry} candidateValue={(item) => renderCountry(item.product)} />
          <CompareSection title="선택한 조건" note="조건 확인 결과는 후보에만 표시합니다." />
          <SwitchOverviewRow label="후보 조건 확인" currentProduct={currentProduct} items={items} currentValue={() => <BaselineSummary />} candidateValue={(item) => <RelationSummary item={item} />} />
        </div>

        {mobileCandidate ? <div className="compare-switch-mobile-overview">
          <div className="compare-mobile-head-grid">
            <MobileProductHead role="현재 사료 · 기준" product={currentProduct} variantText={currentVariantText || '사용 규격 모름'} />
            <MobileProductHead role="표시 중인 후보" product={mobileCandidate.product} onDetail={() => openDetail(mobileCandidate.product.product_id)} onRemove={() => removeComparedProduct(mobileCandidate.product.product_id)} />
          </div>
          <CompareSection title="제품 기본 정보" />
          <MobileOverviewRow label="사료 형태" current={overviewValue(currentProduct, 'feedType')} candidate={overviewValue(mobileCandidate.product, 'feedType')} />
          <MobileOverviewRow label="대상 연령" current={overviewValue(currentProduct, 'lifeStage')} candidate={overviewValue(mobileCandidate.product, 'lifeStage')} />
          {!collapseTargets ? <MobileOverviewRow label="제품 표기 대상" current={overviewValue(currentProduct, 'targets')} candidate={overviewValue(mobileCandidate.product, 'targets')} /> : null}
          {!collapseFeatures ? <MobileOverviewRow label="제품 특징" current={overviewValue(currentProduct, 'features')} candidate={overviewValue(mobileCandidate.product, 'features')} /> : null}
          <CompareSection title="레시피 · 판매 정보" note="사용 규격은 머리의 현재 사료 정보에 별도로 표시합니다." />
          <MobileOverviewRow label="레시피 종류" current={overviewValue(currentProduct, 'recipeFamilies')} candidate={overviewValue(mobileCandidate.product, 'recipeFamilies')} />
          {[currentProduct, mobileCandidate.product].some(product => product.recipe_details.length) ? <MobileOverviewRow label="주요 레시피" current={overviewValue(currentProduct, 'recipeDetails')} candidate={overviewValue(mobileCandidate.product, 'recipeDetails')} /> : null}
          {needsComposition ? <MobileOverviewRow label="원료 구성" current={renderComposition(currentProduct)} candidate={renderComposition(mobileCandidate.product)} /> : null}
          <MobileOverviewRow label="Grain-Free 표기" current={overviewValue(currentProduct, 'grainFree')} candidate={overviewValue(mobileCandidate.product, 'grainFree')} />
          <MobileOverviewRow label="판매 규격" current={overviewValue(currentProduct, 'packages')} candidate={overviewValue(mobileCandidate.product, 'packages')} />
          <MobileOverviewRow label="제조국" current={renderCountry(currentProduct)} candidate={renderCountry(mobileCandidate.product)} />
          <CompareSection title="선택한 조건" note="조건 확인 결과는 후보에만 표시합니다." />
          <MobileOverviewRow label="후보 조건 확인" current={<BaselineSummary />} candidate={<RelationSummary item={mobileCandidate} />} />
        </div> : null}
      </> : switchNutrition && currentProduct && mobileCandidate ? <>
        <div className="compare-switch-nutrition-notices">
          {currentVariantLookupFailed ? <div className="compare-state is-error" role="alert"><p>영양 수치는 그대로 표시합니다. 수치를 확인한 포장 용량은 다시 불러올 수 있습니다.</p><button type="button" onClick={retryCurrentEvidencePackage}>현재 사료 포장 용량 다시 불러오기</button></div> : null}
          {activeCurrentNutritionError ? <div className="compare-state is-error" role="alert"><p>{activeCurrentNutritionError}</p><button type="button" onClick={() => { focusActiveEvidenceTab(); currentNutritionLoadedProductRef.current = null; currentNutritionErrorProductRef.current = null; setCurrentNutritionError(null); setCurrentNutritionLoading(true); setCurrentNutritionReload((value) => value + 1) }}>현재 사료 다시 시도</button></div> : null}
          {activeNutritionError ? <div className="compare-state is-error" role="alert"><p>후보 영양 정보를 불러오지 못했습니다.</p><button type="button" onClick={retryCandidateNutrition}>후보 다시 시도</button></div> : null}
        </div>
        <div className="compare-switch-mobile-nutrition compare-mobile-two-product-nutrition">
          {renderMobileCandidatePicker()}
          <table className="compare-mobile-two-product-table compare-mobile-two-product-nutrition-table">
            <caption className="compare-mobile-two-product-visually-hidden">현재 사료와 선택한 후보의 영양 비교</caption>
            <thead className="compare-mobile-two-product-key">
              <tr className="compare-nutrition-photos">
                <td headers="compare-mobile-switch-current">
                  {currentProduct.display_image_url ? <img src={currentProduct.display_image_url} alt="" /> : <div className="compare-image-placeholder">이미지 없음</div>}
                </td>
                <td headers="compare-mobile-switch-candidate">
                  {mobileCandidate.product.display_image_url ? <img src={mobileCandidate.product.display_image_url} alt="" /> : <div className="compare-image-placeholder">이미지 없음</div>}
                </td>
              </tr>
              <tr>
                <th id="compare-mobile-switch-current" scope="col">
                  <span className="compare-mobile-two-product-slot">현재 사료 · 기준</span>
                  <span className="compare-mobile-two-product-key-brand">{currentProduct.brand}</span>
                  <strong>{currentProduct.canonical_name}</strong>
                </th>
                <th id="compare-mobile-switch-candidate" scope="col">
                  <span className="compare-mobile-two-product-slot">후보</span>
                  <span className="compare-mobile-two-product-key-brand">{mobileCandidate.product.brand}</span>
                  <strong>{mobileCandidate.product.canonical_name}</strong>
                </th>
              </tr>
              <tr className="compare-nutrition-actions">
                <td headers="compare-mobile-switch-current"><small className="compare-mobile-switch-use-package">{currentUsePackageLabel(currentVariantId, currentVariantText)}</small></td>
                <td headers="compare-mobile-switch-candidate">
                  <div className="compare-mobile-two-product-actions">
                    <button type="button" aria-label={`${mobileCandidate.product.brand} ${mobileCandidate.product.canonical_name} 상세 보기`} data-compare-detail={mobileCandidate.product.product_id} onClick={() => openDetail(mobileCandidate.product.product_id)}>상세 보기</button>
                    <button type="button" aria-label={`${mobileCandidate.product.brand} ${mobileCandidate.product.canonical_name} 비교에서 제거`} onClick={() => removeComparedProduct(mobileCandidate.product.product_id)}>제거</button>
                  </div>
                </td>
              </tr>
            </thead>
            <MobileSwitchNutritionField fieldKey="energy" label="열량" tone="metric" current={<CurrentNutritionMetric evidenceField="energy" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => <EnergyComparisonValue showGraph={showEnergyGraph} detail={row} scale={switchEnergyScale} text={comparableEnergy(row)} />, '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={<>{nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="energy"><EnergyComparisonValue showGraph={showEnergyGraph} detail={row} scale={switchEnergyScale} text={comparableEnergy(row)} /></NutritionValue>, '영양 자료 없음')}{energyDifference(mobileCandidate.product.product_id)}</>} />
            {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, nutritionByProduct.get(mobileCandidate.product.product_id)], 'protein') ? <MobileSwitchNutritionField fieldKey="protein" label="조단백질" tone="metric" current={<CurrentNutritionMetric evidenceField="protein" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'protein', row.protein_pct, row.protein_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="protein">{formatStandardNutrient(row, 'protein', row.protein_pct, row.protein_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
            {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, nutritionByProduct.get(mobileCandidate.product.product_id)], 'fat') ? <MobileSwitchNutritionField fieldKey="fat" label="조지방" tone="metric" current={<CurrentNutritionMetric evidenceField="fat" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'fat', row.fat_pct, row.fat_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="fat">{formatStandardNutrient(row, 'fat', row.fat_pct, row.fat_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
            {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, nutritionByProduct.get(mobileCandidate.product.product_id)], 'fiber') ? <MobileSwitchNutritionField fieldKey="fiber" label="조섬유" tone="metric" current={<CurrentNutritionMetric evidenceField="fiber" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'fiber', row.fiber_pct, row.fiber_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="fiber">{formatStandardNutrient(row, 'fiber', row.fiber_pct, row.fiber_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
            {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, nutritionByProduct.get(mobileCandidate.product.product_id)], 'moisture') ? <MobileSwitchNutritionField fieldKey="moisture" label="수분" tone="metric" current={<CurrentNutritionMetric evidenceField="moisture" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'moisture', row.moisture_pct, row.moisture_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="moisture">{formatStandardNutrient(row, 'moisture', row.moisture_pct, row.moisture_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
            {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, nutritionByProduct.get(mobileCandidate.product.product_id)], 'ash') ? <MobileSwitchNutritionField fieldKey="ash" label="조회분" tone="metric" current={<CurrentNutritionMetric evidenceField="ash" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'ash', row.ash_pct, row.ash_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="ash">{formatStandardNutrient(row, 'ash', row.ash_pct, row.ash_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
            {switchAdditionalNutrientKeys.map((key) => <MobileSwitchNutritionField key={key} fieldKey={`additional-${key}`} label={additionalNutrientLabel(key, [...(currentNutrition ? [currentNutrition] : []), ...nutrition])} tone="metric" current={<CurrentNutritionMetric evidenceField="additional_nutrients" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatAdditionalNutrient(additionalNutrient(row, key)), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="additional_nutrients">{formatAdditionalNutrient(additionalNutrient(row, key))}</NutritionValue>, '영양 자료 없음')} />)}
            {hasSwitchBasisSpecificNutrition ? basisNutritionGroups([currentNutrition, nutritionByProduct.get(mobileCandidate.product.product_id)]).map(({ basis, keys }) => <Fragment key={basis}>
              <MobileTwoProductSection title={basisNutritionTitle(basis)} />
              {keys.map(key => <MobileSwitchNutritionField key={key} fieldKey={`basis-${basis}-${key}`} label={BASIS_NUTRIENT_LABELS[key] ?? key} tone="metric" current={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, row => basisNutritionValue(row, basis, key), '—')} candidate={nutritionLoadValue(nutritionByProduct.get(mobileCandidate.product.product_id), nutritionLoading, activeNutritionError, row => basisNutritionValue(row, basis, key), '—')} />)}
            </Fragment>) : null}
            <MobileSwitchNutritionField fieldKey="scope" label="원래 표기·자료" tone="context" current={currentNutritionLoading ? '조회 중' : activeCurrentNutritionError ? '조회 실패' : currentNutrition ? <NutritionScope detail={currentNutrition} variants={currentVariants} failed={currentVariantLookupFailed} loading={currentVariantsLoading} /> : '영양 자료 없음'} candidate={nutritionLoading ? '조회 중' : activeNutritionError ? '조회 실패' : nutritionByProduct.get(mobileCandidate.product.product_id) ? <NutritionScope detail={nutritionByProduct.get(mobileCandidate.product.product_id)} variants={variantsByProduct[mobileCandidate.product.product_id]} failed={variantLookupFailures.includes(mobileCandidate.product.product_id)} loading={variantsLoading} /> : '영양 자료 없음'} />
          </table>
        </div>

        <div className="compare-table compare-switch-nutrition-desktop" style={{ '--compare-count': items.length + 1 } as CSSProperties}>
          <div className="compare-head-row" style={{ '--compare-count': items.length + 1 } as CSSProperties}><div className="compare-corner">비교 항목</div><CurrentProductHead product={currentProduct} variantText={currentVariantText} />{items.map((item) => <ProductHead key={item.product.product_id} item={item} roleLabel="후보" onRemove={() => removeComparedProduct(item.product.product_id)} onDetail={() => openDetail(item.product.product_id)} />)}</div>
          <NutritionIdentity products={[currentProduct, ...items.map((item) => item.product)]} hasCurrent />
          <CompareSection title="영양 성분" />
          <SwitchOverviewRow label="열량" currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="energy" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => <EnergyComparisonValue showGraph={showEnergyGraph} detail={row} scale={switchEnergyScale} text={comparableEnergy(row)} />, '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => <>{nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="energy"><EnergyComparisonValue showGraph={showEnergyGraph} detail={row} scale={switchEnergyScale} text={comparableEnergy(row)} /></NutritionValue>, '영양 자료 없음')}{energyDifference(item.product.product_id)}</>} />
          {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, ...nutrition], 'protein') ? <SwitchOverviewRow label="조단백질" currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="protein" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'protein', row.protein_pct, row.protein_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="protein">{formatStandardNutrient(row, 'protein', row.protein_pct, row.protein_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
          {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, ...nutrition], 'fat') ? <SwitchOverviewRow label="조지방" currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="fat" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'fat', row.fat_pct, row.fat_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="fat">{formatStandardNutrient(row, 'fat', row.fat_pct, row.fat_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
          {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, ...nutrition], 'fiber') ? <SwitchOverviewRow label="조섬유" currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="fiber" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'fiber', row.fiber_pct, row.fiber_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="fiber">{formatStandardNutrient(row, 'fiber', row.fiber_pct, row.fiber_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
          {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, ...nutrition], 'moisture') ? <SwitchOverviewRow label="수분" currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="moisture" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'moisture', row.moisture_pct, row.moisture_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="moisture">{formatStandardNutrient(row, 'moisture', row.moisture_pct, row.moisture_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
          {currentNutritionLoading || nutritionLoading || Boolean(activeCurrentNutritionError || activeNutritionError) || hasStandardNutrient([currentNutrition, ...nutrition], 'ash') ? <SwitchOverviewRow label="조회분" currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="ash" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatStandardNutrient(row, 'ash', row.ash_pct, row.ash_qualifier), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="ash">{formatStandardNutrient(row, 'ash', row.ash_pct, row.ash_qualifier)}</NutritionValue>, '영양 자료 없음')} /> : null}
          {switchAdditionalNutrientKeys.map((key) => <SwitchOverviewRow key={key} label={additionalNutrientLabel(key, [...(currentNutrition ? [currentNutrition] : []), ...nutrition])} currentProduct={currentProduct} items={items} tone="metric" currentValue={() => <CurrentNutritionMetric evidenceField="additional_nutrients" value={nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, (row) => formatAdditionalNutrient(additionalNutrient(row, key)), '영양 자료 없음')} detail={currentNutrition} variants={currentVariants} currentVariantId={currentVariantId} variantFailed={currentVariantLookupFailed} variantLoading={currentVariantsLoading} />} candidateValue={(item) => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, (row) => <NutritionValue detail={row} field="additional_nutrients">{formatAdditionalNutrient(additionalNutrient(row, key))}</NutritionValue>, '영양 자료 없음')} />)}
          {hasSwitchBasisSpecificNutrition ? basisNutritionGroups([currentNutrition, ...nutrition]).map(({ basis, keys }) => <Fragment key={basis}>
            <CompareSection title={basisNutritionTitle(basis)} />
            {keys.map(key => <SwitchOverviewRow key={key} label={BASIS_NUTRIENT_LABELS[key] ?? key} currentProduct={currentProduct} items={items} tone="metric" currentValue={() => nutritionLoadValue(currentNutrition, currentNutritionLoading, activeCurrentNutritionError, row => basisNutritionValue(row, basis, key), '—')} candidateValue={item => nutritionLoadValue(nutritionByProduct.get(item.product.product_id), nutritionLoading, activeNutritionError, row => basisNutritionValue(row, basis, key), '—')} />)}
          </Fragment>) : null}
          <SwitchOverviewRow label="원래 표기·자료" currentProduct={currentProduct} items={items} tone="context" currentValue={() => currentNutritionLoading ? '조회 중' : activeCurrentNutritionError ? '조회 실패' : currentNutrition ? <NutritionScope detail={currentNutrition} variants={currentVariants} failed={currentVariantLookupFailed} loading={currentVariantsLoading} /> : '영양 자료 없음'} candidateValue={(item) => nutritionLoading ? '조회 중' : activeNutritionError ? '조회 실패' : nutritionByProduct.get(item.product.product_id) ? <NutritionScope detail={nutritionByProduct.get(item.product.product_id)} variants={variantsByProduct[item.product.product_id]} failed={variantLookupFailures.includes(item.product.product_id)} loading={variantsLoading} /> : '영양 자료 없음'} />
        </div>
      </> : currentProduct && tab === 'ingredients' ? <>
        {currentIngredientsError && currentIngredientsFailed.current === currentProduct.product_id ? <div className="compare-state is-error" role="alert"><p>{currentIngredientsError} 후보 자료는 그대로 표시합니다.</p><button type="button" onClick={() => { focusActiveEvidenceTab(); currentIngredientsFailed.current = null; setCurrentIngredientsError(null); setCurrentIngredientsReload((value) => value + 1) }}>현재 사료 다시 시도</button></div> : null}
        <div className="compare-table compare-ingredient-wide" style={{ '--compare-count': items.length + 1 } as CSSProperties}>
          <div className="compare-head-row"><div className="compare-corner">비교 항목</div><CurrentProductHead product={currentProduct} variantText={currentVariantText} />{items.map((item) => <ProductHead key={item.product.product_id} item={item} roleLabel="후보" onRemove={() => removeComparedProduct(item.product.product_id)} onDetail={() => openDetail(item.product.product_id)} />)}</div>
          <CompareSection title="원재료" note="원문을 확인하며 현재 사료와 같은 점·다른 점을 살펴보세요." />
          {ingredientAvoidTerms.length ? <CatalogIngredientNotice load={ingredientLoad} /> : null}
          {ingredientAvoidTerms.map(term => <SwitchOverviewRow key={term} label={`${INGREDIENT_AVOID_LABELS[term] ?? term} 확인 결과`} currentProduct={currentProduct} items={items} currentValue={product => renderIngredientAvoidance(product, term)} candidateValue={item => renderIngredientAvoidance(item.product, term)} />)}
          <SwitchOverviewRow label="세부 원료 표시" currentProduct={currentProduct} items={items}
            currentValue={() => currentIngredientsLoading ? '불러오는 중' : currentIngredientsError ? '조회 실패' : currentIngredients ? renderIngredientReading(currentProduct, currentIngredients, currentIngredientPackageReference) : '원재료 자료 없음'}
            candidateValue={(item) => ingredientsLoading ? '불러오는 중' : activeIngredientsError ? '조회 실패' : ingredientsByProduct.has(item.product.product_id) ? renderIngredientReading(item.product, ingredientsByProduct.get(item.product.product_id)) : '원재료 자료 없음'} />
          <SwitchOverviewRow label="직접 확인 원료" currentProduct={currentIngredientProduct ?? currentProduct} items={items} currentValue={(product) => product.direct_evidence_ingredient_terms == null ? ingredientLoad?.status === 'error' ? '조회 실패' : '불러오는 중' : labels(product.direct_evidence_ingredient_terms, RECIPE_LABELS)} candidateValue={(item) => item.product.direct_evidence_ingredient_terms == null ? ingredientLoad?.status === 'error' ? '조회 실패' : '불러오는 중' : labels(item.product.direct_evidence_ingredient_terms, RECIPE_LABELS)} />
          <SwitchOverviewRow label="향미 연관 원료" currentProduct={currentIngredientProduct ?? currentProduct} items={items} currentValue={(product) => product.flavor_associated_ingredient_terms == null ? ingredientLoad?.status === 'error' ? '조회 실패' : '불러오는 중' : labels(product.flavor_associated_ingredient_terms, RECIPE_LABELS)} candidateValue={(item) => item.product.flavor_associated_ingredient_terms == null ? ingredientLoad?.status === 'error' ? '조회 실패' : '불러오는 중' : labels(item.product.flavor_associated_ingredient_terms, RECIPE_LABELS)} />
          <SwitchOverviewRow label="원재료 자료" currentProduct={currentProduct} items={items} currentValue={() => currentIngredientsLoading ? '불러오는 중' : currentIngredientsError ? '조회 실패' : <IngredientSourceDisclosure row={currentIngredients ?? undefined} context={currentIngredientPackageReference ? PACKAGE_INGREDIENT_REFERENCE : ingredientDetailContext(currentIngredients ?? undefined, currentVariants, currentVariantLookupFailed, currentVariantsLoading)} />} candidateValue={(item) => ingredientsLoading ? '불러오는 중' : activeIngredientsError ? '조회 실패' : <IngredientSourceDisclosure row={ingredientsByProduct.get(item.product.product_id)} context={ingredientDetailContext(ingredientsByProduct.get(item.product.product_id), variantsByProduct[item.product.product_id], variantLookupFailures.includes(item.product.product_id), variantsLoading)} />} />
        </div>
      </> : <>
        {items.length > 2 && tab === 'nutrition' ? renderMobileGeneralPairPicker() : null}
        {twoProductOverview ? <MobileTwoProductOverview renderCountry={renderCountry} items={mobilePairItems} onDetail={openDetail} onRemove={removeComparedProduct} renderComposition={needsComposition ? renderComposition : undefined} /> : null}
        {twoProductNutrition ? <MobileTwoProductNutrition items={mobilePairItems} nutrition={mobilePairNutrition} nutritionByProduct={nutritionByProduct} additionalNutrientKeys={mobilePairAdditionalNutrientKeys} variantsByProduct={variantsByProduct} variantLookupFailures={variantLookupFailures} variantsLoading={variantsLoading} hasBasisSpecificNutrition={mobilePairHasBasisSpecificNutrition} showEnergyGraph={showEnergyGraph} onDetail={openDetail} onRemove={removeComparedProduct} /> : null}
        <div className={`compare-table${tab === 'ingredients' ? ' compare-ingredient-wide' : ''}${twoProductOverview ? ' compare-two-product-overview-desktop' : ''}${twoProductNutrition ? ' compare-two-product-nutrition-desktop' : ''}`} style={{ '--compare-count': items.length } as CSSProperties}>
        <div className="compare-head-row"><div className="compare-corner">비교 항목</div>{items.map((item) => <ProductHead key={item.product.product_id} item={item} roleLabel={currentProduct ? '후보' : undefined} onRemove={() => removeComparedProduct(item.product.product_id)} onDetail={() => openDetail(item.product.product_id)} />)}</div>
        {tab === 'overview' ? <>
          {items.some(hasRelationData) ? <>
            <CompareRow label="선택한 조건과 비교" items={items} render={(item) => <RelationSummary item={item} />} />
          </> : null}
          <CompareSection title="제품 기본 정보" />
          <CompareRow label="사료 형태" items={items} render={(item) => overviewValue(item.product, 'feedType')} />
          <CompareRow label="대상 연령" items={items} render={(item) => overviewValue(item.product, 'lifeStage')} />
          {!collapseTargets ? <CompareRow label="제품 표기 대상" items={items} render={(item) => overviewValue(item.product, 'targets')} /> : null}
          {!collapseFeatures ? <CompareRow label="제품 특징" items={items} render={(item) => overviewValue(item.product, 'features')} /> : null}
          <CompareSection title="레시피 · 판매 정보" />
          <CompareRow label="레시피 종류" items={items} render={(item) => overviewValue(item.product, 'recipeFamilies')} />
          {items.some(item => item.product.recipe_details.length) ? <CompareRow label="주요 레시피" items={items} render={(item) => overviewValue(item.product, 'recipeDetails')} /> : null}
          {needsComposition ? <CompareRow label="원료 구성" items={items} render={item => renderComposition(item.product)} /> : null}
          <CompareRow label="Grain-Free 표기" items={items} render={(item) => overviewValue(item.product, 'grainFree')} />
          <CompareRow label="판매 규격" items={items} render={(item) => overviewValue(item.product, 'packages')} />
          <CompareRow label="제조국" items={items} render={(item) => renderCountry(item.product)} />
        </> : null}

        {tab === 'nutrition' && !nutritionLoading && !activeNutritionError ? <>
          <NutritionIdentity products={items.map((item) => item.product)} />
          <CompareSection title="영양 성분" />
          <CompareRow label="열량" items={items} tone="metric" render={(item) => { const row = nutritionByProduct.get(item.product.product_id); if (!row) return '미확인'; return <NutritionValue detail={row} field="energy"><EnergyComparisonValue showGraph={showEnergyGraph} detail={row} scale={generalEnergyScale} text={comparableEnergy(row)} /></NutritionValue> }} />
          {hasStandardNutrient(nutrition, 'protein') ? <CompareRow label="조단백질" items={items} tone="metric" render={(item) => { const row = nutritionByProduct.get(item.product.product_id); return <NutritionValue detail={row} field="protein">{formatStandardNutrient(row, 'protein', row?.protein_pct, row?.protein_qualifier)}</NutritionValue> }} /> : null}
          {hasStandardNutrient(nutrition, 'fat') ? <CompareRow label="조지방" items={items} tone="metric" render={(item) => { const row = nutritionByProduct.get(item.product.product_id); return <NutritionValue detail={row} field="fat">{formatStandardNutrient(row, 'fat', row?.fat_pct, row?.fat_qualifier)}</NutritionValue> }} /> : null}
          {hasStandardNutrient(nutrition, 'fiber') ? <CompareRow label="조섬유" items={items} tone="metric" render={(item) => { const row = nutritionByProduct.get(item.product.product_id); return <NutritionValue detail={row} field="fiber">{formatStandardNutrient(row, 'fiber', row?.fiber_pct, row?.fiber_qualifier)}</NutritionValue> }} /> : null}
          {hasStandardNutrient(nutrition, 'moisture') ? <CompareRow label="수분" items={items} tone="metric" render={(item) => { const row = nutritionByProduct.get(item.product.product_id); return <NutritionValue detail={row} field="moisture">{formatStandardNutrient(row, 'moisture', row?.moisture_pct, row?.moisture_qualifier)}</NutritionValue> }} /> : null}
          {hasStandardNutrient(nutrition, 'ash') ? <CompareRow label="조회분" items={items} tone="metric" render={(item) => { const row = nutritionByProduct.get(item.product.product_id); return <NutritionValue detail={row} field="ash">{formatStandardNutrient(row, 'ash', row?.ash_pct, row?.ash_qualifier)}</NutritionValue> }} /> : null}
          {additionalNutrientKeys.map((key) => <CompareRow key={key} label={additionalNutrientLabel(key, nutrition)} items={items} tone="metric" render={(item) => <NutritionValue detail={nutritionByProduct.get(item.product.product_id)} field="additional_nutrients">{formatAdditionalNutrient(additionalNutrient(nutritionByProduct.get(item.product.product_id), key))}</NutritionValue>} />)}
          {hasBasisSpecificNutrition ? basisNutritionGroups(nutrition).map(({ basis, keys }) => <Fragment key={basis}>
            <CompareSection title={basisNutritionTitle(basis)} />
            {keys.map(key => <CompareRow key={key} label={BASIS_NUTRIENT_LABELS[key] ?? key} items={items} tone="metric" render={item => basisNutritionValue(nutritionByProduct.get(item.product.product_id), basis, key)} />)}
          </Fragment>) : null}
          <CompareRow label="원래 표기·자료" items={items} tone="context" render={(item) => <NutritionScope detail={nutritionByProduct.get(item.product.product_id)} variants={variantsByProduct[item.product.product_id]} failed={variantLookupFailures.includes(item.product.product_id)} loading={variantsLoading} />} />
        </> : null}

        {tab === 'ingredients' ? <CatalogIngredientNotice load={ingredientLoad} /> : null}
        {tab === 'ingredients' ? ingredientAvoidTerms.map(term => <CompareRow key={term} label={`${INGREDIENT_AVOID_LABELS[term] ?? term} 확인 결과`} items={items} render={item => renderIngredientAvoidance(item.product, term)} />) : null}
        {tab === 'ingredients' && !ingredientsLoading && !activeIngredientsError ? <>
          <CompareSection title="원재료" />
          <CompareRow label="세부 원료 표시" items={items} render={(item) => renderIngredientReading(item.product, ingredientsByProduct.get(item.product.product_id))} />
          <CompareRow label="직접 확인 원료" items={items} render={(item) => item.product.direct_evidence_ingredient_terms == null ? ingredientLoad?.status === 'error' ? '조회 실패' : '불러오는 중' : labels(item.product.direct_evidence_ingredient_terms, RECIPE_LABELS)} />
          <CompareRow label="향미 연관 원료" items={items} render={(item) => item.product.flavor_associated_ingredient_terms == null ? ingredientLoad?.status === 'error' ? '조회 실패' : '불러오는 중' : labels(item.product.flavor_associated_ingredient_terms, RECIPE_LABELS)} />
          <CompareRow label="원재료 자료" items={items} render={(item) => <IngredientSourceDisclosure row={ingredientsByProduct.get(item.product.product_id)} context={ingredientDetailContext(ingredientsByProduct.get(item.product.product_id), variantsByProduct[item.product.product_id], variantLookupFailures.includes(item.product.product_id), variantsLoading)} />} />
        </> : null}
      </div></>}
      </div>
    </section>

  const sharedProductIds = items.map(({ product }) => product.product_id).join(',')
  function comparisonShareUrl() {
    const url = new URL(window.location.pathname, window.location.origin)
    url.search = new URLSearchParams({ view: 'workspace', mode: 'lookup', compare: sharedProductIds, compareOpen: '1' }).toString()
    return url.href
  }

  return <main ref={comparisonRef} className={stageClassName}>
    <header className="compare-header"><div><h1 ref={switchCompare ? switchCompareHeadingRef : generalHeadingRef} tabIndex={switchCompare || generalHeadingRef ? -1 : undefined}>{switchCompare ? '현재 사료와 비교' : singleGeneralProduct ? '담은 제품 정보' : '제품 비교'}</h1><p>{headerCopy}</p>{reviewShortcut}</div><button type="button" onClick={onClose}>{switchCompare ? '← 후보 목록으로' : '← 제품 목록으로'}</button></header>
    {!switchCompare && !switchDetailNavigation && items.length > 1 ? <PublicLinkCopy key={sharedProductIds} getUrl={comparisonShareUrl} title="담은 제품 비교 링크 복사" linkLabel="비교 링크" copiedMessage="비교 링크를 복사했습니다."
      hint={`담은 제품 ${items.length}개만 포함됩니다. 적용한 조건과 검색어는 포함되지 않습니다.`} /> : null}
    <DecisionPurposeSummary purpose={decisionPurpose} compact />
    {sourceViewLabel ? <p className="source-view-context">{sourceViewLabel} · 목록을 나눈 기준이며 비교 제품의 품질이나 적합성을 뜻하지 않습니다.</p> : null}
    <nav className="compare-tabs" aria-label="비교 항목" role="tablist">{TABS.map(([key, label], index) => <button
      key={key} id={`compare-tab-${key}`} role="tab" aria-selected={tab === key} aria-controls={`compare-panel-${key}`} tabIndex={tab === key ? 0 : -1}
      className={tab === key ? 'is-active' : ''} type="button" ref={(node) => { tabRefs.current[index] = node }} onKeyDown={(event) => onTabKeyDown(event, index)} onClick={() => selectTab(key)}
    >{label}</button>)}</nav>
    {TABS.filter(([key]) => key !== tab).map(([key]) => <div key={key} id={`compare-panel-${key}`} role="tabpanel" aria-labelledby={`compare-tab-${key}`} hidden />)}

    {energyCriteriaLoad ? <div className={`compare-state${energyCriteriaLoad.failed ? ' is-error' : ''}`} role={energyCriteriaLoad.failed ? 'alert' : 'status'}>
      <p>{energyCriteriaLoad.failed ? '선택한 열량 조건의 자료를 불러오지 못했습니다. 비교 목록과 다른 자료는 그대로입니다.' : '선택한 열량 조건을 확인하는 중입니다.'}</p>
      {energyCriteriaLoad.failed ? <button type="button" onClick={() => {
        tabRefs.current[TABS.findIndex(([key]) => key === tab)]?.focus({ preventScroll: true })
        energyCriteriaLoad.onRetry()
      }}>열량 조건 자료 다시 불러오기</button> : null}
    </div> : null}
    {tab === 'overview' && catalogPackages?.status === 'error' ? <div className="compare-state is-error">
      <p role="status">판매 규격 목록을 불러오지 못했습니다. 확인된 대표 규격은 그대로 표시됩니다.</p>
      <button type="button" onClick={() => { focusActiveEvidenceTab(); catalogPackages.onRetry() }}>판매 규격 다시 불러오기</button>
    </div> : null}
    {failedVisibleEvidencePackages ? (variantsLoading
      ? <div className="compare-state" role="status">포장 용량 다시 확인 중입니다.</div>
      : <div className="compare-state is-error" role="alert">
        <p>자료를 확인한 포장 용량 일부를 불러오지 못했습니다. 확인된 자료는 그대로 표시합니다.</p>
        <button type="button" onClick={retryEvidencePackages}>자료를 확인한 포장 용량 다시 불러오기</button>
      </div>) : null}
    {tab === 'nutrition' && activeNutritionError && !switchNutrition ? <div className="compare-state is-error" role="alert"><p>{activeNutritionError}</p><button type="button" onClick={retryCandidateNutrition}>다시 시도</button></div> : null}
    {tab === 'nutrition' && nutritionLoading && !switchNutrition ? <div className="compare-state">영양 정보를 불러오는 중입니다.</div> : null}

    {showOverviewSummary ? <section {...panelProps}>
      <div className="compare-highlights-desktop">{renderHighlights(items, currentProduct ?? undefined)}</div>
      <div className="compare-highlights-mobile" ref={mobileOverviewRef}>
        {currentProduct ? renderMobileCandidatePicker() : renderMobileGeneralPairPicker()}
        {renderHighlights(currentProduct ? mobileCandidate ? [mobileCandidate] : [] : mobilePairItems, currentProduct ?? undefined)}
      </div>
      {comparisonTable}
    </section> : comparisonTable}
    {reviewActions ? <section className="compare-review-actions" aria-label="검토한 후보 남기기">{items.filter(item => !mobileViewport || displayedIds.includes(item.product.product_id)).map((item) => <div key={item.product.product_id}>{reviewActions(item.product)}</div>)}</section> : null}
    {reviewSummary}
  </main>
}
