import './switch-consumer-flow.css'
import IngredientComposition from './IngredientComposition'
import { CatalogIngredientNotice, useCatalogIngredients, type CatalogIngredientLoad } from './catalog-ingredients'
import SiteHeader from './SiteHeader'
import { JourneyMemo, JourneyRecordsPanel, JourneyRecordsShortcut, JourneyDialog, JourneyCopy, JourneyRecoveryCopy, JourneyClearError, openJourneyRecords, retainedCandidateHeadingId } from './JourneyReview'
import { readJourneyRecords, writeJourneyRecords, saveConfirmedSwitch, removeConfirmedSwitch, removeRetainedCandidate, journeyRecordsStorageAvailable, clearJourneyRecords, hasJourneyWork, sameDecisionPurpose, type JourneyRecords, type JourneyContext, type RetainedCandidate, type JourneyPendingIntake } from './journey-records'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { CompareItem } from './CompareView'
import CompareRoute from './CompareRoute'
import ProductDetailRoute from './ProductDetailRoute'
import { useIngredientListReasons, IngredientListReason, IngredientReasonStatus } from './IngredientListReason'
import { DecisionPurposeEditor, DecisionPurposeSummary } from './DecisionPurpose'
import IngredientSourceFilterPanel from './IngredientSourceFilter'
import CandidateExplanationView from './CandidateExplanation'
import { candidateExplanation } from './candidate-explanation'
import { candidateIngredientSummary, hasUnspecifiedAvoidanceIngredient, ingredientAvoidanceWording } from './ingredient-disclosure'
import { SOURCE_FILTERS, matchesSourceFilter, sourceFilterLabel, type IngredientSourceFilter } from './ingredient-source-filter'
import { useSwitchEnergy, useEnergyPackages, switchEnergyDifference, keepsLowerEnergyCandidate, EnergyEvidence, CandidateEnergy } from './switch-energy'
import { energyText, usableEnergy } from './energy-refine'
import {
  createDecisionSearchRun,
  recordProductConsideration,
  recordExplicitDecision,
  isDecisionCollectionEnabled,
  type ExplicitDecisionInput,
  type ExplicitDecisionKind,
  type ConsiderationSignal,
  type DecisionCriterion,
} from './analytics'
import {
  fetchProductVariants,
  type CatalogProduct,
  type ListIngredientSource,
  type ProductVariant,
} from './api'
import { hasRepresentativePackageOnly, lookupCatalog, lookupQueryWithoutPackage, matchingPackageLabels, toggleValue, type SwitchSearchState as SearchState } from './search'
import {
  createInitialSwitchSession,
  switchSelectionKey,
  type SwitchHistoryAction,
  type SwitchHistoryEntry,
  type SwitchSessionState,
  type SwitchSessionUpdate,
  type SwitchStep,
} from './switch-session'
import {
  beginSwitchExplicitScrollIntent,
  cancelSwitchExplicitScrollSettle,
  releaseSwitchExplicitScrollIntent,
  resetSwitchExplicitNavigationScroll,
  type SwitchExplicitScrollIntent,
  type SwitchExplicitScrollSettleHandle,
  type SwitchExplicitScrollTarget,
} from './switch-explicit-navigation-scroll'

const FEED_TYPES = [
  ['건식', '건식'],
  ['습식', '습식'],
  ['동결건조', '동결건조'],
] as const

const LIFE_STAGES = [
  ['kitten', '키튼'],
  ['adult', '성묘'],
  ['senior', '시니어'],
  ['all_life_stages', '전연령'],
  ['gestation_lactation_and_kitten', '임신·수유·키튼'],
] as const

const TARGETS = [
  ['indoor', '실내묘'],
  ['sterilized', '중성화묘'],
] as const

const FEATURES = [
  ['weight_management', '체중 관리'],
  ['stool', '변 상태'],
  ['hairball', '헤어볼'],
  ['digestive', '소화'],
  ['urinary', '요로'],
  ['skin_coat', '피부·피모'],
  ['dental', '덴탈'],
] as const

const RECIPE_FAMILIES = [
  ['poultry', '가금류'],
  ['meat', '육류'],
  ['fish', '생선'],
] as const

const FEED_TYPE_LABELS = Object.fromEntries(FEED_TYPES)
const LIFE_STAGE_LABELS = Object.fromEntries(LIFE_STAGES)
const TARGET_LABELS = Object.fromEntries(TARGETS)
const FEATURE_LABELS = Object.fromEntries(FEATURES)
const RECIPE_FAMILY_LABELS = Object.fromEntries(RECIPE_FAMILIES)

const RECIPE_DETAIL_LABELS: Record<string, string> = {
  carp: '잉어', crab: '게', duck_liver: '오리 간', pollock: '폴락', rockfish: '볼락류', sole: '가자미류(Sole)', squid: '오징어',
  eel: '장어', possum: '주머니쥐', veal: '송아지', beef_heart: '소 심장', lamb_heart: '양 심장', scallop: '가리비',
  chicken: '닭', duck: '오리', turkey: '칠면조', beef: '소', lamb: '양', rabbit: '토끼', salmon: '연어',
  tuna: '참치', herring: '청어', mackerel: '고등어', trout: '송어', cod: '대구', pork: '돼지', venison: '사슴',
  anchovy: '멸치', beef_liver: '소 간', bonito: '보니토(Bonito)', bream: '도미류(Bream)', cheese: '치즈',
  chicken_liver: '닭 간', coconut_oil: '코코넛오일', egg: '계란', goat: '염소', goose: '거위', green_mussel: '초록홍합',
  haddock: '해덕대구', hoki: '호키', kahawai: 'Kahawai', mussel: '홍합류', mutton: '양고기(Mutton)', pheasant: '꿩',
  poultry_hearts: '가금류 심장', poultry_liver: '가금류 간', pumpkin: '호박', quail: '메추리', rice: '쌀', rooster: '수탉',
  sardine: '정어리', sea_bass: '농어류(Sea bass)', sea_bream: '도미류(Sea bream)', shirasu: '치어(Shirasu)', shrimp: '새우',
  skipjack_tuna: '가다랑어(Skipjack tuna)', southern_blue_whiting: '남방청대구', tuna_roe: '참치알', wallaby: '왈라비',
  whitefish: '흰살생선', wild_boar: '야생 멧돼지',
}

const INGREDIENT_LABELS: Record<string, string> = {
  ...RECIPE_DETAIL_LABELS,
  poultry: '가금류',
  fish: '생선',
  sardine: '정어리',
  anchovy: '멸치',
  shrimp: '새우',
  egg: '계란',
}

const COUNTRY_LABELS: Record<string, string> = {
  KR: '한국',
  US: '미국',
  CA: '캐나다',
  GB: '영국',
  AU: '호주',
  NZ: '뉴질랜드',
  NL: '네덜란드',
  TH: '태국',
  DE: '독일',
  FR: '프랑스',
  IT: '이탈리아',
  CZ: '체코',
  AT: '오스트리아',
  JP: '일본',
}

const EMPTY_CRITERIA: SearchState = {
  feedType: '',
  lifeStage: '',
  officialTargets: [],
  features: [],
  recipeFamilies: [],
  grainFree: false,
}

type SecondaryMode = 'explore' | 'lookup'
type Option = readonly [string, string]
type ConditionSource = 'change' | 'keep'
type ConditionKind =
  | 'brand'
  | 'feedType'
  | 'lifeStage'
  | 'officialTarget'
  | 'feature'
  | 'recipeFamily'
  | 'grainFree'
  | 'ingredientAvoid'

type SwitchCondition = {
  source: ConditionSource
  kind: ConditionKind
  value: string
  label: string
  hard: boolean
}

type SwitchEvaluation = {
  product: CatalogProduct
  keepMatches: string[]
  changeMatches: string[]
  unknowns: string[]
  ingredientReviewedNotFound: string[]
  ingredientInsufficient: string[]
}

type IngredientEvidenceSource = Pick<
  CatalogProduct,
  | 'confirmed_present_ingredient_terms'
  | 'direct_evidence_ingredient_terms'
  | 'flavor_associated_ingredient_terms'
  | 'reviewed_not_found_ingredient_terms'
>

function optionLabel(value: string, labels: Record<string, string>): string {
  return labels[value] ?? value.replaceAll('_', ' ')
}

function ingredientLabel(value: string): string {
  return optionLabel(value, INGREDIENT_LABELS)
}

function compactList(values: string[], labels: Record<string, string>, max = 3): string {
  if (values.length === 0) return ''
  const shown = values.slice(0, max).map((value) => optionLabel(value, labels))
  return values.length > max ? `${shown.join(' · ')} +${values.length - max}` : shown.join(' · ')
}

function countryListLabel(values: string[]): string {
  if (values.length === 0) return '미확인'
  return values
    .map((value) => COUNTRY_LABELS[value] ? `${COUNTRY_LABELS[value]} (${value})` : value)
    .join(' · ')
}

function formatWeight(value: number | null | undefined): string | null {
  if (value == null) return null
  if (value >= 1000) return `${Number((value / 1000).toFixed(3)).toLocaleString('ko-KR')} kg`
  return `${Number(value).toLocaleString('ko-KR')} g`
}

function representativePackageLabel(product: CatalogProduct): string {
  const packageLabels = product.available_package_labels ?? []
  if (packageLabels.length > 0) return packageLabels.join(' · ')
  const size = product.representative_package_size_text ?? '판매 규격 미확인'
  const units = product.representative_units_per_sale ?? null
  const total = formatWeight(product.representative_sale_total_weight_g)
  const label = units && units > 1 ? `${size} × ${units}${total ? ` · 총 ${total}` : ''}` : size
  return hasRepresentativePackageOnly(product) ? `${label} (대표 규격)` : label
}

function ProductImage({ product, className }: { product: CatalogProduct; className: string }) {
  if (!product.display_image_url) {
    return <div className={`${className} switch-image-placeholder`}>이미지 없음</div>
  }

  return (
    <img
      alt=""
      className={className}
      loading="lazy"
      src={product.display_image_url}
      onError={(event) => {
        event.currentTarget.style.visibility = 'hidden'
      }}
    />
  )
}

function ChoiceButtons({
  options,
  selected,
  onToggle,
  emptyText,
  selectionMode = 'multiple',
}: {
  options: readonly Option[]
  selected: string[]
  onToggle: (value: string) => void
  emptyText?: string
  selectionMode?: 'single' | 'multiple'
}) {
  if (options.length === 0) {
    return emptyText ? <p className="switch-option-empty">{emptyText}</p> : null
  }

  return (
    <div className={`switch-choice-grid${selectionMode === 'single' ? ' is-single-selection' : ''}`}>
      {options.map(([value, label]) => (
        <button
          className={selected.includes(value) ? 'switch-choice is-active' : 'switch-choice'}
          key={value}
          type="button"
          aria-pressed={selected.includes(value)}
          onClick={() => onToggle(value)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function CriterionSection({ title, hint, selectionHint, children }: { title: string; hint?: string; selectionHint?: string; children: ReactNode }) {
  return (
    <section className="switch-criterion-section">
      <div className="switch-criterion-heading">
        <strong>{title}</strong>
        {selectionHint ? <small className="switch-selection-hint">{selectionHint}</small> : null}
        {hint ? <span>{hint}</span> : null}
      </div>
      {children}
    </section>
  )
}

function variantLabel(variant: ProductVariant | null, includeTotal = true): string {
  if (!variant) return '사용 규격 모름'
  const size = variant.package_size_text || '규격 표기 미확인'
  if (variant.units_per_sale && variant.units_per_sale > 1) {
    const total = includeTotal ? formatWeight(variant.sale_total_weight_g) : null
    return `${size} × ${variant.units_per_sale}${total ? ` · 총 ${total}` : ''}`
  }
  return size
}

function currentStepIndex(step: SwitchStep): number {
  if (step === 'current') return 0
  if (step === 'sku') return 0
  if (step === 'change' || step === 'keep') return 1
  return 2
}

function ingredientEvidenceLabel(source: IngredientEvidenceSource, term: string): string {
  const direct = source.direct_evidence_ingredient_terms?.includes(term)
  const flavor = source.flavor_associated_ingredient_terms?.includes(term)
  if (direct && flavor) return '원재료·향미 관련 정보에서 확인'
  if (direct) return '원재료에서 확인'
  if (flavor) return '향미 관련 정보에서 확인'
  return '관련 자료에서 확인'
}

function SwitchTopbar({
  productCount,
  loading,
  error,
  onHome,
  onModeChange,
  onRestart,
}: {
  productCount: number
  loading: boolean
  error: string | null
  onHome: () => void
  onModeChange: (mode: SecondaryMode) => void
  onRestart: () => void
}) {
  return <SiteHeader className="research-topbar" onHome={onHome} active="switch" onModeChange={(mode) => { if (mode !== 'switch') onModeChange(mode) }} ><div className="switch-restart-actions"><span className="switch-task-status">{error ? '연결 오류' : loading ? '불러오는 중' : <>제품 {productCount}개</>}</span><button type="button" onClick={onRestart}>처음부터 시작</button></div></SiteHeader>
}

function ReferenceRail({
  product,
  variantText,
  step,
  onChangeProduct,
}: {
  product: CatalogProduct
  variantText: string
  step: SwitchStep
  onChangeProduct: () => void
}) {
  const activeIndex = currentStepIndex(step)
  const steps = ['현재 사료와 포장', '바꿀 점과 유지할 점', '후보']

  if (step === 'change' || step === 'keep') {
    return (
      <aside className="switch-reference-rail switch-reference-compact" aria-label="현재 사료와 진행 단계">
        <div className="switch-context-product">
          <ProductImage className="switch-context-image" product={product} />
          <div><span>지금 먹이는 사료</span><strong>{product.brand} · {product.canonical_name}</strong><small>사용 규격 · {variantText}</small></div>
        </div>
        <button className="switch-context-edit" type="button" onClick={onChangeProduct}>현재 사료 다시 선택</button>
        <p className="switch-context-progress">조건 고르기 · {activeIndex + 1}/{steps.length}</p>
      </aside>
    )
  }

  return (
    <aside className="switch-reference-rail">
      <div className="switch-reference-label">CURRENT</div>
      <div className="switch-reference-product">
        <ProductImage className="switch-reference-image" product={product} />
        <div>
          <span>{product.brand}</span>
          <strong>{product.canonical_name}</strong>
          <small>
            {product.feed_type ?? '형태 미확인'} ·{' '}
            {product.life_stage ? optionLabel(product.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'}
          </small>
        </div>
      </div>
      <div className="switch-reference-sku">
        <span>현재 규격</span>
        <strong>{variantText}</strong>
      </div>
      <button className="switch-change-current" type="button" onClick={onChangeProduct}>현재 사료 다시 선택</button>

      <ol className="switch-progress" aria-label="현재 사료 전환 단계">
        {steps.map((label, index) => (
          <li aria-current={index === activeIndex ? 'step' : undefined} className={index === activeIndex ? 'is-current' : index < activeIndex ? 'is-done' : ''} key={label}>
            <span>{index < activeIndex ? '✓' : index + 1}</span>
            <strong>{label}</strong>
          </li>
        ))}
      </ol>
    </aside>
  )
}

function criteriaCount(criteria: SearchState): number {
  return Number(Boolean(criteria.feedType))
    + Number(Boolean(criteria.lifeStage))
    + criteria.officialTargets.length
    + criteria.features.length
    + criteria.recipeFamilies.length
    + Number(criteria.grainFree)
}

function criteriaLabels(criteria: SearchState): string[] {
  const values: string[] = []
  if (criteria.feedType) values.push(optionLabel(criteria.feedType, FEED_TYPE_LABELS))
  if (criteria.lifeStage) values.push(optionLabel(criteria.lifeStage, LIFE_STAGE_LABELS))
  values.push(...criteria.officialTargets.map((value) => optionLabel(value, TARGET_LABELS)))
  values.push(...criteria.features.map((value) => optionLabel(value, FEATURE_LABELS)))
  values.push(...criteria.recipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)))
  if (criteria.grainFree) values.push('Grain-Free 표기')
  return values
}

function additionalChangeLabels(criteria: SearchState, ingredientAvoidTerms: string[]): string[] {
  const values: string[] = []
  if (criteria.lifeStage) values.push(optionLabel(criteria.lifeStage, LIFE_STAGE_LABELS))
  values.push(...ingredientAvoidTerms.map((term) => `피함 · ${ingredientLabel(term)}`))
  values.push(...criteria.officialTargets.map((value) => optionLabel(value, TARGET_LABELS)))
  values.push(...criteria.features.map((value) => optionLabel(value, FEATURE_LABELS)))
  values.push(...criteria.recipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)))
  if (criteria.grainFree) values.push('Grain-Free 표기')
  return values
}

function buildConditions({
  change,
  keep,
  changeBrand,
  keepBrand,
  ingredientAvoidTerms,
  currentProduct,
}: {
  change: SearchState
  keep: SearchState
  changeBrand: boolean
  keepBrand: boolean
  ingredientAvoidTerms: string[]
  currentProduct: CatalogProduct
}): SwitchCondition[] {
  const conditions: SwitchCondition[] = []

  if (changeBrand) {
    conditions.push({ source: 'change', kind: 'brand', value: currentProduct.brand, label: '다른 브랜드', hard: true })
  }
  if (keepBrand) {
    conditions.push({ source: 'keep', kind: 'brand', value: currentProduct.brand, label: `브랜드 · ${currentProduct.brand}`, hard: true })
  }

  const pushSearch = (source: ConditionSource, criteria: SearchState) => {
    if (criteria.feedType) {
      conditions.push({ source, kind: 'feedType', value: criteria.feedType, label: `형태 · ${optionLabel(criteria.feedType, FEED_TYPE_LABELS)}`, hard: true })
    }
    if (criteria.lifeStage) {
      conditions.push({ source, kind: 'lifeStage', value: criteria.lifeStage, label: `연령 · ${optionLabel(criteria.lifeStage, LIFE_STAGE_LABELS)}`, hard: true })
    }
    for (const value of criteria.officialTargets) {
      conditions.push({ source, kind: 'officialTarget', value, label: `공식 대상 · ${optionLabel(value, TARGET_LABELS)}`, hard: false })
    }
    for (const value of criteria.features) {
      conditions.push({ source, kind: 'feature', value, label: `기능 · ${optionLabel(value, FEATURE_LABELS)}`, hard: false })
    }
    for (const value of criteria.recipeFamilies) {
      conditions.push({ source, kind: 'recipeFamily', value, label: `레시피 · ${optionLabel(value, RECIPE_FAMILY_LABELS)}`, hard: false })
    }
    if (criteria.grainFree) {
      conditions.push({ source, kind: 'grainFree', value: 'grain_free', label: 'Grain-Free 표기', hard: false })
    }
  }

  pushSearch('change', change)
  pushSearch('keep', keep)

  for (const term of ingredientAvoidTerms) {
    conditions.push({
      source: 'change',
      kind: 'ingredientAvoid',
      value: term,
      label: ingredientLabel(term),
      hard: true,
    })
  }

  return conditions
}

function switchCriteriaSnapshot({
  change,
  keep,
  changeBrand,
  keepBrand,
  ingredientAvoidTerms,
  currentProduct,
}: {
  change: SearchState
  keep: SearchState
  changeBrand: boolean
  keepBrand: boolean
  ingredientAvoidTerms: string[]
  currentProduct: CatalogProduct
}): DecisionCriterion[] {
  const criteria: DecisionCriterion[] = []
  const pushSearch = (
    values: SearchState,
    role: 'desired_change' | 'keep',
    source: 'user_selected' | 'current_baseline_derived',
  ) => {
    if (values.feedType) criteria.push({ axis: 'feed_type', value: values.feedType, role, source })
    if (values.lifeStage) criteria.push({ axis: 'life_stage', value: values.lifeStage, role, source })
    values.officialTargets.forEach((value) => criteria.push({ axis: 'official_target', value, role, source }))
    values.features.forEach((value) => criteria.push({ axis: 'feature', value, role, source }))
    values.recipeFamilies.forEach((value) => criteria.push({ axis: 'recipe_family', value, role, source }))
    if (values.grainFree) criteria.push({
      axis: 'official_recipe_trait', value: 'grain_free', role, source,
    })
  }

  if (changeBrand) criteria.push({
    axis: 'brand', value: currentProduct.brand,
    role: 'desired_change', source: 'current_baseline_derived',
  })
  if (keepBrand) criteria.push({
    axis: 'brand', value: currentProduct.brand,
    role: 'keep', source: 'current_baseline_derived',
  })
  pushSearch(change, 'desired_change', 'user_selected')
  pushSearch(keep, 'keep', 'current_baseline_derived')
  ingredientAvoidTerms.forEach((value) => criteria.push({
    axis: 'ingredient',
    value,
    role: 'ingredient_avoid',
    source: currentProduct.confirmed_present_ingredient_terms?.includes(value)
      ? 'current_baseline_derived'
      : 'user_selected',
  }))
  return criteria
}

function evaluateSwitchCandidate(product: CatalogProduct, conditions: SwitchCondition[], includeAllLifeStages = false): SwitchEvaluation | null {
  const keepMatches: string[] = []
  const changeMatches: string[] = []
  const unknowns: string[] = []
  const ingredientReviewedNotFound: string[] = []
  const ingredientInsufficient: string[] = []

  for (const condition of conditions) {
    if (condition.kind === 'ingredientAvoid') {
      if (product.confirmed_present_ingredient_terms?.includes(condition.value)) return null
      if (product.reviewed_not_found_ingredient_terms?.includes(condition.value)) {
        ingredientReviewedNotFound.push(condition.label)
      } else {
        ingredientInsufficient.push(condition.label)
      }
      continue
    }

    let status: 'match' | 'conflict' | 'unknown' = 'unknown'

    if (condition.kind === 'brand') {
      status = condition.source === 'change'
        ? product.brand !== condition.value ? 'match' : 'conflict'
        : product.brand === condition.value ? 'match' : 'conflict'
    } else if (condition.kind === 'feedType') {
      status = !product.feed_type ? 'unknown' : product.feed_type === condition.value ? 'match' : 'conflict'
    } else if (condition.kind === 'lifeStage') {
      status = !product.life_stage ? 'unknown' : product.life_stage === condition.value || (includeAllLifeStages && condition.value === 'adult' && product.life_stage === 'all_life_stages') ? 'match' : 'conflict'
    } else if (condition.kind === 'officialTarget') {
      status = product.official_targets.includes(condition.value) ? 'match' : 'unknown'
    } else if (condition.kind === 'feature') {
      status = product.features.includes(condition.value) ? 'match' : 'unknown'
    } else if (condition.kind === 'recipeFamily') {
      status = product.recipe_families.includes(condition.value) ? 'match' : 'unknown'
    } else if (condition.kind === 'grainFree') {
      status = product.official_recipe_traits.includes('grain_free') ? 'match' : 'unknown'
    }

    if (status === 'conflict' && condition.hard) return null
    if (status === 'match') {
      const label = condition.kind === 'lifeStage' && includeAllLifeStages && condition.value === 'adult' && product.life_stage === 'all_life_stages'
        ? '연령 · 전연령'
        : condition.label
      if (condition.source === 'keep') keepMatches.push(label)
      else changeMatches.push(label)
    } else if (status === 'unknown') {
      unknowns.push(condition.label)
    }
  }

  return {
    product,
    keepMatches,
    changeMatches,
    unknowns,
    ingredientReviewedNotFound,
    ingredientInsufficient,
  }
}

function candidateRelationLabel(label: string) {
  if (label.startsWith('형태 · ')) return label.slice('형태 · '.length)
  if (label.startsWith('연령 · ')) return `${label.slice('연령 · '.length)} 표기`
  if (label.startsWith('레시피 · ')) return `${label.slice('레시피 · '.length)} 레시피`
  if (label.startsWith('공식 대상 · ')) return `${label.slice('공식 대상 · '.length)} 표기`
  if (label.startsWith('기능 · ')) return `${label.slice('기능 · '.length)} 표기`
  return label
}

function RelationBlock({ evaluation, ingredientTerms, source }: {
  evaluation: SwitchEvaluation
  ingredientTerms: string[]
  source?: ListIngredientSource
}) {
  const hasAny = evaluation.keepMatches.length > 0
    || evaluation.changeMatches.length > 0
    || evaluation.unknowns.length > 0
    || ingredientTerms.length > 0

  if (!hasAny) return null

  return (
    <div className="switch-candidate-relations">
      {ingredientTerms.map(term => {
        const wording = ingredientAvoidanceWording(evaluation.product, term, source)
        const state = wording.sourcePhrase ? 'unknown' : wording.state
        return <div key={term} className={`switch-relation-line is-ingredient-${state === 'reviewed-not-found' ? 'reviewed' : state}`} data-evidence-state={state}>
          <span>{ingredientLabel(term)} 포함 여부</span><strong>{wording.summary}</strong>
          {wording.detail ? <small>{wording.detail}</small> : null}
          {wording.state === 'unknown' && term === 'chicken' && /닭|chicken/i.test(evaluation.product.canonical_name) ? <small>제품 이름에는 닭고기 표기가 있어요. 원재료를 더 확인해야 해요.</small> : null}
        </div>
      })}
      {evaluation.keepMatches.length > 0 ? (
        <div className="switch-relation-line is-keep"><span>유지할 점</span><strong>{evaluation.keepMatches.map(candidateRelationLabel).join(' · ')}</strong></div>
      ) : null}
      {evaluation.changeMatches.length > 0 ? (
        <div className="switch-relation-line is-change"><span>바꿀 점</span><strong>{evaluation.changeMatches.map(candidateRelationLabel).join(' · ')}</strong></div>
      ) : null}
      {evaluation.unknowns.length > 0 ? (
        <div className="switch-relation-line is-unknown"><span>미확인</span><strong>{evaluation.unknowns.map(candidateRelationLabel).join(' · ')}</strong></div>
      ) : null}
    </div>
  )
}

type CatalogPackageStatus = 'loading' | 'loaded' | 'error'

function incompletePackageSearch(products: CatalogProduct[], query: string, status: CatalogPackageStatus) {
  if (status === 'loaded') return null
  const name = lookupQueryWithoutPackage(query)
  return name && lookupCatalog(products, name).length ? name : null
}

function PackageSearchRecovery({ status, onRetry, onNameOnly }: {
  status: CatalogPackageStatus
  onRetry?: () => void
  onNameOnly: () => void
}) {
  const failed = status === 'error'
  return <div className="switch-state-message">
    <div role={failed ? 'alert' : 'status'}>
      <strong>{status === 'loaded' ? '입력한 판매 규격을 확인하지 못했습니다.' : failed ? '판매 규격을 불러오지 못했습니다.' : '판매 규격을 확인하고 있습니다.'}</strong>
      <p>{status === 'loaded' ? '제품명으로 다시 찾은 뒤 먹이는 포장을 고를 수 있습니다.' : '규격이 맞는지는 아직 확인할 수 없습니다. 제품명만으로는 지금 검색할 수 있습니다.'}</p>
    </div>
    {failed && onRetry ? <button className="state-retry" type="button" onClick={onRetry}>판매 규격 다시 불러오기</button> : null}
    <button className="state-retry" type="button" onClick={onNameOnly}>용량 빼고 검색</button>
  </div>
}

export default function SwitchFlow({
  ingredientLoad,
  products,
  loading,
  error,
  initialQuery = '',
  missingCurrent = false,
  packageStatus = 'loaded',
  onRetryPackages,
  session: controlledSession,
  onSessionChange,
  onHistoryBack,
  onHome,
  onModeChange,
  onRetryCatalog,
  onRestart,
}: {
  products: CatalogProduct[]
  ingredientLoad?: CatalogIngredientLoad
  loading: boolean
  error: string | null
  initialQuery?: string
  missingCurrent?: boolean
  packageStatus?: CatalogPackageStatus
  onRetryPackages?: () => void
  session?: SwitchSessionState
  onSessionChange?: SwitchSessionUpdate
  onHistoryBack?: (fallback: SwitchSessionState, patch?: Partial<SwitchSessionState>) => void
  onHome: () => void
  onModeChange: (mode: SecondaryMode) => void
  onRetryCatalog: () => void
  onRestart?: () => void
}) {
  const [localSession, setLocalSession] = useState<SwitchSessionState>(() => createInitialSwitchSession(initialQuery))
  const activeSession = controlledSession ?? localSession
  const latestSession = useRef(activeSession)
  latestSession.current = activeSession
  function updateSession(
    update: SwitchSessionState | ((current: SwitchSessionState) => SwitchSessionState),
    action: SwitchHistoryAction = 'replace',
    entry?: SwitchHistoryEntry | null,
  ) {
    if (onSessionChange) { onSessionChange(update, action, entry); return }
    setLocalSession((current) => typeof update === 'function' ? update(current) : update)
  }
  function setSessionField<K extends keyof SwitchSessionState>(
    field: K,
    next: SwitchSessionState[K] | ((value: SwitchSessionState[K]) => SwitchSessionState[K]),
    action: SwitchHistoryAction = 'replace',
    entry?: SwitchHistoryEntry | null,
  ) {
    updateSession((current) => ({
      ...current,
      [field]: typeof next === 'function'
        ? (next as (value: SwitchSessionState[K]) => SwitchSessionState[K])(current[field])
        : next,
    }), action, entry)
  }
  const {
    step, query, currentProductId, change, keep, changeBrand, keepBrand, ingredientAvoidTerms, includeAllLifeStages, noChangeIntent, criteriaUndecided,
    selectedCandidateId, visibleCandidateCount, compareIds, compareCandidateId, compareOpen, compareTab, detailProductId, detailTab, variantSelection, candidateEnergy = 'off', candidateSource = 'off',
  } = activeSession
  const ingredientFactsPending = Boolean(ingredientLoad && ingredientLoad.status !== 'loaded')
  const currentVariantId = variantSelection.kind === 'variant' ? variantSelection.variantId : null
  const setStep = (value: SwitchStep, action: SwitchHistoryAction = 'replace', entry?: SwitchHistoryEntry | null) => setSessionField('step', value, action, entry)
  const setQuery = (value: string) => setSessionField('query', value)
  const setCurrentVariantId = (value: string | null) => setSessionField('variantSelection', value ? { kind: 'variant', variantId: value } : { kind: 'unselected', variantId: null })
  const setChange = (value: SearchState | ((current: SearchState) => SearchState)) => setSessionField('change', value)
  const setKeep = (value: SearchState | ((current: SearchState) => SearchState)) => setSessionField('keep', value)
  const setChangeBrand = (value: boolean | ((current: boolean) => boolean)) => setSessionField('changeBrand', value)
  const setKeepBrand = (value: boolean | ((current: boolean) => boolean)) => setSessionField('keepBrand', value)
  const setIngredientAvoidTerms = (value: string[] | ((current: string[]) => string[])) => setSessionField('ingredientAvoidTerms', value)
  const setIncludeAllLifeStages = (value: boolean) => setSessionField('includeAllLifeStages', value)
  const setNoChangeIntent = (value: boolean | ((current: boolean) => boolean)) => setSessionField('noChangeIntent', value)
  const setSelectedCandidateId = (value: string | null) => setSessionField('selectedCandidateId', value)
  const setVisibleCandidateCount = (value: number | ((current: number) => number)) => setSessionField('visibleCandidateCount', value)
  const setCompareOpen = (value: boolean) => setSessionField('compareOpen', value)
  const setDetailProductId = (value: string | null) => setSessionField('detailProductId', value)
  const [journey, setJourney] = useState<JourneyRecords>(readJourneyRecords)
  const purposeFocus = journey.purpose?.focus
  // These results need evidence before they can be shown. Base catalog
  // criteria like brand, life stage or feed type do not.
  const needsIngredientResults = ingredientAvoidTerms.length > 0 || purposeFocus === 'ingredients' || purposeFocus === 'disclosure'
  const ingredientResultsPending = ingredientFactsPending && needsIngredientResults
  // Restoring a plain list need not queue a catalog-wide evidence read. The
  // editor and the comparison's ingredient tab can still load it when opened.
  useCatalogIngredients(ingredientLoad, !loading && !error && !detailProductId
    && (step === 'change' || step === 'keep' || (step === 'results' && needsIngredientResults)))
  const sourceFocusAllowed = purposeFocus === 'disclosure' || purposeFocus === 'ingredients'
  const previewCompareTab = sourceFocusAllowed || (purposeFocus !== 'energy' && ingredientAvoidTerms.length > 0) ? 'ingredients' : 'nutrition'
  const sourceReviewRequested = sourceFocusAllowed && candidateSource !== 'off'
  useEffect(() => {
    if (!sourceFocusAllowed && candidateSource !== 'off') setSessionField('candidateSource', 'off')
  }, [sourceFocusAllowed, candidateSource])
  const journeyRef = useRef(journey)
  const journeyMounted = useRef(true)
  useEffect(() => { journeyMounted.current = true; return () => { journeyMounted.current = false } }, [])
  const [journeyStorageAvailable, setJourneyStorageAvailable] = useState(journeyRecordsStorageAvailable)
  const [memoOpen, setMemoOpen] = useState(false)
  const [restartOpen, setRestartOpen] = useState(false)
  const [journeyClearFailed, setJourneyClearFailed] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [retainNotice, setRetainNotice] = useState('')
  function updateJourney(updater: (value: JourneyRecords) => JourneyRecords, requireStorage = false) {
    if (!journeyMounted.current) return false
    const next = updater(journeyRef.current)
    const saved = writeJourneyRecords(next, requireStorage)
    setJourneyStorageAvailable(saved)
    if (requireStorage && !saved) return false
    journeyRef.current = next
    setJourney(next)
    return saved
  }
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const [variantLoading, setVariantLoading] = useState(false)
  const [variantError, setVariantError] = useState<string | null>(null)
  const [missingSavedVariantFor, setMissingSavedVariantFor] = useState<string | null>(null)
  const [keepConflictNotice, setKeepConflictNotice] = useState<string | null>(null)
  const [ingredientSearch, setIngredientSearch] = useState('')
  const candidateSearch = activeSession.candidateQuery
  const { candidateFeedTypes, candidateRecipeFamilies } = activeSession
  const canBrowseCandidates = criteriaUndecided || noChangeIntent
  const candidateBrowseActive = canBrowseCandidates && (candidateFeedTypes.length > 0 || candidateRecipeFamilies.length > 0)
  const setCandidateSearch = (value: string) => setSessionField('candidateQuery', value)
  const [changeAdditionalOpen, setChangeAdditionalOpen] = useState(() => step === 'change' && additionalChangeLabels(change, ingredientAvoidTerms).length > 0)
  const previousChangeDisclosureStep = useRef(step)
  const switchRunId = useRef<string | null>(null)
  const switchRunGeneration = useRef(0)
  const switchRunSelection = useRef<string | null>(null)
  const considerationPromises = useRef(new Map<string, Promise<boolean>>())
  const decisionOperations = useRef(new Map<string, Promise<{ ack: { runId: string; revision: number } | null; pending: JourneyPendingIntake }>>())
  const switchRunTail = useRef<Promise<string | null>>(Promise.resolve(null))
  const variantRequestId = useRef(0)
  const variantRequest = useRef<{ id: number; productId: string; controller: AbortController } | null>(null)
  const candidateButtonRefs = useRef(new Map<string, HTMLButtonElement>())
  const candidateListRef = useRef<HTMLDivElement>(null)
  const moreCandidatesFocus = useRef<{ trigger: HTMLButtonElement; added: Set<string> } | null>(null)
  const currentSearchInputRef = useRef<HTMLInputElement>(null)
  const currentSearchHeadingRef = useRef<HTMLHeadingElement>(null)
  const switchNavigationRef = useRef<HTMLDivElement>(null)
  const candidateListHeadingRef = useRef<HTMLElement>(null)
  const candidateEnergyHeadingRef = useRef<HTMLHeadingElement>(null)
  const candidateEnergyOpenRef = useRef<HTMLButtonElement>(null)
  const pendingEnergyFocus = useRef<HTMLButtonElement | null>(null)
  const candidateSearchInputRef = useRef<HTMLInputElement>(null)
  const packageHeadingRef = useRef<HTMLHeadingElement>(null)
  const keepHeadingRef = useRef<HTMLHeadingElement>(null)
  const compareDockButtonRef = useRef<HTMLButtonElement>(null)
  const compareSelectionRef = useRef<HTMLDetailsElement>(null)
  const candidateDetailActionRef = useRef<HTMLButtonElement>(null)
  const detailReturnCandidateId = useRef<string | null>(null)
  const candidateCloseRef = useRef<HTMLButtonElement>(null)
  const candidateOrigin = useRef<{ productId: string; top: number } | null>(null)
  const pendingCandidateFocus = useRef<string | null>(null)
  const wasCompareOpen = useRef(compareOpen)
  const pendingExplicitScroll = useRef<{
    source: SwitchExplicitScrollTarget
    intent: SwitchExplicitScrollIntent
    settle: SwitchExplicitScrollSettleHandle | null
  } | null>(null)

  function releasePendingExplicitScroll() {
    const pending = pendingExplicitScroll.current
    if (!pending) return
    pendingExplicitScroll.current = null
    if (pending.settle) cancelSwitchExplicitScrollSettle(pending.settle)
    releaseSwitchExplicitScrollIntent(pending.intent)
  }
  function requestExplicitScroll(target: SwitchExplicitScrollTarget, historyTraversal = false) {
    releasePendingExplicitScroll()
    pendingExplicitScroll.current = {
      source: step,
      intent: beginSwitchExplicitScrollIntent(target, historyTraversal),
      settle: null,
    }
  }
  function backToStep(nextStep: SwitchStep) {
    requestExplicitScroll(nextStep, Boolean(onHistoryBack))
    const fallback = { ...activeSession, step: nextStep, compareOpen: false, detailProductId: null, detailTab: 'overview' as const }
    if (onHistoryBack) onHistoryBack(fallback, fallback)
    else updateSession(fallback)
  }
  function openSwitchDetail(productId: string, initialTab: SwitchSessionState['detailTab'] = 'overview') {
    if (productId !== currentProductId) recordSwitchConsideration(productId, 'detail_open')
    updateSession((current) => ({ ...current, detailProductId: productId, detailTab: initialTab }), 'push', 'detail')
  }
  function closeSwitchDetail() {
    const fallback = { ...activeSession, detailProductId: null, detailTab: 'overview' as const }
    if (onHistoryBack) onHistoryBack(fallback, { compareIds: activeSession.compareIds })
    else updateSession(fallback)
  }
  function openSwitchCompare(preferredTab?: 'nutrition') {
    if (!compareItems.length) return
    const eligibleIds = compareItems.map(({ product }) => product.product_id)
    requestExplicitScroll('compare')
    const defaultTab = purposeFocus === 'disclosure' || purposeFocus === 'ingredients' ? 'ingredients' : purposeFocus === 'energy' ? 'nutrition' : 'overview'
    updateSession((current) => {
      const resume = current.compareCandidateId && eligibleIds.includes(current.compareCandidateId)
      const fromInspector = current.selectedCandidateId && eligibleIds.includes(current.selectedCandidateId)
      return {
        ...current, compareOpen: true,
        compareCandidateId: resume ? current.compareCandidateId : fromInspector ? current.selectedCandidateId : eligibleIds[0] ?? null,
        compareTab: preferredTab ?? (resume ? current.compareTab : defaultTab),
        detailProductId: null, detailTab: 'overview',
      }
    }, 'push', 'compare')
  }
  function closeSwitchCompare() {
    const patch = { compareIds, compareCandidateId, compareTab, compareOpen: false, detailProductId: null, detailTab: 'overview' as const }
    const fallback = { ...activeSession, ...patch }
    if (onHistoryBack) onHistoryBack(fallback, patch)
    else updateSession(fallback)
  }
  function removeSwitchCompare(productId: string) {
    const nextIds = compareIds.filter((value) => value !== productId)
    if (compareOpen && nextIds.length === 0) {
      const patch = { compareIds: nextIds, compareCandidateId: null, compareOpen: false, compareTab: 'overview' as const, detailProductId: null, detailTab: 'overview' as const }
      const fallback = { ...activeSession, ...patch }
      if (onHistoryBack) onHistoryBack(fallback, patch)
      else updateSession(fallback)
      return
    }
    updateSession(current => {
      const remaining = current.compareIds.filter(id => id !== productId)
      const nextCandidateId = current.compareCandidateId === productId
        ? remaining[current.compareIds.indexOf(productId)] ?? remaining.at(-1) ?? null
        : current.compareCandidateId
      return { ...current, compareIds: remaining, compareCandidateId: nextCandidateId }
    })
  }
  function changeSwitchCompareTab(nextTab: SwitchSessionState['compareTab']) { setSessionField('compareTab', nextTab) }
  function changeSwitchDetailTab(nextTab: SwitchSessionState['detailTab']) { setSessionField('detailTab', nextTab) }

  useEffect(() => () => releasePendingExplicitScroll(), [])
  useEffect(() => {
    const previousStep = previousChangeDisclosureStep.current
    if (step === 'change' && previousStep !== 'change') {
      setChangeAdditionalOpen(additionalChangeLabels(change, ingredientAvoidTerms).length > 0)
    }
    previousChangeDisclosureStep.current = step
  }, [step])

  const currentProduct = products.find((product) => product.product_id === currentProductId) ?? null
  const candidateEnergyOpen = candidateEnergy !== 'off'
  const energy = useSwitchEnergy(candidateEnergyOpen && step === 'results')
  function toggleCandidateEnergy(event: MouseEvent<HTMLButtonElement>, open: boolean) {
    pendingEnergyFocus.current = document.activeElement === event.currentTarget ? event.currentTarget : null
    if (open) setSessionField('candidateEnergy', 'all')
    else updateSession(current => ({ ...current, candidateEnergy: 'off', visibleCandidateCount: 40 }))
  }
  function retryCandidateEnergy(event: MouseEvent<HTMLButtonElement>, retry: () => void) {
    if (document.activeElement === event.currentTarget) candidateEnergyHeadingRef.current?.focus()
    retry()
  }
  useLayoutEffect(() => {
    const previous = pendingEnergyFocus.current
    pendingEnergyFocus.current = null
    if (!previous || (document.activeElement !== previous && document.activeElement !== document.body)) return
    const next = candidateEnergyOpen ? candidateEnergyHeadingRef.current : candidateEnergyOpenRef.current ?? candidateListHeadingRef.current
    next?.focus()
  }, [candidateEnergyOpen])
  const currentEnergy = currentProduct ? energy.byProduct.get(currentProduct.product_id) : undefined
  const canCompareEnergy = Boolean(currentProduct && FEED_TYPES.some(([value]) => value === currentProduct.feed_type) && usableEnergy(currentEnergy) != null)
  const lowerEnergyActive = candidateEnergy === 'lower' && energy.status === 'loaded' && canCompareEnergy
  useLayoutEffect(() => {
    if (step === 'sku') packageHeadingRef.current?.focus({ preventScroll: true })
  }, [step, currentProductId])
  const previewProduct = currentProduct
  const detailProduct = products.find((product) => product.product_id === detailProductId) ?? null
  const selectedVariant = variants.find((variant) => variant.variant_id === currentVariantId) ?? null
  const currentVariantText = variantSelection.kind === 'unknown'
    ? '사용 규격 모름'
    : variantSelection.kind === 'variant'
      ? selectedVariant
        ? variantLabel(selectedVariant)
        : variantError
          ? '선택한 규격 확인 실패'
          : '선택한 규격 확인 중'
      : '사용 규격 미선택'
  const currentRecipeFamilies = currentProduct?.recipe_families ?? []
  const currentRecipeTraits = currentProduct?.official_recipe_traits ?? []
  const currentIsGrainFree = currentRecipeTraits.includes('grain_free')

  const currentWithoutPackage = useMemo(() => incompletePackageSearch(products, query, packageStatus), [products, query, packageStatus])
  const searchResults = useMemo(() => currentWithoutPackage ? [] : lookupCatalog(products, query).slice(0, 80), [products, query, currentWithoutPackage])

  const currentNameOnly = useMemo(() => {
    if (currentWithoutPackage) return currentWithoutPackage
    if (packageStatus !== 'loaded' || searchResults.length) return null
    const name = lookupQueryWithoutPackage(query)
    return name && lookupCatalog(products, name).length ? name : null
  }, [currentWithoutPackage, packageStatus, searchResults.length, query, products])

  const ingredientTerms = useMemo(() => {
    const values = new Set<string>()
    for (const product of products) {
      product.confirmed_present_ingredient_terms?.forEach((value) => values.add(value))
      product.reviewed_not_found_ingredient_terms?.forEach((value) => values.add(value))
      product.insufficient_evidence_ingredient_terms?.forEach((value) => values.add(value))
    }
    return [...values].sort((a, b) => ingredientLabel(a).localeCompare(ingredientLabel(b), 'ko-KR'))
  }, [products])

  const ingredientSearchResults = useMemo(() => {
    const normalized = ingredientSearch.trim().toLocaleLowerCase('ko-KR')
    if (!normalized) return []
    return ingredientTerms
      .filter((term) => !ingredientAvoidTerms.includes(term))
      .filter((term) => {
        const raw = term.toLocaleLowerCase('en')
        const label = ingredientLabel(term).toLocaleLowerCase('ko-KR')
        return raw.includes(normalized) || label.includes(normalized)
      })
      .slice(0, 8)
  }, [ingredientTerms, ingredientSearch, ingredientAvoidTerms])

  function loadVariants(productId: string) {
    const activeRequest = variantRequest.current
    if (activeRequest?.productId === productId) return
    activeRequest?.controller.abort()
    const id = ++variantRequestId.current
    const controller = new AbortController()
    variantRequest.current = { id, productId, controller }
    setVariantLoading(true)
    setVariantError(null)
    setVariants([])

    void fetchProductVariants(productId, controller.signal)
      .then((data) => {
        const request = variantRequest.current
        if (!request || request.id !== id || request.productId !== productId || controller.signal.aborted) return
        setVariants(data)
        const restored = latestSession.current
        if (restored.currentProductId === productId && restored.variantSelection.kind === 'variant'
          && !data.some(variant => variant.variant_id === restored.variantSelection.variantId)) {
          setMissingSavedVariantFor(productId)
        }
        updateSession((current) => {
          if (current.currentProductId !== productId) return current
          if (current.variantSelection.kind === 'variant') {
            if (data.some((variant) => variant.variant_id === current.variantSelection.variantId)) return current
            return { ...current, variantSelection: { kind: 'unselected', variantId: null }, step: 'sku', compareOpen: false, detailProductId: null, detailTab: 'overview' }
          }
          if (current.variantSelection.kind === 'unknown') return current
          if (data.length === 1) return { ...current, variantSelection: { kind: 'variant', variantId: data[0].variant_id } }
          return current
        })
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        const request = variantRequest.current
        if (request?.id === id && request.productId === productId && !controller.signal.aborted) {
          setVariantError('판매 규격을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
        }
      })
      .finally(() => {
        if (variantRequest.current?.id !== id) return
        variantRequest.current = null
        if (!controller.signal.aborted) setVariantLoading(false)
      })
  }

  useEffect(() => {
    if (!currentProductId) return
    loadVariants(currentProductId)
    return () => {
      const request = variantRequest.current
      if (request?.productId !== currentProductId) return
      variantRequest.current = null
      variantRequestId.current += 1
      request.controller.abort()
    }
  }, [currentProductId])

  function renderVariantRestoreStatus(detail = false) {
    if (!currentProduct || step === 'sku' || variantSelection.kind !== 'variant' || selectedVariant) return null
    if (variantLoading) {
      return <div className="switch-state-message switch-variant-status" role="status">{detail ? '현재 사료에서 선택한 판매 규격을 확인하는 중입니다.' : '선택한 판매 규격을 확인하는 중입니다.'}</div>
    }
    if (variantError) {
      return <div className="switch-state-message switch-variant-status is-error" role="alert"><span>{detail ? '현재 사료의 판매 규격을 불러오지 못했습니다.' : variantError}</span><button className="state-retry" type="button" onClick={event => {
        if (document.activeElement === event.currentTarget) {
          const shell = event.currentTarget.closest('.switch-workflow-shell')
          const target = detail ? event.currentTarget.closest('.detail-stage')?.querySelector<HTMLElement>('.detail-identity h1')
            : shell?.querySelector<HTMLElement>('.switch-results-title h1, .switch-step-header h1, .compare-header h1')
            ?? shell?.querySelector<HTMLElement>('.switch-task-navigation')
          target?.focus()
        }
        loadVariants(currentProduct.product_id)
      }}>{detail ? '현재 사료 판매 규격 다시 불러오기' : '다시 시도'}</button></div>
    }
    return null
  }

  const conditions = useMemo(() => currentProduct && !ingredientResultsPending ? buildConditions({
    change,
    keep,
    changeBrand,
    keepBrand,
    ingredientAvoidTerms,
    currentProduct,
  }) : [], [change, keep, changeBrand, keepBrand, ingredientAvoidTerms, currentProduct, ingredientResultsPending])

  const candidates = useMemo(() => {
    if (!currentProduct || ingredientResultsPending) return []
    const values: SwitchEvaluation[] = []
    for (const product of products) {
      if (product.product_id === currentProduct.product_id) continue
      const evaluation = evaluateSwitchCandidate(product, conditions, includeAllLifeStages)
      if (evaluation) values.push(evaluation)
    }
    return values.sort((a, b) => {
      const overlapA = a.keepMatches.length + a.changeMatches.length
      const overlapB = b.keepMatches.length + b.changeMatches.length
      if (overlapB !== overlapA) return overlapB - overlapA
      const brandOrder = a.product.brand.localeCompare(b.product.brand, 'ko-KR')
      if (brandOrder !== 0) return brandOrder
      return a.product.canonical_name.localeCompare(b.product.canonical_name, 'ko-KR')
    })
  }, [products, currentProduct, conditions, includeAllLifeStages, ingredientResultsPending])

  const presentedCandidates = useMemo(() => ingredientAvoidTerms.length
    ? [...candidates.filter((item) => item.ingredientInsufficient.length === 0), ...candidates.filter((item) => item.ingredientInsufficient.length > 0)]
    : [...candidates.filter(item => item.unknowns.length === 0), ...candidates.filter(item => item.unknowns.length > 0)], [candidates, ingredientAvoidTerms.length])
  const trackedCandidates = presentedCandidates.slice(0, 40)
  function candidateBrowseUnknowns(product: CatalogProduct): string[] | null {
    const unknowns: string[] = []
    if (candidateFeedTypes.length) {
      if (!FEED_TYPES.some(([value]) => value === product.feed_type)) unknowns.push('사료 형태')
      else if (!candidateFeedTypes.includes(product.feed_type!)) return null
    }
    if (candidateRecipeFamilies.length) {
      const known = product.recipe_families.filter((value) => Object.hasOwn(RECIPE_FAMILY_LABELS, value))
      if (!known.length) unknowns.push('레시피 종류')
      else if (!known.some((value) => candidateRecipeFamilies.includes(value))) return null
    }
    return unknowns
  }
  const browsedCandidates = useMemo(() => candidateBrowseActive
    ? presentedCandidates.filter((item) => candidateBrowseUnknowns(item.product) !== null)
    : presentedCandidates, [presentedCandidates, candidateBrowseActive, candidateFeedTypes, candidateRecipeFamilies])
  const candidateSearchActive = candidateSearch.trim().length > 0
  const candidateWithoutPackage = useMemo(() => incompletePackageSearch(
    browsedCandidates.map(item => item.product), candidateSearch, packageStatus,
  ), [browsedCandidates, candidateSearch, packageStatus])
  const nameMatchedCandidates = useMemo(() => {
    const values = !candidateBrowseActive ? browsedCandidates : [
      ...browsedCandidates.filter((item) => candidateBrowseUnknowns(item.product)?.length === 0),
      ...browsedCandidates.filter((item) => Boolean(candidateBrowseUnknowns(item.product)?.length)),
    ]
    const ordered = values
    if (!candidateSearchActive) return ordered
    if (candidateWithoutPackage) return []
    const matchedIds = new Set(
      lookupCatalog(ordered.map((item) => item.product), candidateSearch)
        .map((product) => product.product_id),
    )
    return ordered.filter((item) => matchedIds.has(item.product.product_id))
  }, [browsedCandidates, candidateSearch, candidateSearchActive, candidateWithoutPackage, candidateBrowseActive, candidateFeedTypes, candidateRecipeFamilies])
  const unfilteredCandidates = useMemo(() => {
    if (!lowerEnergyActive || !currentProduct) return nameMatchedCandidates
    const kept = nameMatchedCandidates.filter(item => keepsLowerEnergyCandidate(currentProduct, item.product, currentEnergy, energy.byProduct.get(item.product.product_id)))
    return [...kept.filter(item => switchEnergyDifference(currentProduct, item.product, currentEnergy, energy.byProduct.get(item.product.product_id)) != null), ...kept.filter(item => switchEnergyDifference(currentProduct, item.product, currentEnergy, energy.byProduct.get(item.product.product_id)) == null)]
  }, [nameMatchedCandidates, lowerEnergyActive, currentProduct, currentEnergy, energy.byProduct])
  const sourceRequestEnabled = step === 'results' && !ingredientFactsPending && !loading && !error
  const listReasonsEnabled = sourceRequestEnabled && (ingredientAvoidTerms.length > 0 || sourceFocusAllowed) && !compareOpen && !detailProductId
  const explanationIds = [...compareIds, selectedCandidateId, detailProductId].filter((id): id is string => Boolean(id) && id !== currentProductId)
  const listReasons = useIngredientListReasons(sourceRequestEnabled && (sourceReviewRequested || sourceFocusAllowed)
    ? [...(sourceReviewRequested ? browsedCandidates : unfilteredCandidates.slice(0, visibleCandidateCount)).map(item => item.product.product_id), ...explanationIds]
    : sourceRequestEnabled && ingredientAvoidTerms.length ? [...(listReasonsEnabled ? unfilteredCandidates.slice(0, visibleCandidateCount).map(item => item.product.product_id) : []), ...explanationIds] : [])
  const currentSource = useIngredientListReasons(sourceRequestEnabled && sourceFocusAllowed && currentProductId ? [currentProductId] : [])
  function explanationFor(product: CatalogProduct) {
    const candidateSourceStatus = listReasons.isLoaded(product.product_id) ? 'loaded' : listReasons.status
    const sourceStatus = currentSource.status === 'loaded' ? candidateSourceStatus : currentSource.status === 'error' || candidateSourceStatus === 'error' ? 'error' : 'loading'
    return currentProduct && purposeFocus ? candidateExplanation({ current: currentProduct, candidate: product, conditions, focus: purposeFocus,
      beforeSource: currentSource.byProduct.get(currentProduct.product_id), afterSource: listReasons.byProduct.get(product.product_id), sourceStatus,
      currentVariantId, beforeEnergy: currentEnergy, afterEnergy: energy.byProduct.get(product.product_id), energyStatus: candidateEnergyOpen ? energy.status : 'closed' }) : undefined
  }
  function retryInlineCandidateEvidence(event: MouseEvent<HTMLButtonElement>, retry: () => void) {
    // A focused retry button disappears while its read is pending. Move to
    // the list before that render, never in response to the late result.
    if (event.currentTarget === document.activeElement) candidateListHeadingRef.current?.focus()
    retry()
  }
  const sourceReady = sourceReviewRequested && sourceRequestEnabled && listReasons.status === 'loaded'
  const searchedCandidates = sourceReady ? unfilteredCandidates.filter(item => matchesSourceFilter(listReasons.byProduct.get(item.product.product_id), candidateSource)) : unfilteredCandidates
  const visibleCandidates = searchedCandidates.slice(0, visibleCandidateCount)
  function loadMoreCandidates(event: MouseEvent<HTMLButtonElement>) {
    const nextCount = visibleCandidateCount + 40
    // Keyboard and assistive-technology activation should enter the new rows
    // rather than remaining after them (or losing focus on the final batch).
    if (event.detail === 0) moreCandidatesFocus.current = {
      trigger: event.currentTarget,
      added: new Set(searchedCandidates.slice(visibleCandidateCount, nextCount).map(item => item.product.product_id)),
    }
    setVisibleCandidateCount(nextCount)
  }
  useLayoutEffect(() => {
    const pending = moreCandidatesFocus.current
    if (!pending) return
    moreCandidatesFocus.current = null
    if (document.activeElement !== pending.trigger && document.activeElement !== document.body) return
    // Evidence groups can insert new rows before existing rows in the list.
    const rows = candidateListRef.current?.querySelectorAll<HTMLButtonElement>('.switch-candidate-row[data-product-id]')
    const row = rows && Array.from(rows).find(button => pending.added.has(button.dataset.productId ?? ''))
    if (!row) return
    row.focus({ preventScroll: true })
    const bounds = row.getBoundingClientRect()
    const dock = compareDockButtonRef.current?.closest('.switch-compare-dock')
    const visibleBottom = Math.min(window.innerHeight, dock?.getBoundingClientRect().top ?? window.innerHeight)
    if (bounds.top < 0 || bounds.bottom > visibleBottom) {
      row.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' })
    }
  }, [visibleCandidateCount])
  const sourceCounts = new Map<IngredientSourceFilter, number>(sourceReady ? SOURCE_FILTERS.map(([key]) => [key, browsedCandidates.filter(item => matchesSourceFilter(listReasons.byProduct.get(item.product.product_id), key)).length]) : [])
  const sourceViewLabel = sourceReviewRequested ? `원료표 보기 · ${sourceFilterLabel(candidateSource)}${sourceReady ? '' : ' (확인 중 또는 불러오기 실패로 미적용)'}` : undefined
  function changeSourceFilter(value: IngredientSourceFilter) {
    updateSession(current => ({ ...current, candidateSource: value, selectedCandidateId: null, visibleCandidateCount: 40 }))
  }
  const selectedCandidate = candidates.find((item) => item.product.product_id === selectedCandidateId) ?? null
  const energyPackages = useEnergyPackages(candidateEnergyOpen && energy.status === 'loaded' && step === 'results'
    ? [currentEnergy, ...visibleCandidates.map(item => energy.byProduct.get(item.product.product_id)), selectedCandidate ? energy.byProduct.get(selectedCandidate.product.product_id) : undefined]
    : [])
  const hasChange = changeBrand || criteriaCount(change) > 0 || ingredientAvoidTerms.length > 0
  const changeAdditionalLabels = additionalChangeLabels(change, ingredientAvoidTerms)
  const compareItems = useMemo<CompareItem[]>(() => ingredientResultsPending
    ? compareIds.flatMap(productId => {
      const product = products.find(item => item.product_id === productId)
      return product && productId !== currentProductId ? [{ product, unknowns: ['선택한 원료 조건은 아직 판정하지 않았습니다.'] }] : []
    })
    : compareIds
    .map((productId) => candidates.find((item) => item.product.product_id === productId))
    .filter((item): item is SwitchEvaluation => Boolean(item))
    .map((item) => ({
      product: item.product,
      keepMatches: item.keepMatches,
      changeMatches: item.changeMatches,
      unknowns: item.unknowns,
      ingredientReviewedNotFound: item.ingredientReviewedNotFound,
      ingredientInsufficient: item.ingredientInsufficient,
      ingredientReasons: ingredientAvoidTerms.length ? ingredientAvoidTerms.map(term => {
        const wording = ingredientAvoidanceWording(item.product, term, listReasons.byProduct.get(item.product.product_id))
        return {
          label: ingredientLabel(term),
          summary: [wording.summary, wording.state === 'reviewed-not-found' ? wording.detail : null].filter(Boolean).join(' · '),
        }
      }) : undefined,
    })), [compareIds, candidates, ingredientAvoidTerms, listReasons.byProduct, ingredientResultsPending, products, currentProductId])
  const comparableIds = new Set(compareItems.map(({ product }) => product.product_id))
  const basketEntries = compareIds.flatMap((id) => {
    const product = products.find((item) => item.product_id === id)
    return product ? [{ id, name: `${product.brand} · ${product.canonical_name}`, eligible: comparableIds.has(id) }] : []
  })
  const compareDetailOpen = compareOpen && Boolean(detailProductId && (detailProductId === currentProductId || compareItems.some(item => item.product.product_id === detailProductId)))

  useLayoutEffect(() => {
    if (detailProductId) {
      detailReturnCandidateId.current = compareOpen ? null : detailProductId
      return
    }
    if (ingredientResultsPending) return
    if (detailReturnCandidateId.current && detailReturnCandidateId.current === selectedCandidateId) {
      const action = candidateDetailActionRef.current
      action?.focus()
      // History can restore the document scroll after this render.
      if (action) window.requestAnimationFrame?.(() => {
        if (document.activeElement !== action) return
        const bounds = action.getBoundingClientRect()
        const dock = compareDockButtonRef.current?.closest('.switch-compare-dock')
        const visibleBottom = Math.min(window.innerHeight, dock?.getBoundingClientRect().top ?? window.innerHeight)
        if (bounds.top < 0 || bounds.bottom > visibleBottom) {
          action.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
        }
      })
    }
    detailReturnCandidateId.current = null
  }, [detailProductId, compareOpen, selectedCandidateId, ingredientResultsPending])

  useLayoutEffect(() => {
    const origin = candidateOrigin.current
    if (selectedCandidateId) {
      if (origin?.productId === selectedCandidateId) candidateCloseRef.current?.focus()
      return
    }
    candidateOrigin.current = null
    const productId = pendingCandidateFocus.current
    if (!productId) return
    pendingCandidateFocus.current = null
    const candidateButton = candidateButtonRefs.current.get(productId)
    if (!candidateButton) {
      candidateSearchInputRef.current?.focus()
      return
    }
    candidateButton.focus()
    if (origin?.productId === productId && origin.top < window.innerHeight) {
      const offset = candidateButton.getBoundingClientRect().top - origin.top
      if (offset) window.scrollBy({ top: offset, behavior: 'instant' })
    }
  }, [selectedCandidateId])

  useLayoutEffect(() => {
    const returnedFromCompare = wasCompareOpen.current && !compareOpen
    wasCompareOpen.current = compareOpen
    if (!returnedFromCompare || step !== 'results' || detailProductId) return
    if (compareDockButtonRef.current) compareDockButtonRef.current.focus({ preventScroll: true })
    else candidateSearchInputRef.current?.focus()
  }, [compareOpen, step, detailProductId])

  useLayoutEffect(() => {
    const pending = pendingExplicitScroll.current
    if (!pending || (ingredientResultsPending && pending.intent.target === 'results')) return
    const renderedTarget: SwitchExplicitScrollTarget | null = detailProduct && !compareOpen
      ? null
      : step === 'results' && compareOpen && compareItems.length > 0
        ? 'compare'
        : step
    if (pending.settle) {
      if (renderedTarget !== pending.intent.target) releasePendingExplicitScroll()
      return
    }
    if (renderedTarget === pending.intent.target) {
      let settle: SwitchExplicitScrollSettleHandle | null = null
      settle = resetSwitchExplicitNavigationScroll(pending.intent, () => {
        const current = pendingExplicitScroll.current
        if (current?.intent === pending.intent && current.settle === settle) {
          pendingExplicitScroll.current = null
        }
      })
      if (settle) {
        pending.settle = settle
      } else if (pendingExplicitScroll.current?.intent === pending.intent) {
        pendingExplicitScroll.current = null
        releaseSwitchExplicitScrollIntent(pending.intent)
      }
      return
    }
    if (renderedTarget !== pending.source) releasePendingExplicitScroll()
  }, [step, compareOpen, detailProductId, compareItems.length, ingredientResultsPending])

  function selectCurrentVariant(variantId: string | null) {
    setMissingSavedVariantFor(null)
    setCurrentVariantId(variantId)
  }

  function addIngredientAvoid(term: string) {
    setNoChangeIntent(false)
    setIngredientAvoidTerms((current) => current.includes(term) ? current : [...current, term])
    setIngredientSearch('')
  }

  function removeIngredientAvoid(term: string) {
    setIngredientAvoidTerms((current) => current.filter((value) => value !== term))
  }

  function setLowerEnergyFilter(enabled: boolean) {
    updateSession(current => ({ ...current, candidateEnergy: enabled ? 'lower' : 'all', selectedCandidateId: null, visibleCandidateCount: 40 }))
  }

  function clearCandidateSearch() {
    setCandidateSearch('')
    setVisibleCandidateCount(40)
    candidateSearchInputRef.current?.focus({ preventScroll: true })
  }

  function runSelectionKey(state: SwitchSessionState) {
    return JSON.stringify([switchSelectionKey(state), [...state.candidateFeedTypes].sort(), [...state.candidateRecipeFamilies].sort(), state.candidateSource])
  }
  function journeySelectionKey() {
    const key = activeSession.appliedCriteriaKey ?? switchSelectionKey(activeSession)
    const browsedKey = candidateBrowseActive ? JSON.stringify([key, [...candidateFeedTypes].sort(), [...candidateRecipeFamilies].sort()]) : key
    return sourceReviewRequested ? JSON.stringify([browsedKey, candidateSource]) : browsedKey
  }
  function beginSwitchRun(runOrigin: 'submitted' | 'restored' = 'submitted', selectionState = activeSession) {
    if (!currentProduct) return
    const selection = runSelectionKey(selectionState)
    if (switchRunSelection.current !== selection) {
      switchRunSelection.current = selection
      switchRunGeneration.current += 1
      switchRunTail.current = Promise.resolve(null)
      switchRunId.current = null
      considerationPromises.current.clear()
    }
    // The intake contract cannot express undecided intent or list refinement.
    if (selectionState.criteriaUndecided || selectionState.includeAllLifeStages || selectionState.candidateFeedTypes.length || selectionState.candidateRecipeFamilies.length || selectionState.candidateSource !== 'off') return
    const generation = switchRunGeneration.current
    const previous = switchRunTail.current
    const next = previous.then((previousRunId) => {
      if (switchRunGeneration.current !== generation) return null
      return createDecisionSearchRun({
        runOrigin,
        parentSearchRunId: previousRunId ?? switchRunId.current,
        mode: 'switch',
        currentProductId: currentProduct.product_id,
        currentVariantId: currentVariantId,
        criteriaSnapshot: switchCriteriaSnapshot({
          change,
          keep,
          changeBrand,
          keepBrand,
          ingredientAvoidTerms,
          currentProduct,
        }),
        candidateCount: candidates.length,
        initialPresentedProductIds: trackedCandidates.map((item) => item.product.product_id),
      })
    })
    switchRunTail.current = next
    void next.then((searchRunId) => {
      if (searchRunId && switchRunGeneration.current === generation) {
        switchRunId.current = searchRunId
      }
    })
  }

  useEffect(() => {
    if (step !== 'results' || !currentProduct || loading || error || ingredientFactsPending) return
    if (switchRunId.current && switchRunSelection.current === runSelectionKey(activeSession)) return
    beginSwitchRun('restored')
  }, [step, currentProduct?.product_id, activeSession.appliedCriteriaKey, candidateFeedTypes, candidateRecipeFamilies, candidateSource, loading, error, ingredientFactsPending])

  function openCandidate(productId: string) {
    const button = candidateButtonRefs.current.get(productId)
    candidateOrigin.current = button ? { productId, top: button.getBoundingClientRect().top } : null
    if (productId === selectedCandidateId) candidateCloseRef.current?.focus()
    setSelectedCandidateId(productId)
    recordSwitchConsideration(productId, 'quick_view_open')
  }

  function closeCandidate(productId: string) {
    pendingCandidateFocus.current = productId
    setSelectedCandidateId(null)
  }

  function considerationContext(productId: string) {
    const initial = trackedCandidates.map((item) => item.product.product_id)
    if (initial.includes(productId)) return { kind: 'initial' as const, presentedProductIds: initial }
    const source = candidateSearchActive ? searchedCandidates : presentedCandidates
    const index = source.findIndex((item) => item.product.product_id === productId)
    const batch = index < 0 ? [productId] : source.slice(Math.floor(index / 40) * 40, Math.floor(index / 40) * 40 + 40).map((item) => item.product.product_id)
    return { kind: candidateSearchActive ? 'named_search' as const : 'load_more' as const, presentedProductIds: batch }
  }
  function recordSwitchConsideration(productId: string, signal: ConsiderationSignal, displayedProductIds?: string[]) {
    if (criteriaUndecided || candidateBrowseActive || includeAllLifeStages || candidateSource !== 'off') return Promise.resolve(false)
    const generation = switchRunGeneration.current
    const context = { ...considerationContext(productId), displayedProductIds }
    const request = switchRunTail.current.then((searchRunId) => {
      if (generation === switchRunGeneration.current) return recordProductConsideration(searchRunId, productId, signal, context)
      return false
    })
    considerationPromises.current.set(productId, request)
    return request
  }
  function journeyContext(): JourneyContext | null {
    if (!currentProduct) return null
    const labels = [...criteriaLabels(change).map((value) => `바꿀 점 · ${value}`), ...criteriaLabels(keep).map((value) => `유지할 점 · ${value}`)]
    if (changeBrand) labels.push('다른 브랜드')
    if (keepBrand) labels.push(`브랜드 유지 · ${currentProduct.brand}`)
    if (criteriaUndecided) labels.push('바꿀 조건은 후보를 보며 정하기')
    if (candidateBrowseActive) labels.push(`목록 좁히기 · ${[...candidateFeedTypes, ...candidateRecipeFamilies.map((value) => `${optionLabel(value, RECIPE_FAMILY_LABELS)} 레시피`)].join(' · ')}`)
    if (includeAllLifeStages) labels.push('성묘·전연령 함께 보기')
    if (sourceViewLabel) labels.push(sourceViewLabel)
    labels.push(...ingredientAvoidTerms.map((term) => `피함 · ${ingredientLabel(term)}`))
    return { ...(journeyRef.current.purpose ? { purpose: { ...journeyRef.current.purpose } } : {}), ...(criteriaUndecided ? { criteriaUndecided: true } : {}), ...(candidateBrowseActive || includeAllLifeStages || sourceReviewRequested ? { candidateRefined: true } : {}), selectionKey: journeySelectionKey(),
      current: { productId: currentProduct.product_id, brand: currentProduct.brand, name: currentProduct.canonical_name },
      variantId: currentVariantId, variantLabel: currentVariantText, labels,
      criteria: [...switchCriteriaSnapshot({ change, keep, changeBrand, keepBrand, ingredientAvoidTerms, currentProduct }), ...(includeAllLifeStages ? [{ axis: 'life_stage' as const, value: 'all_life_stages', role: keep.lifeStage === 'adult' ? 'keep' as const : 'desired_change' as const, source: 'user_selected' as const }] : [])] }
  }
  function queueJourneyDecision(id: string, kind: ExplicitDecisionKind | null, productId: string | null, resolveRun: () => Promise<string | null>) {
    if (!isDecisionCollectionEnabled()) return
    const local = journeyRef.current.retained.find((row) => row.id === id) ?? (journeyRef.current.outcome?.id === id ? journeyRef.current.outcome : null)
    if (local?.context.criteriaUndecided || local?.context.candidateRefined) return
    const initial = { ack: local?.searchRunId && local.intakeRevision ? { runId: local.searchRunId, revision: local.intakeRevision } : null,
      pending: local?.pendingIntake ?? { pending: null, following: [] } }
    const previous = decisionOperations.current.get(id) ?? Promise.resolve(initial)
    const next = previous.then(async (state) => {
      let ack = state.ack
      const following = [...state.pending.following]
      if (kind) following.push({ kind, productId, runId: ack?.runId ?? await resolveRun() })
      let pending: ExplicitDecisionInput | null = state.pending.pending
      const persist = () => updateJourney((value) => ({ ...value,
        retained: value.retained.map((row) => row.id === id ? { ...row, searchRunId: ack?.runId ?? row.searchRunId, intakeRevision: ack?.revision ?? row.intakeRevision, pendingIntake: { pending, following: [...following] } } : row),
        outcome: value.outcome?.id === id ? { ...value.outcome, searchRunId: ack?.runId ?? value.outcome.searchRunId, intakeRevision: ack?.revision ?? value.outcome.intakeRevision, pendingIntake: { pending, following: [...following] } } : value.outcome,
      }))
      while (pending || following.length) {
        if (!pending) {
          const action = following.shift()!
          const runId = ack?.runId ?? action.runId
          if (!runId || action.kind === 'retained_candidate_removed' && !ack) continue
          const revision = (ack?.revision ?? 0) + 1
          pending = { recordId: id, revision, previousRevision: revision - 1, searchRunId: runId, kind: action.kind, productId: action.productId }
        }
        persist()
        if (!await recordExplicitDecision(pending)) { persist(); return { ack, pending: { pending, following } } }
        ack = { runId: pending.searchRunId!, revision: pending.revision }
        pending = null
        persist()
      }
      return { ack, pending: { pending: null, following: [] } }
    })
    decisionOperations.current.set(id, next)
  }
  useEffect(() => {
    // Replay exact pending operations, never recreate past UI actions under a new run.
    for (const row of [...journeyRef.current.retained, ...(journeyRef.current.outcome ? [journeyRef.current.outcome] : [])]) {
      if (row.pendingIntake?.pending || row.pendingIntake?.following.length) queueJourneyDecision(row.id, null, null, async () => null)
    }
  }, [])

  function retainCandidate(product: CatalogProduct) {
    if (ingredientResultsPending || !candidates.some(({ product: candidate }) => candidate.product_id === product.product_id)) return
    const context = journeyContext()
    if (!context) return
    if (journeyRef.current.retained.some((row) => row.active && row.candidate.productId === product.product_id && row.context.selectionKey === context.selectionKey)) return
    if (journeyRef.current.retained.filter((row) => row.active).length >= 5) { setRetainNotice('남긴 후보는 최대 5개입니다. 아래 기록에서 하나를 제거한 뒤 남겨 주세요.'); openJourneyRecords(); return }
    const previous = journeyRef.current.retained.find((row) => !row.active && row.candidate.productId === product.product_id && row.context.selectionKey === context.selectionKey)
    const row: RetainedCandidate = previous ? { ...previous, active: true, revision: previous.revision + 1, context, explanation: explanationFor(product) } : {
      id: crypto.randomUUID(), revision: 1, active: true, candidate: { productId: product.product_id, brand: product.brand, name: product.canonical_name },
      context, explanation: explanationFor(product), note: '', createdAt: new Date().toISOString(), searchRunId: null,
    }
    const saved = updateJourney((value) => ({ ...value, context, retained: previous ? value.retained.map((item) => item.id === row.id ? row : item) : [...value.retained, row] }))
    const message = saved ? '이 탭에 남겼습니다.' : '현재 화면에만 남겼습니다. 저장되지 않아 새로고침하면 후보가 사라질 수 있습니다.'
    setRetainNotice(`${product.brand} · ${product.canonical_name} — ${message}`)
    const generation = switchRunGeneration.current
    const pendingRun = switchRunTail.current
    const membership = considerationPromises.current.get(product.product_id)
    const initiallyPresented = trackedCandidates.some((item) => item.product.product_id === product.product_id)
    queueJourneyDecision(row.id, 'candidate_retained', product.product_id, async () => {
      const runId = await pendingRun
      if (!runId || generation !== switchRunGeneration.current) return null
      if (!initiallyPresented && !await membership) return null
      return runId
    })
  }

  function removeRetained(id: string) {
    const row = journeyRef.current.retained.find((item) => item.id === id)
    if (!row?.active) return
    const removal = removeRetainedCandidate(journeyRef.current, id)
    const result = removal.status
    if (result === 'blocked') {
      setRetainNotice(`${row.candidate.brand} · ${row.candidate.name} — 저장된 후보를 제거하지 못했습니다. 그대로 남겨 뒀으니 다시 시도해 주세요.`)
      return
    }
    const { records: next } = removal
    setJourneyStorageAvailable(result === 'stored')
    journeyRef.current = next
    setJourney(next)
    const message = result === 'stored' ? '남긴 후보에서 제거했습니다.' : '현재 화면에만 있었던 후보를 제거했습니다.'
    setRetainNotice(`${row.candidate.brand} · ${row.candidate.name} — ${message}`)
    queueJourneyDecision(id, 'retained_candidate_removed', row.candidate.productId, async () => row.searchRunId)
  }
  function setJourneyOutcome(kind: 'keep_current' | 'undecided') {
    const context = journeyContext()
    if (!context) return
    const previous = journeyRef.current.outcome?.context.selectionKey === context.selectionKey ? journeyRef.current.outcome : null
    if (previous?.kind === kind && JSON.stringify(previous.context.purpose) === JSON.stringify(context.purpose)) return
    const row = { ...previous, id: previous?.id ?? crypto.randomUUID(), revision: (previous?.revision ?? 0) + 1, kind, context, searchRunId: previous?.searchRunId ?? null }
    if (!updateJourney((value) => ({ ...value, context, outcome: row }), true)) {
      setRetainNotice('이번 정리를 저장하지 못했습니다. 기존 기록은 그대로입니다. 다시 시도해 주세요.')
      return
    }
    setRetainNotice('이번 정리를 이 탭에 기록했습니다.')
    const generation = switchRunGeneration.current
    const pendingRun = switchRunTail.current
    queueJourneyDecision(row.id, kind, null, async () => generation === switchRunGeneration.current ? pendingRun : null)
  }

  function confirmSwitch(retainedId: string | null): boolean {
    if (!journeyMounted.current) return false
    if (retainedId === null) {
      const result = removeConfirmedSwitch(journeyRef.current)
      if (result === 'blocked') return false
      const next = { ...journeyRef.current, confirmedSwitch: undefined }
      journeyRef.current = next
      setJourney(next)
      setJourneyStorageAvailable(result === 'stored')
      setRetainNotice(result === 'stored' ? '실제 교체 기록을 지웠습니다.' : '현재 화면에만 있었던 실제 교체 기록을 지웠습니다.')
      return true
    }
    const row = journeyRef.current.retained.find(item => item.active && item.id === retainedId)
    if (!row || row.candidate.productId === row.context.current.productId) return false
    const change = { retainedId: row.id, candidate: row.candidate, context: row.context }
    const result = saveConfirmedSwitch(journeyRef.current, change)
    if (result === 'blocked') return false
    const next = { ...journeyRef.current, confirmedSwitch: change }
    journeyRef.current = next
    setJourney(next)
    setJourneyStorageAvailable(result === 'stored')
    setRetainNotice(result === 'stored' ? '실제 교체를 이 탭에 기록했습니다.' : '교체 기록은 현재 화면에만 남았습니다. 새로고침 전에 복사해 두세요.')
    return true
  }

  function renderJourneyRecords() {
    return <>{retainNotice ? <p role="status">{retainNotice}</p> : null}<JourneyRecordsPanel records={journey} ingredientSources={listReasons.sources}
      selectionKey={journeySelectionKey()} storageAvailable={journeyStorageAvailable}
      hasPublicProduct={loading || error ? undefined : id => products.some(product => product.product_id === id)}
      onNote={(id, note) => updateJourney((value) => ({ ...value, retained: value.retained.map((row) => row.id === id ? { ...row, note } : row) }), true)}
      onQuestions={(id, checkQuestions) => updateJourney(value => ({ ...value, retained: value.retained.map(row => row.id === id ? { ...row, checkQuestions } : row) }), true)}
      onRemove={removeRetained} onOutcome={setJourneyOutcome} onConfirmSwitch={confirmSwitch} /></>
  }
  useEffect(() => {
    if (step !== 'results') return
    const context = journeyContext()
    if (context) updateJourney((value) => ({ ...value, context }))
  }, [step, activeSession.appliedCriteriaKey, currentVariantText, candidateFeedTypes, candidateRecipeFamilies, candidateSource, sourceViewLabel, journey.purpose])

  function renderRetainAction(product: CatalogProduct) {
    if (ingredientResultsPending && ingredientLoad) return <div className="journey-retain">
      <strong>{product.brand} · {product.canonical_name}</strong>
      <p>선택한 원료 정보를 확인한 뒤 후보로 남길 수 있습니다.</p>
      {ingredientLoad.status === 'idle' ? <button className="primary-action" type="button" onClick={ingredientLoad.onRequest}>원료 조건 확인</button>
        : <CatalogIngredientNotice load={ingredientLoad} />}
    </div>
    const evaluation = candidates.find((item) => item.product.product_id === product.product_id)
    if (!evaluation) return <div className="journey-retain">
      <strong>{product.brand} · {product.canonical_name}</strong>
      <p>현재 조건에서 제외된 제품입니다. 제품 정보는 볼 수 있지만 이번 비교에 새로 담거나 후보로 남길 수 없습니다.</p>
    </div>
    const explanation = explanationFor(product)
    const retained = journey.retained.find((row) => row.active && row.candidate.productId === product.product_id && row.context.selectionKey === journeySelectionKey())
    const full = journey.retained.filter((row) => row.active).length >= 5
    return <div className="journey-retain"><strong>{product.brand} · {product.canonical_name}</strong>
      {currentProduct ? <p>지금 사료: {currentProduct.brand} · {currentProduct.canonical_name} · {currentVariantText}</p> : null}
      {explanation ? <CandidateExplanationView value={explanation} /> : evaluation ? <RelationBlock evaluation={{ ...evaluation, keepMatches: [], changeMatches: [], unknowns: [] }} ingredientTerms={ingredientAvoidTerms} source={listReasons.byProduct.get(product.product_id)} /> : null}
      {!explanation && evaluation ? <dl className="journey-related-facts">
        {evaluation.changeMatches.length ? <div><dt>바꾸고 싶은 점에서 확인</dt><dd>{evaluation.changeMatches.map(candidateRelationLabel).join(' · ')}</dd></div> : null}
        {evaluation.keepMatches.length ? <div><dt>유지할 점에서 확인</dt><dd>{evaluation.keepMatches.map(candidateRelationLabel).join(' · ')}</dd></div> : null}
        {evaluation.unknowns.length ? <div><dt>자료로 확인하지 못한 점</dt><dd>{evaluation.unknowns.map(candidateRelationLabel).join(' · ')}</dd></div> : null}
      </dl> : null}
      <button className={retained ? 'secondary-action' : 'primary-action'} type="button" aria-controls={retained ? retainedCandidateHeadingId(retained.id) : undefined} onClick={() => retained ? openJourneyRecords(retained.id) : retainCandidate(product)}>{retained ? '후보로 남김 · 기록 보기' : '후보로 남기기'}</button>
      {full && !retained ? <p>5개를 남겼습니다. <button className="journey-inline-action" type="button" aria-controls="journey-records" onClick={() => openJourneyRecords()}>남긴 후보 정리</button></p> : null}</div>
  }
  function renderCandidateContext(product: CatalogProduct, selectTab: (tab: SwitchSessionState['detailTab']) => void) {
    const evaluation = candidates.find((item) => item.product.product_id === product.product_id)
    if (!evaluation || !currentProduct) return null
    const basketFull = compareIds.length >= 5 && !compareIds.includes(product.product_id)
    return <section className="detail-selection-context" aria-label="현재 사료와 선택한 조건의 확인 결과">
      <DecisionPurposeSummary purpose={journey.purpose} compact />
      {sourceViewLabel ? <p className="source-view-context">{sourceViewLabel} · 목록을 나눈 기준이며 이 제품의 품질이나 적합성을 뜻하지 않습니다.</p> : null}
      <p className="detail-selection-baseline" tabIndex={-1}>지금 먹이는 사료 · <strong>{currentProduct.brand} · {currentProduct.canonical_name}</strong> · {currentVariantText}</p>
      {ingredientAvoidTerms.length ? <p className="detail-selection-terms">피하고 싶은 원료 · {ingredientAvoidTerms.map(ingredientLabel).join(' · ')}</p> : null}
      {!purposeFocus ? <RelationBlock evaluation={ingredientAvoidTerms.length ? { ...evaluation, keepMatches: [], changeMatches: [], unknowns: [] } : evaluation} ingredientTerms={ingredientAvoidTerms} source={listReasons.byProduct.get(product.product_id)} /> : null}
      <div className="detail-criterion-actions">
        {ingredientAvoidTerms.length ? <button className="primary-action detail-criterion-action" type="button" onClick={() => selectTab('ingredients')}>{evaluation.ingredientInsufficient.length ? '원재료부터 확인 →' : '원재료 확인 →'}</button> : <button className="primary-action detail-criterion-action" type="button" disabled={basketFull} onClick={() => compareCandidateFacts(product.product_id)}>현재 사료와 영양 비교 →</button>}
        {ingredientAvoidTerms.length && !evaluation.ingredientInsufficient.length ? <button className="detail-inline-link" type="button" disabled={basketFull} onClick={() => compareCandidateFacts(product.product_id)}>영양도 비교하기 →</button> : null}
      </div>
      {basketFull && basketEntries.length ? <details className="detail-compare-basket">
        <summary>비교 목록 정리 · {compareIds.length}/5</summary>
        <p>기존 후보 하나를 제거하면 이 화면에서 비교에 담을 수 있습니다.</p>
        <ul>{basketEntries.map(({ id, name, eligible }) => <li key={id}>
          <span>{name}{!eligible ? ' · 현재 조건에서 제외' : null}</span>
          <button className="detail-inline-link" type="button" aria-label={`${name} 비교 목록에서 제거`} onClick={event => {
            if (document.activeElement === event.currentTarget) {
              event.currentTarget.closest('.detail-selection-context')?.querySelector<HTMLElement>('.detail-selection-baseline')?.focus({ preventScroll: true })
            }
            removeSwitchCompare(id)
          }}>제거</button>
        </li>)}</ul>
      </details> : null}
    </section>
  }
  function compareCandidateFacts(productId: string, tab: 'nutrition' | 'ingredients' = 'nutrition') {
    if (compareIds.length >= 5 && !compareIds.includes(productId)) return
    if (!compareIds.includes(productId)) recordSwitchConsideration(productId, 'compare_add')
    requestExplicitScroll('compare')
    updateSession((current) => ({ ...current, selectedCandidateId: productId, compareIds: current.compareIds.includes(productId) ? current.compareIds : [...current.compareIds, productId], compareCandidateId: productId, compareOpen: true, compareTab: tab, detailProductId: null, detailTab: 'overview' }), 'push', 'compare')
  }
  function renderJourneyOverlays() {
    return <>{memoOpen ? <JourneyMemo value={journey.memo} onSave={(memo) => updateJourney((value) => ({ ...value, memo, context: journeyContext() }), true)} onClose={() => setMemoOpen(false)} /> : null}
      {restartOpen ? <JourneyDialog title="새로 찾아볼까요?" onClose={() => setRestartOpen(false)}><p>탐색 메모, 남긴 후보와 교체 기록이 지워집니다. 필요하면 먼저 복사해 두세요.</p>{journeyClearFailed ? <JourneyClearError /> : null}<button className="secondary-action" type="button" onClick={() => setCopyOpen(true)}>기록 복사</button><button className="primary-action" type="button" onClick={confirmLocalRestart}>새로 찾기</button></JourneyDialog> : null}
      {copyOpen ? <JourneyCopy records={journey} onClose={() => setCopyOpen(false)} /> : null}</>
  }

  function toggleCompare(productId: string) {
    if (compareIds.includes(productId)) {
      removeSwitchCompare(productId)
      return
    }
    if (compareIds.length >= 5) return
    recordSwitchConsideration(productId, 'compare_add')
    updateSession(current => current.compareIds.includes(productId) || current.compareIds.length >= 5
      ? current : { ...current, compareIds: [...current.compareIds, productId] })
  }

  function confirmCurrentProduct(product: CatalogProduct) {
    requestExplicitScroll('sku')
    if (currentProductId === product.product_id) {
      setStep('sku')
      return
    }
    switchRunGeneration.current += 1
    switchRunTail.current = Promise.resolve(null)
    switchRunId.current = null
    const next = createInitialSwitchSession(query, activeSession.restartId)
    next.currentProductId = product.product_id
    next.step = 'sku'
    updateSession(next, 'push', 'step')
    setMissingSavedVariantFor(null)
    setVariants([])
    setVariantError(null)
    setKeepConflictNotice(null)
    setIngredientSearch('')
    setCandidateSearch('')
  }

  function resetCurrentProduct() {
    updateJourney(value => ({ ...value, purpose: value.purpose ? { ...value.purpose, positives: '' } : undefined }))
    requestExplicitScroll('current')
    switchRunGeneration.current += 1
    switchRunTail.current = Promise.resolve(null)
    switchRunId.current = null
    const request = variantRequest.current
    variantRequest.current = null
    variantRequestId.current += 1
    request?.controller.abort()
    setVariantLoading(false)
    setMissingSavedVariantFor(null)
    setVariants([])
    setVariantError(null)
    setKeepConflictNotice(null)
    setIngredientSearch('')
    setCandidateSearch('')
    updateSession(createInitialSwitchSession(query, activeSession.restartId), 'replace', null)
  }

  function toggleChangeBrandSelection() {
    setNoChangeIntent(false)
    const nextValue = !changeBrand
    if (nextValue && keepBrand) {
      setKeepBrand(false)
      setKeepConflictNotice('브랜드 유지 조건을 해제했습니다.')
    }
    setChangeBrand(nextValue)
  }

  function toggleChangeArray(field: 'officialTargets' | 'features' | 'recipeFamilies', value: string) {
    setNoChangeIntent(false)
    const nextValues = toggleValue(change[field], value)
    if (field === 'recipeFamilies' && nextValues.length > 0 && keep.recipeFamilies.length > 0) {
      setKeep((current) => ({ ...current, recipeFamilies: [] }))
      setKeepConflictNotice('다른 레시피를 골라 이전의 레시피 유지 선택을 해제했습니다.')
    }
    setChange((current) => ({ ...current, [field]: nextValues }))
  }

  function setChangeSingle(field: 'feedType' | 'lifeStage', value: string) {
    setNoChangeIntent(false)
    const nextValue = change[field] === value ? '' : value
    if (field === 'lifeStage' && nextValue !== 'adult') setIncludeAllLifeStages(false)
    if (nextValue && keep[field]) {
      setKeep((current) => ({ ...current, [field]: '' }))
      setKeepConflictNotice(field === 'feedType'
        ? '사료 형태 유지 조건을 해제했습니다.'
        : '연령 유지 조건을 해제했습니다.')
    }
    setChange((current) => ({ ...current, [field]: nextValue }))
  }

  function toggleKeepArray(field: 'officialTargets' | 'features' | 'recipeFamilies', value: string) {
    setKeep((current) => ({ ...current, [field]: toggleValue(current[field], value) }))
  }

  function setKeepSingle(field: 'feedType' | 'lifeStage', value: string) {
    if (field === 'lifeStage' && (keep[field] === value || value !== 'adult')) setIncludeAllLifeStages(false)
    setKeep((current) => ({ ...current, [field]: current[field] === value ? '' : value }))
  }

  function restartTask() {
    if (onRestart) onRestart()
    else if (hasJourneyWork(journeyRef.current)) { setJourneyClearFailed(false); setRestartOpen(true) }
    else { clearJourneyRecords(); updateSession(createInitialSwitchSession('', crypto.randomUUID()), 'replace', null) }
  }

  function confirmLocalRestart() {
    if (!clearJourneyRecords()) { setJourneyClearFailed(true); return }
    const next = readJourneyRecords()
    journeyRef.current = next
    setJourney(next)
    setJourneyStorageAvailable(journeyRecordsStorageAvailable())
    setRestartOpen(false)
    updateSession(createInitialSwitchSession('', crypto.randomUUID()), 'replace', null)
  }

  function retryCurrentCatalog(event: MouseEvent<HTMLButtonElement>) {
    if (event.currentTarget === document.activeElement) {
      (currentSearchHeadingRef.current ?? switchNavigationRef.current)?.focus({ preventScroll: true })
    }
    onRetryCatalog()
  }

  function renderNavigation() {
    return <div ref={switchNavigationRef} className="switch-task-navigation" tabIndex={-1} role="group" aria-label="교체 비교 진행 상태">
      <SwitchTopbar productCount={products.length} loading={loading} error={error} onHome={onHome} onModeChange={onModeChange} onRestart={restartTask} />
      {renderVariantRestoreStatus()}
    </div>
  }

  function renderCurrentStage() {
    return (
      <main className="switch-find-stage">
        <section className="switch-find-hero">

          <h1 ref={currentSearchHeadingRef} tabIndex={-1}>현재 먹이는 사료를 찾으세요.</h1>
          <p>제품과 포장을 고른 뒤, 바꿀 점과 유지할 점을 정합니다.</p>
          {missingCurrent && !currentProductId ? <p role="status">저장된 현재 사료가 목록에 없어 검색 화면으로 돌아왔어요. 현재 사료를 다시 고르면 됩니다. 남긴 기록은 지우지 않았어요.</p> : null}
          <label className="switch-find-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
            <input
              ref={currentSearchInputRef}
              autoFocus={step === 'current'}
              type="search"
              value={query}
              placeholder="브랜드 또는 제품명 검색"
              onChange={(event) => {
                if (currentProductId) resetCurrentProduct()
                setQuery(event.target.value)
              }}
            />
          </label>
          {(missingCurrent || error) && hasJourneyWork(journey) ? <JourneyRecoveryCopy records={journey} /> : null}
        </section>

        <section className={previewProduct ? 'switch-find-body is-inspecting' : 'switch-find-body'}>
          <div className="switch-find-results">
            <div className="switch-find-results-heading">
              <strong>검색 결과</strong>
              <span>{loading || error || currentNameOnly ? null : query.trim() ? `${searchResults.length}개 표시` : '브랜드 또는 제품명의 일부를 입력하세요.'}</span>
            </div>
            <div className="switch-find-results-list">
              {error ? <div className="switch-state-message is-error" role="alert"><span>{error}</span><button className="state-retry" type="button" onClick={retryCurrentCatalog}>다시 시도</button></div> : null}
              {loading ? <div className="switch-state-message" role="status">제품 데이터를 불러오는 중입니다.</div> : null}
              {!loading && !error && currentNameOnly ? <PackageSearchRecovery status={packageStatus}
                onRetry={onRetryPackages ? () => { currentSearchInputRef.current?.focus(); onRetryPackages() } : undefined}
                onNameOnly={() => { if (currentProductId) resetCurrentProduct(); setQuery(currentNameOnly); currentSearchInputRef.current?.focus() }} /> : null}
              {!loading && !error && !currentNameOnly && query.trim() && searchResults.length === 0 ? <div className="switch-state-message"><strong>검색 결과가 없습니다.</strong><span>검색어를 바꾸거나 제품명을 더 짧게 입력해 보세요.</span><span>정보 확인 중인 일부 제품은 현재 검색 결과에서 제외되어 있어, 제품명을 정확히 입력해도 보이지 않을 수 있습니다.</span></div> : null}
              {searchResults.map((product) => (
                <button
                  className={currentProductId === product.product_id ? 'switch-find-result is-selected' : 'switch-find-result'}
                  key={product.product_id}
                  type="button"
                  onClick={() => confirmCurrentProduct(product)}
                >
                  <ProductImage className="switch-find-result-image" product={product} />
                  <span className="switch-find-result-copy">
                    <span>{product.brand}</span>
                    <strong>{product.canonical_name}</strong>
                    <small>
                      {product.feed_type ?? '형태 미확인'} ·{' '}
                      {product.life_stage ? optionLabel(product.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'} ·{' '}
                      {representativePackageLabel(product)}
                    </small>
                  </span>
                  <span className="switch-find-result-open">확인 →</span>
                </button>
              ))}
            </div>
          </div>

          {previewProduct ? (
            <aside className="switch-current-preview switch-current-package">
              <div className="switch-preview-topline"><span>지금 먹이는 사료</span><button type="button" onClick={resetCurrentProduct}>닫기 ×</button></div>
              <section className="switch-preview-identity">
                <ProductImage className="switch-preview-image" product={previewProduct} />
                <div><span>{previewProduct.brand}</span><h2>{previewProduct.canonical_name}</h2><p>{previewProduct.feed_type ?? '형태 미확인'} · {previewProduct.life_stage ? optionLabel(previewProduct.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'}</p></div>
              </section>
              {renderSkuStep()}
            </aside>
          ) : null}
        </section>
      </main>
    )
  }

  function renderSkuStep() {
    if (!currentProduct) return null
    const matchedPackageLabels = matchingPackageLabels(variants.map(variant => variantLabel(variant, false)), query)
    const hasConfirmedSelection = !variantLoading && !variantError && selectedVariant?.product_id === currentProduct.product_id
    const savedVariantMissing = !variantLoading && !variantError && variantSelection.kind === 'unselected' && missingSavedVariantFor === currentProduct.product_id
    return <section className="switch-sku-step switch-inline-packages" aria-label="사용 중인 포장">
      <h2 ref={packageHeadingRef} tabIndex={-1} aria-describedby={savedVariantMissing ? 'switch-saved-variant-missing' : undefined}>먹이는 포장을 골라주세요.</h2>
      {savedVariantMissing ? <p className="switch-state-message" id="switch-saved-variant-missing" role="status">저장된 사용 규격을 현재 판매 목록에서 찾지 못했습니다. 먹이는 포장을 다시 고르거나 ‘사용 규격을 모르겠어요’를 선택해 주세요. 비교 목록과 조건은 그대로입니다.</p> : null}
          <section className="switch-sku-list">
            {variantLoading ? (
              <div className="switch-state-message" role="status">판매 규격을 불러오는 중입니다.</div>
            ) : variantError ? (
              <div className="switch-state-message is-error" role="alert"><span>{variantError}</span><button className="state-retry" type="button" onClick={event => {
                // The retry control disappears while loading; return to the chooser, not the page start.
                if (document.activeElement === event.currentTarget) packageHeadingRef.current?.focus({ preventScroll: true })
                loadVariants(currentProduct.product_id)
              }}>다시 시도</button></div>
            ) : variants.length === 0 ? (
              <div className="switch-state-message">선택할 수 있는 판매 규격을 확인하지 못했습니다.</div>
            ) : variants.map((variant) => (
              <button
                className={currentVariantId === variant.variant_id ? 'switch-sku-option is-selected' : 'switch-sku-option'}
                key={variant.variant_id}
                type="button"
                aria-pressed={currentVariantId === variant.variant_id}
                onClick={() => selectCurrentVariant(variant.variant_id)}
              >
                <span>
                  <strong>{variantLabel(variant)}</strong>
                  {[variant.units_per_sale && variant.units_per_sale > 1 ? '묶음 판매' : null, matchedPackageLabels.has(variantLabel(variant, false)) ? '검색한 규격' : null].filter(Boolean).map(label => <small key={label}>{label}</small>)}
                </span>
                <b>{currentVariantId === variant.variant_id ? '선택됨' : '선택'}</b>
              </button>
            ))}
          </section>
          {currentVariantId && !hasConfirmedSelection ? <p className="switch-option-empty">이전에 고른 규격은 판매 규격을 다시 확인하면 사용할 수 있습니다.</p> : null}
          <div className="switch-step-actions">
            <button className="switch-secondary-action" type="button" onClick={() => { requestExplicitScroll('change'); setMissingSavedVariantFor(null); setSessionField('variantSelection', { kind: 'unknown', variantId: null }); setStep('change', 'push', 'step') }}>사용 규격을 모르겠어요</button>
            <button className="switch-primary-action" type="button" disabled={!hasConfirmedSelection} onClick={() => { requestExplicitScroll('change'); setStep('change', 'push', 'step') }}>다음 →</button>
          </div>
    </section>
  }

  function renderIngredientAvoidance() {
    if (!currentProduct) return null
    const confirmedTerms = currentProduct.confirmed_present_ingredient_terms
    const ingredientEvidenceAvailable = confirmedTerms != null
    const inlineRecovery = purposeFocus === 'ingredients' && ingredientFactsPending
    const currentConfirmed = (confirmedTerms ?? [])
      .filter((term) => !ingredientAvoidTerms.includes(term))
      .sort((a, b) => ingredientLabel(a).localeCompare(ingredientLabel(b), 'ko-KR'))

    return (
      <CriterionSection title="피하고 싶은 원료" hint={ingredientEvidenceAvailable ? "현재 확인된 원재료 기준" : "선택한 원료 관리"}>
        {ingredientAvoidTerms.length > 0 ? (
          <div className="switch-ingredient-selected">
            {ingredientAvoidTerms.map((term) => <button key={term} type="button" onClick={() => removeIngredientAvoid(term)}>{ingredientLabel(term)} ×</button>)}
          </div>
        ) : null}

        {inlineRecovery ? <CatalogIngredientNotice load={ingredientLoad} /> : null}

        {currentConfirmed.length > 0 ? (
          <div className="switch-current-ingredients">
            <span>현재 제품에서 확인됨</span>
            <div>
              {currentConfirmed.slice(0, 12).map((term) => (
                <button key={term} type="button" onClick={() => addIngredientAvoid(term)}>
                  <strong>{ingredientLabel(term)}</strong>
                  <small>{ingredientEvidenceLabel(currentProduct, term)}</small>
                </button>
              ))}
            </div>
          </div>
        ) : !inlineRecovery && (!ingredientEvidenceAvailable || confirmedTerms.length === 0) ? (
          <p className="switch-option-empty">{ingredientEvidenceAvailable ? '현재 사료에서 확인한 원료가 아직 없습니다. 이름으로 검색해 보세요.' : '현재 사료의 원료 확인 자료를 불러오기 전입니다. 이미 고른 원료를 지울 수 있어요.'}</p>
        ) : null}

        {ingredientEvidenceAvailable ? <input className="switch-ingredient-search" type="search" value={ingredientSearch} placeholder="원료 검색 · 예: 닭, 연어" onChange={(event) => setIngredientSearch(event.target.value)} /> : null}
        {ingredientEvidenceAvailable && ingredientSearch.trim() ? (
          <div className="switch-ingredient-search-results">
            {ingredientSearchResults.length > 0 ? ingredientSearchResults.map((term) => (
              <button key={term} type="button" onClick={() => addIngredientAvoid(term)}><strong>{ingredientLabel(term)}</strong><small>{term}</small></button>
            )) : <span>확인 대상 원료에서 찾지 못했습니다.</span>}
          </div>
        ) : null}
        <p className="switch-ingredient-note">해당 원료가 <strong>확인된</strong> 제품은 후보에서 제외합니다. 미확인인 제품도 남으며, 원료가 없다는 보장은 아닙니다.</p>
      </CriterionSection>
    )
  }

  function renderChangeStep() {
    if (!currentProduct) return null
    const showBrowseFirst = !purposeFocus && !hasChange && !noChangeIntent && !keepBrand && criteriaCount(keep) === 0
    const keepableFeedType = change.feedType ? null : currentProduct.feed_type
    const feedOptions = FEED_TYPES.filter(([value]) => value !== currentProduct.feed_type)
    const lifeOptions = LIFE_STAGES.filter(([value]) => value !== currentProduct.life_stage)
    const targetOptions = TARGETS.filter(([value]) => !currentProduct.official_targets.includes(value))
    const featureOptions = FEATURES.filter(([value]) => !currentProduct.features.includes(value))
    const recipeOptions = currentRecipeFamilies.length > 0
      ? RECIPE_FAMILIES.filter(([value]) => !currentRecipeFamilies.includes(value))
      : RECIPE_FAMILIES
    const recipeHint = currentRecipeFamilies.length > 0
      ? `현재 · ${compactList(currentRecipeFamilies, RECIPE_FAMILY_LABELS)}`
      : change.recipeFamilies.length ? '지금 사료의 레시피 정보가 없어, 다른 레시피인지 비교하기 어려워요.' : undefined
    const additionalControlsId = 'switch-change-additional-controls'

    const renderLifeStage = () => (
      <CriterionSection title="대상 연령" selectionHint="하나 선택" hint={currentProduct.life_stage ? `현재 · ${optionLabel(currentProduct.life_stage, LIFE_STAGE_LABELS)}` : '지금 사료는 미확인'}>
        <ChoiceButtons selectionMode="single" options={lifeOptions} selected={change.lifeStage ? [change.lifeStage] : []} onToggle={(value) => setChangeSingle('lifeStage', value)} />
        {change.lifeStage === 'adult' ? <><button className={includeAllLifeStages ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={includeAllLifeStages} onClick={() => setIncludeAllLifeStages(!includeAllLifeStages)}>전연령도 함께 보기</button><p className="switch-option-empty">성묘와 전연령은 다른 제품 표기입니다. 함께 보면 두 표기를 구분해 보여줍니다.</p></> : null}
      </CriterionSection>
    )
    const renderOfficialTargets = () => (
      <CriterionSection title="실내묘·중성화묘" selectionHint="여러 개 선택" hint="제품에 적힌 대상">
        <ChoiceButtons options={targetOptions} selected={change.officialTargets} onToggle={(value) => toggleChangeArray('officialTargets', value)} emptyText="추가로 고를 대상 표기가 없습니다." />
      </CriterionSection>
    )
    const renderFeatures = () => (
      <CriterionSection title="제품에 적힌 특징" selectionHint="여러 개 선택">
        <ChoiceButtons options={featureOptions} selected={change.features} onToggle={(value) => toggleChangeArray('features', value)} />
      </CriterionSection>
    )
    const renderRecipeFamilies = () => (
      <CriterionSection title="어떤 레시피를 찾으세요?" selectionHint="여러 개 선택" hint={recipeHint}>
        <ChoiceButtons options={recipeOptions.map(([value, label]) => [value, `${label} 레시피`] as const)} selected={change.recipeFamilies} onToggle={(value) => toggleChangeArray('recipeFamilies', value)} />
      </CriterionSection>
    )
    const renderRecipeTraits = () => !currentIsGrainFree ? (
      <CriterionSection title="그레인프리 표기" hint={currentRecipeTraits.length > 0 ? '현재 제품의 공식 표기 기준' : '현재 제품 표기 미확인'}>
        <button className={change.grainFree ? 'switch-choice wide is-active' : 'switch-choice wide'} type="button" aria-pressed={change.grainFree} onClick={() => { setNoChangeIntent(false); setChange((current) => ({ ...current, grainFree: !current.grainFree })) }}>Grain-Free 표기</button>
      </CriterionSection>
    ) : null

    return (
      <div className="switch-step-layout switch-decision-step-layout switch-decision-refinement switch-prototype-decision switch-change-step">
        <ReferenceRail product={currentProduct} variantText={currentVariantText} step="change" onChangeProduct={resetCurrentProduct} />
        <main className="switch-step-main">
          <div className="switch-step-header">
            <span>바꿀 점</span>
            <h1 tabIndex={-1}>무엇을 바꾸고 싶나요?</h1>
            <p>달라졌으면 하는 점을 골라주세요.</p>
            {showBrowseFirst ? <button className="journey-inline-action" type="button" onClick={applySwitchCriteria}>후보부터 보기 →</button> : null}
          </div>

          {!purposeFocus ? <div className="journey-memo-entry">
            {!journey.memo ? <span>찾으면서 기억해 둘 점</span> : null}
            <button className="journey-inline-action" type="button" onClick={() => setMemoOpen(true)}>{journey.memo ? '내 메모 보기' : '메모하기 (선택)'}</button>
            {journey.memo ? <button className="journey-inline-action" type="button" onClick={() => {
              keepHeadingRef.current?.focus({ preventScroll: true })
              keepHeadingRef.current?.scrollIntoView({ block: 'start' })
            }}>유지할 점 고르기 ↓</button> : null}
          </div> : null}
          {keepConflictNotice ? <p className="switch-option-empty" role="status">{keepConflictNotice}</p> : null}
          {ingredientFactsPending && purposeFocus !== 'ingredients' ? <CatalogIngredientNotice load={ingredientLoad} /> : null}
          <DecisionPurposeEditor
            value={journey.purpose}
            onChange={purpose => { updateJourney(value => ({ ...value, purpose })); if (purpose.focus !== 'disclosure' && purpose.focus !== 'ingredients') setSessionField('candidateSource', 'off') }}
            keepChoice={keepableFeedType ? <button
              className={keep.feedType === keepableFeedType ? 'switch-choice is-active' : 'switch-choice'}
              type="button"
              aria-pressed={keep.feedType === keepableFeedType}
              onClick={() => setKeepSingle('feedType', keepableFeedType)}
            >지금처럼 {keepableFeedType} 유지</button> : null}
            onViewCandidates={applySwitchCriteria}
          />
          {purposeFocus === 'ingredients' ? renderIngredientAvoidance() : null}
          {purposeFocus === 'disclosure' ? <p className="switch-focus-intro">후보에서 원료 목록과 세부 종류의 표기를 함께 살펴봅니다. 같은 형태를 유지하고 싶다면 아래에서 골라주세요.</p> : null}
          {purposeFocus === 'energy' ? <p className="switch-focus-intro">후보에서 현재 사료와 표기 열량을 비교합니다. 같은 형태를 유지하고 싶다면 아래에서 골라주세요.</p> : null}
          <details className="switch-other-conditions" open={!purposeFocus || purposeFocus === 'other' || undefined}>
          <summary>제품 조건을 직접 고르기</summary>
          <div className="switch-criteria-columns switch-change-desktop-criteria">
            <div>
              <CriterionSection title="브랜드" hint={`현재 · ${currentProduct.brand}`}>
                <button className={changeBrand ? 'switch-choice wide is-active' : 'switch-choice wide'} type="button" aria-pressed={changeBrand} onClick={toggleChangeBrandSelection}>다른 브랜드로 보기</button>
              </CriterionSection>
              <CriterionSection title="사료 형태" selectionHint="하나 선택" hint={currentProduct.feed_type ? `현재 · ${currentProduct.feed_type}` : '지금 사료는 미확인'}>
                <ChoiceButtons selectionMode="single" options={feedOptions} selected={change.feedType ? [change.feedType] : []} onToggle={(value) => setChangeSingle('feedType', value)} />
              </CriterionSection>
              {renderLifeStage()}
              {purposeFocus !== 'ingredients' ? renderIngredientAvoidance() : null}
            </div>
            <div>
              {renderOfficialTargets()}
              {renderFeatures()}
              {renderRecipeFamilies()}
              {renderRecipeTraits()}
            </div>
          </div>

          <div className="switch-change-mobile-criteria">
            <div className="switch-change-mobile-basic">
              <CriterionSection title="브랜드" hint={`현재 · ${currentProduct.brand}`}>
                <button className={changeBrand ? 'switch-choice wide is-active' : 'switch-choice wide'} type="button" aria-pressed={changeBrand} onClick={toggleChangeBrandSelection}>다른 브랜드로 보기</button>
              </CriterionSection>
              <CriterionSection title="사료 형태" selectionHint="하나 선택" hint={currentProduct.feed_type ? `현재 · ${currentProduct.feed_type}` : '지금 사료는 미확인'}>
                <ChoiceButtons selectionMode="single" options={feedOptions} selected={change.feedType ? [change.feedType] : []} onToggle={(value) => setChangeSingle('feedType', value)} />
              </CriterionSection>
            </div>

            <section className="switch-change-additional-disclosure">
              <button
                className="switch-change-additional-toggle"
                type="button"
                aria-expanded={changeAdditionalOpen}
                aria-controls={additionalControlsId}
                onClick={() => setChangeAdditionalOpen((value) => !value)}
              >
                <span className="switch-change-additional-toggle-copy">
                  <strong>추가 변경 조건</strong>
                  <small>{changeAdditionalLabels.length > 0 ? `${changeAdditionalLabels.length}개 선택` : '연령·원료·레시피 등'}</small>
                </span>
                <span className="switch-change-additional-state" aria-hidden="true">{changeAdditionalOpen ? '접기 ↑' : '펼치기 ↓'}</span>
              </button>
              {!changeAdditionalOpen && changeAdditionalLabels.length > 0 ? <p className="switch-change-additional-summary">{changeAdditionalLabels.join(' · ')}</p> : null}
              <div id={additionalControlsId} className="switch-change-additional-content" hidden={!changeAdditionalOpen}>
                {renderRecipeFamilies()}
                {renderLifeStage()}
                {purposeFocus !== 'ingredients' ? renderIngredientAvoidance() : null}
                {renderOfficialTargets()}
                {renderFeatures()}
                {renderRecipeTraits()}
              </div>
            </section>
          </div>

          <button
            className={noChangeIntent ? 'switch-no-change is-selected' : 'switch-no-change'}
            aria-pressed={noChangeIntent}
            type="button"
            onClick={() => {
              setChange(EMPTY_CRITERIA)
              setChangeBrand(false)
              setIngredientAvoidTerms([])
              setIngredientSearch('')
              setKeepConflictNotice(null)
              setNoChangeIntent((value) => !value)
            }}
          >
            <strong>특별히 바꾸고 싶은 점 없음</strong>
          </button>

          </details>
          {renderKeepChoices()}
          <div className="switch-step-actions">
            <button className="switch-secondary-action" type="button" onClick={() => backToStep('sku')}>← 현재 사료와 포장</button>
            <button className="switch-primary-action" type="button" onClick={applySwitchCriteria}>{showBrowseFirst ? '후보 보기 →' : hasChange || noChangeIntent ? '후보 제품 보기 →' : '후보부터 보기 →'}</button>
          </div>
        </main>
      </div>
    )
  }

  function renderKeepChoices() {
    if (!currentProduct) return null
    return <section className="switch-inline-keep" aria-labelledby="switch-keep-title">
      <h2 id="switch-keep-title" ref={keepHeadingRef} tabIndex={-1}>그대로 두고 싶은 점</h2>
      <p>지금 사료와 같았으면 하는 항목만 골라주세요.</p>
      <div className="switch-keep-options">
        {!changeBrand ? <button className={keepBrand ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={keepBrand} onClick={() => setKeepBrand(value => !value)}>{currentProduct.brand} 유지</button> : null}
        {!change.feedType && currentProduct.feed_type ? <button className={keep.feedType ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={Boolean(keep.feedType)} onClick={() => setKeepSingle('feedType', currentProduct.feed_type!)}>{currentProduct.feed_type} 유지</button> : null}
        {!change.lifeStage && currentProduct.life_stage ? <button className={keep.lifeStage ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={Boolean(keep.lifeStage)} onClick={() => setKeepSingle('lifeStage', currentProduct.life_stage!)}>{optionLabel(currentProduct.life_stage, LIFE_STAGE_LABELS)} 유지</button> : null}
        {!change.recipeFamilies.length ? currentRecipeFamilies.map(value => <button key={value} className={keep.recipeFamilies.includes(value) ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={keep.recipeFamilies.includes(value)} onClick={() => toggleKeepArray('recipeFamilies', value)}>{optionLabel(value, RECIPE_FAMILY_LABELS)} 레시피 유지</button>) : null}
        {currentProduct.official_targets.map(value => <button key={value} className={keep.officialTargets.includes(value) ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={keep.officialTargets.includes(value)} onClick={() => toggleKeepArray('officialTargets', value)}>{optionLabel(value, TARGET_LABELS)}</button>)}
      </div>
      {keep.lifeStage === 'adult' ? <div><button className={includeAllLifeStages ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={includeAllLifeStages} onClick={() => setIncludeAllLifeStages(!includeAllLifeStages)}>전연령도 함께 보기</button><p className="switch-option-empty">성묘와 전연령은 다른 제품 표기입니다. 함께 보면 두 표기를 구분해 보여줍니다.</p></div> : null}
      {currentProduct.features.length || (!change.grainFree && currentIsGrainFree) ? <details className="switch-keep-extra"><summary>제품 특징도 고르기</summary>
        <div className="switch-keep-options">
          {currentProduct.features.map(value => <button key={value} className={keep.features.includes(value) ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={keep.features.includes(value)} onClick={() => toggleKeepArray('features', value)}>{optionLabel(value, FEATURE_LABELS)} 표기 유지</button>)}
          {!change.grainFree && currentIsGrainFree ? <button className={keep.grainFree ? 'switch-choice is-active' : 'switch-choice'} type="button" aria-pressed={keep.grainFree} onClick={() => setKeep(current => ({ ...current, grainFree: !current.grainFree }))}>Grain-Free 표기 유지</button> : null}
        </div>
      </details> : null}
    </section>
  }

  function applySwitchCriteria() {
    const selectionState = { ...activeSession, criteriaUndecided: !hasChange && !noChangeIntent }
    const selectionKey = switchSelectionKey(selectionState)
    const preserveBrowse = (selectionState.criteriaUndecided || selectionState.noChangeIntent) && activeSession.appliedCriteriaKey === selectionKey
    selectionState.candidateFeedTypes = preserveBrowse ? candidateFeedTypes : []
    selectionState.candidateRecipeFamilies = preserveBrowse ? candidateRecipeFamilies : []
    selectionState.candidateSource = sourceFocusAllowed && activeSession.appliedCriteriaKey === selectionKey ? candidateSource : 'off'
                requestExplicitScroll('results')
                beginSwitchRun('submitted', selectionState)
                updateSession((current) => ({
                  ...current,
                  criteriaUndecided: selectionState.criteriaUndecided,
                  selectedCandidateId: null,
                  visibleCandidateCount: 40,
                  compareIds: current.appliedCriteriaKey === selectionKey ? current.compareIds : [],
                  compareCandidateId: null,
                  candidateQuery: current.appliedCriteriaKey === selectionKey ? current.candidateQuery : '',
                  candidateFeedTypes: selectionState.candidateFeedTypes,
                  candidateRecipeFamilies: selectionState.candidateRecipeFamilies,
                  candidateSource: selectionState.candidateSource,
                  candidateEnergy: journey.purpose?.focus === 'energy' ? current.appliedCriteriaKey === selectionKey && current.candidateEnergy === 'lower' ? 'lower' : 'all' : current.appliedCriteriaKey === selectionKey ? current.candidateEnergy : 'off',
                  appliedCriteriaKey: selectionKey,
                  compareOpen: false,
                  compareTab: 'overview',
                  detailProductId: null,
                  detailTab: 'overview',
                  step: 'results',
                }), 'push', 'step')
  }

  function renderResults() {
    if (!currentProduct) return null
    const retainedCount = journey.retained.filter(row => row.active).length
    const deferred = journey.outcome?.kind === 'undecided' && journey.outcome.context.selectionKey === journeySelectionKey()
      && sameDecisionPurpose(journey.outcome.context.purpose, journey.purpose)
    const reviewShortcut = retainedCount || journey.confirmedSwitch
      ? <JourneyRecordsShortcut count={retainedCount} hasSwitch={Boolean(journey.confirmedSwitch)} />
      : <button
          className="journey-inline-action journey-defer-action"
          type="button"
          aria-pressed={deferred}
          onClick={() => setJourneyOutcome('undecided')}
        >아직 못 고름{deferred ? <span aria-hidden="true"> ✓</span> : null}</button>

    if (compareOpen && compareItems.length > 0) {
      return (
        <CompareRoute
          requestedCandidateId={compareCandidateId ?? selectedCandidateId}
          onCandidateChange={(productId) => { if (productId !== compareCandidateId) setSessionField('compareCandidateId', productId) }}
          detailContext={renderCandidateContext}
          reviewActions={ingredientResultsPending ? undefined : renderRetainAction}
          reviewSummary={renderJourneyRecords()}
          reviewShortcut={reviewShortcut}
          onDisplayedCandidates={(ids) => ids.forEach((id) => recordSwitchConsideration(id, 'compare_view', ids))}
          items={compareItems}
          ingredientConditionsPending={ingredientResultsPending}
          ingredientAvoidTerms={ingredientAvoidTerms}
          ingredientLoad={ingredientLoad}
          criteriaLabels={journeyContext()?.labels ?? []}
          decisionPurpose={journey.purpose}
          sourceViewLabel={sourceViewLabel}
          currentProduct={currentProduct}
          currentVariantId={currentVariantId}
          currentVariantText={currentVariantText}
          initialTab={compareTab}
          onTabChange={changeSwitchCompareTab}
          detailProductId={detailProductId}
          detailTab={detailTab}
          onDetailOpen={(productId, _pair, tab) => openSwitchDetail(productId, tab)}
          onDetailClose={closeSwitchDetail}
          onDetailTabChange={changeSwitchDetailTab}
          switchDetailNavigation={{ onHome, onModeChange, onRestart: restartTask }}
          onClose={closeSwitchCompare}
          onRemove={removeSwitchCompare}
        />
      )
    }

    const hasChosenCandidateCriteria = criteriaLabels(change).length > 0 || criteriaLabels(keep).length > 0 || changeBrand || keepBrand || ingredientAvoidTerms.length > 0
    const changeLabels = criteriaLabels(change)
    if (includeAllLifeStages && change.lifeStage === 'adult') changeLabels.push('전연령 표기도 함께 보기')
    if (changeBrand) changeLabels.unshift('다른 브랜드')
    const avoidLabels = ingredientAvoidTerms.map(ingredientLabel)
    const resultPurpose = avoidLabels.length && journey.purpose?.focus === 'ingredients'
      ? { ...journey.purpose, focus: null }
      : journey.purpose
    if (noChangeIntent && changeLabels.length === 0) changeLabels.push('특별히 바꿀 점 없음')
    const keepLabels = criteriaLabels(keep)
    if (includeAllLifeStages && keep.lifeStage === 'adult') keepLabels.push('전연령 표기도 함께 보기')
    if (keepBrand) keepLabels.unshift(`브랜드 · ${currentProduct.brand}`)
    const candidateCountText = candidateSearchActive
      ? visibleCandidates.length < searchedCandidates.length
        ? `${searchedCandidates.length}개 중 ${visibleCandidates.length}개 표시`
        : `검색 결과 ${searchedCandidates.length}개`
      : visibleCandidates.length < searchedCandidates.length
        ? `${searchedCandidates.length}개 중 ${visibleCandidates.length}개 표시`
        : `${searchedCandidates.length}개의 제품`
    const basketHasExcluded = basketEntries.some(({ eligible }) => !eligible)
    const sharedKeep = candidates[0]?.keepMatches.filter((label) => candidates.every((item) => item.keepMatches.includes(label))) ?? []
    const sharedChange = candidates[0]?.changeMatches.filter((label) => candidates.every((item) => item.changeMatches.includes(label))) ?? []
    const unresolvedCandidates = visibleCandidates.filter((item) => {
      if (item.ingredientInsufficient.length > 0) return true
      const source = listReasons.byProduct.get(item.product.product_id)
      return hasUnspecifiedAvoidanceIngredient(item.product, ingredientAvoidTerms, source)
    })
    const unresolvedCandidateIds = new Set(unresolvedCandidates.map(item => item.product.product_id))
    const reviewedCandidates = visibleCandidates.filter(item => !unresolvedCandidateIds.has(item.product.product_id))
    const browseUnknownCount = candidateBrowseActive ? searchedCandidates.filter((item) => Boolean(candidateBrowseUnknowns(item.product)?.length)).length : 0
    const conditionUnknownCandidates = visibleCandidates.filter(item => item.unknowns.length > 0 || item.ingredientInsufficient.length > 0)
    const conditionConfirmedCandidates = visibleCandidates.filter(item => item.unknowns.length === 0 && item.ingredientInsufficient.length === 0)
    const conditionUnknownCount = searchedCandidates.filter(item => item.unknowns.length > 0 || item.ingredientInsufficient.length > 0).length
    const candidateSummaryText = lowerEnergyActive ? candidateCountText : hasChosenCandidateCriteria && !ingredientAvoidTerms.length && !candidateBrowseActive
      ? `표기 확인 ${searchedCandidates.length - conditionUnknownCount}개 · 조건 미확인 ${conditionUnknownCount}개`
      : candidateBrowseActive ? `선택한 표기 확인 ${searchedCandidates.length - browseUnknownCount}개${browseUnknownCount ? ` · 표기 미확인 ${browseUnknownCount}개` : ''}` : candidateCountText
    const browseUnknownCandidates = candidateBrowseActive ? visibleCandidates.filter((item) => Boolean(candidateBrowseUnknowns(item.product)?.length)) : []
    const browseConfirmedCandidates = visibleCandidates.filter((item) => !candidateBrowseUnknowns(item.product)?.length)
    function clearCandidateBrowse(focusSearch = false) {
      if (focusSearch) candidateSearchInputRef.current?.focus()
      updateSession((current) => ({ ...current, candidateFeedTypes: [], candidateRecipeFamilies: [], visibleCandidateCount: 40 }))
    }
    const changeCandidateBrowse = (field: 'candidateFeedTypes' | 'candidateRecipeFamilies', value: string) => {
      updateSession((current) => ({ ...current, [field]: toggleValue(current[field], value), visibleCandidateCount: 40 }))
    }
    const browseLabels = [...candidateFeedTypes, ...candidateRecipeFamilies.map(value => optionLabel(value, RECIPE_FAMILY_LABELS))]
    const showIngredientSummary = purposeFocus === 'disclosure' && !ingredientAvoidTerms.length
    const renderCandidateRow = (evaluation: SwitchEvaluation) => {
      const product = evaluation.product
      const explanation = showIngredientSummary ? undefined : explanationFor(product)
      const sourceSummary = showIngredientSummary && listReasons.isLoaded(product.product_id) ? candidateIngredientSummary(listReasons.byProduct.get(product.product_id), product.product_id) : ''
      const isCompared = compareIds.includes(product.product_id)
      const unresolved = unresolvedCandidateIds.has(product.product_id)
      const rowEvaluation = { ...evaluation, keepMatches: evaluation.keepMatches.filter((label) => !sharedKeep.includes(label)), changeMatches: evaluation.changeMatches.filter((label) => !sharedChange.includes(label)) }
      const hasIngredientSummary = showIngredientSummary && Boolean(sourceSummary || evaluation.unknowns.length)
      const explanationId = explanation || hasIngredientSummary ? `candidate-explanation-${product.product_id}` : undefined
      const compareDisabled = compareIds.length >= 5 && !isCompared
      return (
        <div className={isCompared ? 'switch-candidate-item is-compared' : 'switch-candidate-item'} key={product.product_id}>
          <button
            className={selectedCandidateId === product.product_id ? 'switch-candidate-row is-selected' : 'switch-candidate-row'}
            ref={(node) => {
              if (node) candidateButtonRefs.current.set(product.product_id, node)
              else candidateButtonRefs.current.delete(product.product_id)
            }}
            type="button"
            data-product-id={product.product_id}
            aria-label={`${product.brand} ${product.canonical_name} ${unresolved ? '원료 확인' : '빠른 보기'}`}
            aria-describedby={[ingredientAvoidTerms.length ? unresolved ? 'switch-unresolved-note' : 'switch-reviewed-note' : '', explanationId].filter(Boolean).join(' ') || undefined}
            onClick={() => openCandidate(product.product_id)}
          >
            <ProductImage className="switch-candidate-image" product={product} />
            <span className="switch-candidate-identity">
              <span>{product.brand}</span><strong>{product.canonical_name}</strong>
              <small>{product.feed_type ?? '형태 미확인'} · {product.life_stage ? optionLabel(product.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'} · {representativePackageLabel(product)}</small>
              {listReasonsEnabled && !sourceFocusAllowed && listReasons.isLoaded(product.product_id) ? <IngredientListReason row={listReasons.byProduct.get(product.product_id)} /> : null}
              {candidateEnergyOpen && purposeFocus !== 'energy' && energy.status === 'loaded' ? <CandidateEnergy current={currentProduct} candidate={product} baseline={currentEnergy} row={energy.byProduct.get(product.product_id)} packages={energyPackages.packages} packageStatus={energyPackages.status} /> : null}
            </span>
            {hasIngredientSummary ? <span id={explanationId} className="candidate-explanation is-card-summary">
              {sourceSummary ? <strong>{sourceSummary}</strong> : null}
              {evaluation.unknowns.length ? <span>표기 미확인 · {evaluation.unknowns.map(candidateRelationLabel).join(' · ')}</span> : null}
            </span> : null}
            {explanation ? <CandidateExplanationView value={explanation} compact id={explanationId} /> : null}
            {!showIngredientSummary && !explanation ? <RelationBlock evaluation={rowEvaluation} ingredientTerms={ingredientAvoidTerms} source={listReasons.byProduct.get(product.product_id)} /> : null}
            <span className="switch-candidate-open">{unresolved ? '원료 확인 →' : '빠른 보기 →'}</span>
          </button>
          <button
            className={isCompared ? 'switch-candidate-compare is-added' : 'switch-candidate-compare'}
            type="button"
            data-switch-compare-product-id={product.product_id}
            aria-pressed={isCompared}
            aria-label={`${product.canonical_name} ${isCompared ? '비교에서 제거' : '비교에 추가'}`}
            disabled={compareDisabled}
            onClick={() => toggleCompare(product.product_id)}
          >
            <span>{isCompared ? '비교에서' : '비교에'}</span><strong>{isCompared ? '제거' : compareDisabled ? '5/5' : '추가'}</strong>
          </button>
        </div>
      )
    }


    return (
      <main className={`switch-results-stage switch-results-language switch-results-prototype${purposeFocus ? ' is-purpose-led' : ''}`}>
        <div className="switch-session-bar">
          <div className="switch-results-title"><h1 tabIndex={-1}>다음 사료 살펴보기</h1>{reviewShortcut}</div>
          <div className="switch-session-current">
            <span>지금 먹이는 사료</span>
            <div className="switch-session-current-product">
              <ProductImage className="switch-session-current-image" product={currentProduct} />
              <div><strong>{currentProduct.brand} · {currentProduct.canonical_name}</strong><small>{currentVariantText}</small></div>
            </div>
          </div>
          <DecisionPurposeSummary purpose={resultPurpose} compact />
          <details className="switch-prototype-criteria">
            <summary>찾는 조건 <span>{hasChosenCandidateCriteria
              ? <>
                {changeLabels.length ? <span className="switch-criteria-summary-line">바꿀 점 · {changeLabels.join(' · ')}</span> : null}
                {keepLabels.length ? <span className="switch-criteria-summary-line">유지할 점 · {keepLabels.join(' · ')}</span> : null}
                {avoidLabels.length ? <>
                  <span className="switch-criteria-summary-line">피하고 싶은 원료 · {avoidLabels.join(' · ')}</span>
                  <small className="switch-criteria-avoidance-note">포함이 확인된 제품은 제외했어요.</small>
                </> : null}
              </>
              : criteriaUndecided ? '후보를 보며 정하기' : '다른 사료 둘러보기'}</span></summary>
          {changeLabels.length || !avoidLabels.length ? <div><span>바꿀 점</span><strong>{changeLabels.join(' · ') || (criteriaUndecided ? '아직 정하지 않음' : '없음')}</strong></div> : null}
          <div><span>유지할 점</span><strong>{keepLabels.join(' · ') || '따로 고르지 않음'}</strong></div>
          </details>
          {!purposeFocus ? <button type="button" onClick={() => setMemoOpen(true)}>내 메모</button> : null}
          <button type="button" onClick={() => { requestExplicitScroll('change'); updateSession((current) => ({ ...current, compareOpen: false, detailProductId: null, detailTab: 'overview', step: 'change' }), 'push', 'step') }}>조건 수정</button>
        </div>

        {!currentRecipeFamilies.length && (change.recipeFamilies.length > 0 || candidateRecipeFamilies.length > 0) ? <p className="switch-option-empty" role="note">지금 사료의 레시피 정보가 없어, 다른 레시피인지 비교하기 어려워요.</p> : null}

        <section className={selectedCandidate ? 'switch-results-workspace is-inspecting' : 'switch-results-workspace'}>
          <div className="switch-candidate-pane">
            {ingredientLoad?.status === 'error' && !ingredientResultsPending ? <CatalogIngredientNotice load={ingredientLoad} /> : null}
            {canBrowseCandidates ? <details className="switch-focus-refine" open={!criteriaUndecided && (!purposeFocus || purposeFocus === 'other') || undefined}><summary>형태·레시피로 더 좁히기{browseLabels.length ? ` · ${browseLabels.join(', ')}` : ''}</summary><section className="switch-candidate-refinement" aria-label="후보 목록 좁히기">
              <fieldset><legend>사료 형태 {currentProduct.feed_type ? <small>지금은 {currentProduct.feed_type}</small> : null}</legend><ChoiceButtons options={FEED_TYPES} selected={candidateFeedTypes} onToggle={(value) => changeCandidateBrowse('candidateFeedTypes', value)} /></fieldset>
              <fieldset><legend>레시피 종류 {currentRecipeFamilies.length ? <small>지금은 {currentRecipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)).join(' · ')}</small> : null}</legend><ChoiceButtons options={RECIPE_FAMILIES} selected={candidateRecipeFamilies} onToggle={(value) => changeCandidateBrowse('candidateRecipeFamilies', value)} /></fieldset>
              <div className="switch-browse-footer"><details><summary>레시피 종류 안내</summary><p>생선 레시피라도 닭이 함께 들어갈 수 있습니다. 피하려는 원료는 ‘조건 수정’에서 골라주세요. 선택한 표기를 확인할 자료가 없는 제품도 아래에 따로 남겨둡니다.</p></details><button type="button" onClick={() => clearCandidateBrowse()}>좁히기 해제</button></div>
            </section></details> : null}
            {!purposeFocus || purposeFocus === 'energy' || purposeFocus === 'other' || candidateEnergyOpen ? <section className={criteriaUndecided && !candidateEnergyOpen ? 'switch-energy-refinement is-collapsed' : 'switch-energy-refinement'} aria-label="현재 사료와 열량 비교">
              {!candidateEnergyOpen ? <button ref={candidateEnergyOpenRef} className="secondary-action" type="button" onClick={event => toggleCandidateEnergy(event, true)}>후보 열량 살펴보기</button> : <>
                <div className="switch-energy-heading"><h2 ref={candidateEnergyHeadingRef} tabIndex={-1}>현재 사료와 표기 열량 비교</h2><button type="button" onClick={event => toggleCandidateEnergy(event, false)}>열량 보기 닫기</button></div>
                {energy.status === 'idle' || energy.status === 'loading' ? <p role="status">열량을 불러오는 중입니다. 후보 조건은 유지됩니다.</p> : null}
                {energy.status === 'error' ? <div role="alert"><p>열량을 불러오지 못했습니다. 열량으로 목록을 좁히지 않았습니다.</p><button type="button" onClick={event => retryCandidateEnergy(event, energy.retry)}>열량 다시 불러오기</button></div> : null}
                {energy.status === 'loaded' ? <>
                  <p className="switch-energy-baseline">현재 사료 표기값 · <strong>{usableEnergy(currentEnergy) == null ? '비교 가능한 열량 미확인' : energyText(usableEnergy(currentEnergy)!)}</strong></p>
                  <EnergyEvidence row={currentEnergy} packages={energyPackages.packages} packageStatus={energyPackages.status} currentVariantId={currentVariantId} />
                  <label className="switch-energy-lower"><input type="checkbox" checked={candidateEnergy === 'lower'} disabled={!canCompareEnergy} onChange={event => setLowerEnergyFilter(event.target.checked)} />같은 형태에서 현재 표기값보다 낮은 후보 보기</label>
                  <p>{canCompareEnergy ? '열량·사료 형태가 미확인인 제품도 남습니다. 낮은 열량이 더 적합하다는 뜻은 아닙니다.' : '현재 사료의 열량이나 형태를 확인하지 못해 열량으로 목록을 좁히지 않았습니다.'}</p>
                  {lowerEnergyActive ? <p role="status">낮은 표기값 확인 {searchedCandidates.filter(item => switchEnergyDifference(currentProduct, item.product, currentEnergy, energy.byProduct.get(item.product.product_id)) != null).length}개 · 열량 비교 미확인 {searchedCandidates.filter(item => switchEnergyDifference(currentProduct, item.product, currentEnergy, energy.byProduct.get(item.product.product_id)) == null).length}개</p> : null}
                  {energyPackages.status === 'error' ? <button type="button" onClick={event => retryCandidateEnergy(event, energyPackages.retry)}>열량 확인 포장 용량 다시 불러오기</button> : null}
                </> : null}
              </>}
            </section> : null}
            {sourceFocusAllowed ? <IngredientSourceFilterPanel value={sourceReviewRequested ? candidateSource : 'off'} total={browsedCandidates.length} counts={sourceCounts} status={sourceRequestEnabled ? listReasons.status : 'loading'} displayed={searchedCandidates.length} onChange={changeSourceFilter} onRetry={listReasons.retry} /> : null}
            <div className="switch-candidate-heading">
              <div><strong ref={candidateListHeadingRef} role="heading" aria-level={2} tabIndex={-1}>후보 제품</strong><span className="switch-browse-count" role="status">{candidateWithoutPackage ? null : candidateSummaryText}</span></div>
              <div className="switch-candidate-search">
                <input
                  ref={candidateSearchInputRef}
                  type="text"
                  role="searchbox"
                  enterKeyHint="search"
                  aria-label="후보 제품 검색"
                  placeholder="브랜드 또는 제품명"
                  value={candidateSearch}
                  onChange={(event) => {
                    setCandidateSearch(event.target.value)
                    setVisibleCandidateCount(40)
                  }}
                />
                {candidateSearch ? <button type="button" onClick={clearCandidateSearch}>검색 지우기</button> : null}
              </div>
            </div>
            {includeAllLifeStages ? <p className="switch-option-empty" role="note">성묘 표기와 전연령 표기를 함께 살펴봅니다. 전연령을 성묘 전용으로 바꾸어 표시하지 않습니다.</p> : null}
            <div className="switch-candidate-list" ref={candidateListRef}>
              {sourceFocusAllowed && currentSource.status === 'error' ? <div className="ingredient-reason-status" role="alert"><span>현재 사료의 원료표를 불러오지 못해 표기 차이는 미확인입니다.</span><button type="button" onClick={event => retryInlineCandidateEvidence(event, currentSource.retry)}>현재 사료 원료표 다시 불러오기</button></div> : null}
              {listReasonsEnabled && !sourceReviewRequested ? <IngredientReasonStatus status={listReasons.status} onRetry={event => retryInlineCandidateEvidence(event, listReasons.retry)} /> : null}
              {sourceReady && unfilteredCandidates.length > 0 && searchedCandidates.length === 0 ? <div className="switch-state-message">
                <strong>{candidateSearchActive ? '검색 결과 중 선택한 원료표 기준에 해당하는 후보가 없습니다.' : '현재 범위에서 선택한 원료표 기준에 해당하는 후보가 없습니다.'}</strong>
                <span>{candidateSearchActive ? '검색어와 다른 조건은 그대로 두고, 원료표 기준만 모두 보기로 바꿀 수 있습니다.' : '다른 조건은 그대로 두고, 원료표 기준만 모두 보기로 바꿀 수 있습니다.'}</span>
                <button type="button" onClick={() => { changeSourceFilter('all'); candidateSearchInputRef.current?.focus() }}>원료표 기준 모두 보기</button>
              </div> : null}
              {lowerEnergyActive && nameMatchedCandidates.length > 0 && unfilteredCandidates.length === 0 ? <div className="switch-state-message"><strong>이 범위에서 낮은 표기 열량의 후보를 찾지 못했습니다.</strong><span>검색어와 다른 조건은 그대로 두고 열량 좁히기만 해제할 수 있습니다.</span><button type="button" onClick={() => { setLowerEnergyFilter(false); candidateSearchInputRef.current?.focus() }}>열량 좁히기만 해제</button></div> : null}
              {candidates.length === 0 ? <div className="switch-state-message"><strong>조건에 맞는 후보가 없습니다.</strong><span>바꿀 점이나 유지할 점을 수정해 보세요.</span><button className="state-retry" type="button" onClick={() => { requestExplicitScroll('change'); updateSession((current) => ({ ...current, compareOpen: false, detailProductId: null, detailTab: 'overview', step: 'change' }), 'push', 'step') }}>조건 수정</button></div> : null}
              {candidateWithoutPackage ? <PackageSearchRecovery status={packageStatus}
                onRetry={onRetryPackages ? () => { candidateSearchInputRef.current?.focus(); onRetryPackages() } : undefined}
                onNameOnly={() => { setCandidateSearch(candidateWithoutPackage); setVisibleCandidateCount(40); candidateSearchInputRef.current?.focus() }} /> : null}
              {candidates.length > 0 && candidateSearchActive && !candidateWithoutPackage && nameMatchedCandidates.length === 0 ? <div className="switch-state-message"><strong>{candidateBrowseActive ? '좁힌 범위에서 이름 검색 결과가 없습니다.' : '이름 검색 결과가 없습니다.'}</strong><span>{candidateBrowseActive ? '검색어를 유지하고 형태·레시피 좁히기만 해제할 수 있습니다.' : '검색어를 바꾸거나 지워 보세요.'}</span>{candidateBrowseActive ? <button type="button" onClick={() => clearCandidateBrowse(true)}>형태·레시피 좁히기만 해제</button> : null}</div> : null}
              {candidates.length > 0 && !candidateSearchActive && candidateBrowseActive && nameMatchedCandidates.length === 0 ? <div className="switch-state-message"><strong>선택한 표기의 후보가 없습니다.</strong><span>형태·레시피 좁히기만 해제하고 다른 조건은 유지할 수 있습니다.</span><button type="button" onClick={() => clearCandidateBrowse(true)}>형태·레시피 좁히기만 해제</button></div> : null}
              {ingredientAvoidTerms.length ? <>
                {reviewedCandidates.length ? <section className="switch-candidate-group is-reviewed" aria-labelledby="switch-reviewed-heading">
                  <div className="switch-candidate-group-heading"><h2 id="switch-reviewed-heading">확인한 자료에 선택 원료 표기 없음</h2><p id="switch-reviewed-note">이 표기만으로는 선택한 원료가 들어 있는지 알기 어려워요.</p></div>
                  {reviewedCandidates.map(renderCandidateRow)}
                </section> : null}
                {unresolvedCandidates.length ? <section className="switch-candidate-group is-unresolved" aria-labelledby="switch-unresolved-heading">
                  <div className="switch-candidate-group-heading"><h2 id="switch-unresolved-heading">포함 여부를 판단하기 어려운 후보</h2><p id="switch-unresolved-note">포함 여부를 더 살펴볼 수 있게 후보에 남겨뒀어요.</p></div>
                  {unresolvedCandidates.map(renderCandidateRow)}
                </section> : null}
              </> : hasChosenCandidateCriteria && !candidateBrowseActive ? <>
                {conditionConfirmedCandidates.length ? <section className="switch-candidate-group" aria-label="선택한 표기를 확인한 후보"><div className="switch-candidate-group-heading"><h2>{lowerEnergyActive ? '바꿀 점·유지할 점의 표기를 확인한 후보' : '선택한 표기를 확인한 후보'}</h2></div>{conditionConfirmedCandidates.map(renderCandidateRow)}</section> : null}
                {conditionUnknownCandidates.length ? <section className="switch-candidate-group is-unresolved" aria-label="선택한 조건을 확인하지 못한 후보"><div className="switch-candidate-group-heading"><h2>{lowerEnergyActive ? '바꿀 점·유지할 점을 확인하지 못한 후보' : '선택한 조건을 확인하지 못한 후보'}</h2><p>고른 조건의 표기나 근거를 확인하지 못했습니다. 제품의 원료·영양 정보 전체가 부족하다는 뜻은 아닙니다.</p></div>{conditionUnknownCandidates.map(renderCandidateRow)}</section> : null}
              </> : candidateBrowseActive ? <>
                {browseConfirmedCandidates.length ? <section className="switch-candidate-group" aria-label="선택한 표기를 확인한 후보">{browseConfirmedCandidates.map(renderCandidateRow)}</section> : null}
                {browseUnknownCandidates.length ? <section className="switch-candidate-group switch-browse-unknown" aria-label="선택한 표기를 아직 확인하지 못한 제품"><div className="switch-candidate-group-heading"><h2>선택한 표기를 아직 확인하지 못했어요</h2><p>형태나 레시피 종류를 확인할 자료가 부족해 남겨둔 제품입니다.</p></div>{browseUnknownCandidates.map(renderCandidateRow)}</section> : null}
              </> : visibleCandidates.map(renderCandidateRow)}
              {visibleCandidateCount < searchedCandidates.length ? (
                <button className="load-more" type="button" onClick={loadMoreCandidates}>
                  제품 더 보기 · {searchedCandidates.length - visibleCandidates.length}개 남음
                </button>
              ) : null}
            </div>
          </div>

          {selectedCandidate ? (
            <aside
              className="switch-candidate-inspector"
              aria-label={selectedCandidate.product.canonical_name}
              onKeyDown={event => {
                if (event.key === 'Escape' && !event.defaultPrevented) {
                  event.preventDefault()
                  closeCandidate(selectedCandidate.product.product_id)
                }
              }}
            >
              <div className="switch-preview-topline"><span>후보 제품</span><button ref={candidateCloseRef} type="button" onClick={() => closeCandidate(selectedCandidate.product.product_id)}>닫기 ×</button></div>
              <div className="switch-inspector-scroll">
                <section className="switch-inspector-identity">
                  <ProductImage className="switch-inspector-image" product={selectedCandidate.product} />
                  <div><span>{selectedCandidate.product.brand}</span><h1>{selectedCandidate.product.canonical_name}</h1><p>{selectedCandidate.product.feed_type ?? '형태 미확인'} · {selectedCandidate.product.life_stage ? optionLabel(selectedCandidate.product.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'}</p></div>
                </section>

                {purposeFocus ? <section className="switch-inspector-section"><h2>현재 사료와 연결해 보기</h2><CandidateExplanationView value={explanationFor(selectedCandidate.product)!} /></section> : null}
                {candidateEnergyOpen && purposeFocus !== 'energy' && energy.status === 'loaded' ? <section className="switch-inspector-section"><h2>현재 사료와 표기 열량 비교</h2><p className="switch-energy-baseline">현재 사료 표기값 · <strong>{usableEnergy(currentEnergy) == null ? '비교 가능한 열량 미확인' : energyText(usableEnergy(currentEnergy)!)}</strong></p><EnergyEvidence row={currentEnergy} packages={energyPackages.packages} packageStatus={energyPackages.status} currentVariantId={currentVariantId} /><CandidateEnergy current={currentProduct} candidate={selectedCandidate.product} baseline={currentEnergy} row={energy.byProduct.get(selectedCandidate.product.product_id)} packages={energyPackages.packages} packageStatus={energyPackages.status} /></section> : null}

                {canBrowseCandidates ? <section className="switch-exploratory-actions" aria-label="현재 사료와 비교할 정보 선택">
                  <p>지금 사료와 무엇을 비교해 볼까요?</p>
                  <div className="quick-view-actions switch-inspector-actions">
                    <button className="switch-compare-action" type="button" disabled={compareIds.length >= 5 && !compareIds.includes(selectedCandidate.product.product_id)} onClick={() => compareCandidateFacts(selectedCandidate.product.product_id)}>열량·영양 비교 →</button>
                    <button className="switch-compare-action" type="button" disabled={compareIds.length >= 5 && !compareIds.includes(selectedCandidate.product.product_id)} onClick={() => compareCandidateFacts(selectedCandidate.product.product_id, 'ingredients')}>원재료 비교 →</button>
                  </div>
                  <button ref={candidateDetailActionRef} className="journey-inline-action" type="button" onClick={() => openSwitchDetail(selectedCandidate.product.product_id)}>제품 상세 보기 →</button>
                  {noChangeIntent ? <button className="journey-inline-action" type="button" aria-pressed={compareIds.includes(selectedCandidate.product.product_id)} disabled={compareIds.length >= 5 && !compareIds.includes(selectedCandidate.product.product_id)} onClick={() => toggleCompare(selectedCandidate.product.product_id)}>{compareIds.includes(selectedCandidate.product.product_id) ? '비교에서 제거' : '비교에 추가'}</button> : null}
                  <details><summary>가격이나 잘 먹는지가 고민이라면</summary><p>가격과 실제 먹는 반응은 현재 자료로 비교할 수 없습니다. 여기서는 원재료와 표시된 영양 정보의 차이를 살펴볼 수 있습니다.</p></details>
                </section> : <div className="quick-view-actions switch-inspector-actions">
                  <button className="switch-compare-action switch-current-nutrition-action" type="button" disabled={compareIds.length >= 5 && !compareIds.includes(selectedCandidate.product.product_id)} onClick={() => compareCandidateFacts(selectedCandidate.product.product_id, previewCompareTab)}>{previewCompareTab === 'ingredients' ? '현재 사료와 원재료 비교 →' : '현재 사료와 영양 비교 →'}</button>
                  <button
                    className={compareIds.includes(selectedCandidate.product.product_id) ? 'switch-compare-action is-added' : 'switch-compare-action'}
                    aria-pressed={compareIds.includes(selectedCandidate.product.product_id)}
                    type="button"
                    disabled={compareIds.length >= 5 && !compareIds.includes(selectedCandidate.product.product_id)}
                    onClick={() => toggleCompare(selectedCandidate.product.product_id)}
                  >
                    {compareIds.includes(selectedCandidate.product.product_id)
                      ? '비교에서 제거'
                      : compareIds.length >= 5
                        ? '비교는 최대 5개까지 가능합니다'
                        : `비교에 추가 · ${compareIds.length}/5`}
                  </button>
                  <button
                    ref={candidateDetailActionRef}
                    className="switch-compare-action"
                    type="button"
                    onClick={() => {
                      openSwitchDetail(selectedCandidate.product.product_id, selectedCandidate.ingredientInsufficient.length ? 'ingredients' : 'overview')
                    }}
                  >
                    {selectedCandidate.ingredientInsufficient.length ? '원재료부터 확인 →' : '상세 보기 →'}
                  </button>
                </div>}

                {compareIds.length >= 5 && !compareIds.includes(selectedCandidate.product.product_id) ? <p className="switch-option-empty">비교에 담은 후보를 먼저 정리해 주세요. <button className="journey-inline-action" aria-controls="switch-compare-selection" type="button" onClick={() => {
                  const selection = compareSelectionRef.current
                  if (!selection) return
                  selection.open = true
                  selection.querySelector<HTMLButtonElement>('.switch-basket-remove')?.focus()
                }}>비교 목록 정리</button></p> : null}

                {!purposeFocus && hasChosenCandidateCriteria ? <section className="switch-inspector-section switch-inspector-decision">
                  <h2>선택한 조건과 비교</h2>
                  <div className="switch-inspector-baseline"><span>비교 기준</span><strong>{currentProduct.brand} · {currentProduct.canonical_name}</strong><small>{currentVariantText}</small></div>
                  <dl>
                    {selectedCandidate.keepMatches.length ? <div><dt>유지할 점</dt><dd>{selectedCandidate.keepMatches.map(candidateRelationLabel).join(' · ')}</dd></div> : null}
                    {selectedCandidate.changeMatches.length ? <div><dt>바꿀 점</dt><dd>{selectedCandidate.changeMatches.map(candidateRelationLabel).join(' · ')}</dd></div> : null}
                    {selectedCandidate.unknowns.length ? <div><dt>미확인</dt><dd>{selectedCandidate.unknowns.map(candidateRelationLabel).join(' · ')}</dd></div> : null}
                  </dl>
                </section> : null}

                {ingredientAvoidTerms.length > 0 ? (
                  <section className="switch-inspector-section switch-ingredient-inspector">
                    <h2>피하고 싶은 원료</h2>
                    <dl>{ingredientAvoidTerms.map(term => {
                      const wording = ingredientAvoidanceWording(selectedCandidate.product, term, listReasons.byProduct.get(selectedCandidate.product.product_id))
                      return <div key={term}><dt>{ingredientLabel(term)} 포함 여부</dt><dd>{wording.summary}{wording.detail ? ` · ${wording.detail}` : ''}</dd></div>
                    })}</dl>
                  </section>
                ) : null}

                <section className="switch-inspector-section">
                  <h2>제품 정보 요약</h2>
                  <dl>
                    <div><dt>판매 규격</dt><dd>{representativePackageLabel(selectedCandidate.product)}</dd></div>
                    {selectedCandidate.product.official_targets.length ? <div><dt>대상 표기</dt><dd>{compactList(selectedCandidate.product.official_targets, TARGET_LABELS)}</dd></div> : null}
                    {selectedCandidate.product.features.length ? <div><dt>제품 특징</dt><dd>{compactList(selectedCandidate.product.features, FEATURE_LABELS)}</dd></div> : null}
                    {selectedCandidate.product.recipe_details.length ? <div><dt>레시피 표기</dt><dd>{compactList(selectedCandidate.product.recipe_details, RECIPE_DETAIL_LABELS)}</dd></div> : selectedCandidate.product.recipe_families.length ? <div><dt>레시피 표기</dt><dd>{compactList(selectedCandidate.product.recipe_families, RECIPE_FAMILY_LABELS)}</dd></div> : null}
                    {selectedCandidate.product.has_ingredient_details ? <div><dt>원료 구성</dt><dd><IngredientComposition productId={selectedCandidate.product.product_id} product={selectedCandidate.product} avoidLabels={ingredientAvoidTerms.map(ingredientLabel)} /></dd></div> : null}
                    <div><dt>제조국</dt><dd>{countryListLabel(selectedCandidate.product.manufacturing_country_codes)}{selectedCandidate.product.manufacturing_has_variant_scope && selectedCandidate.product.manufacturing_country_codes.length ? <>
                      {' · 포장별 자료 포함'}<button className="secondary-action" type="button" onClick={() => openSwitchDetail(selectedCandidate.product.product_id, 'context')}>제조 자료 범위 보기</button>
                    </> : null}</dd></div>
                  </dl>
                </section>
              </div>
            </aside>
          ) : null}
        </section>
        {renderJourneyRecords()}

        {compareIds.length > 0 ? (
          <div className="switch-compare-dock" role="region" aria-label="비교할 후보">
            <strong role="status" aria-live="polite" aria-atomic="true">담은 후보 {compareIds.length}/5</strong>
            <div className="switch-compare-dock-list">
              <details id="switch-compare-selection" ref={compareSelectionRef} className="switch-compare-selection" onKeyDown={(event) => {
                if (event.key !== 'Escape' || !event.currentTarget.open) return
                event.preventDefault()
                event.currentTarget.open = false
                event.currentTarget.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
              }}>
                <summary><span>{basketEntries[0]?.name}{basketEntries.length > 1 ? ` 외 ${basketEntries.length - 1}개` : ''}{basketHasExcluded ? ` · 비교 가능 ${compareItems.length}개` : ''}</span><small><span className="switch-selection-expand">전체 보기 ⌃</span><span className="switch-selection-collapse">접기 ⌄</span></small></summary>
                <div className="switch-compare-selection-panel">
                  <p>현재 사료 · {currentProduct.brand} · {currentProduct.canonical_name} · {currentVariantText}</p>
                  <ol>{basketEntries.map(({ id, name, eligible }) => <li key={id}>
                    {name}{!eligible ? ' · 현재 조건에서 제외' : null}
                    <button type="button" className="switch-basket-remove" aria-label={`${name} 비교 목록에서 제거`} onClick={(event) => {
                      if (compareIds.length > 1) event.currentTarget.closest('details')?.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
                      else candidateSearchInputRef.current?.focus({ preventScroll: true })
                      removeSwitchCompare(id)
                    }}>제거</button>
                  </li>)}</ol>
                </div>
              </details>
            </div>
            <button ref={compareDockButtonRef} type="button" disabled={!compareItems.length} onClick={() => openSwitchCompare()}>{compareItems.length ? '현재 사료와 비교 →' : '비교할 후보 없음'}</button>
          </div>
        ) : null}
      </main>
    )
  }

  // A slow ingredient read must not block unrelated swap criteria.
  if (!loading && !error && currentProduct && step === 'results' && !detailProductId && ingredientResultsPending && !(compareOpen && compareItems.length)) {
    return <div className="research-shell switch-workflow-shell">{renderNavigation()}<main className="switch-find-stage"><CatalogIngredientNotice load={ingredientLoad} />
      <p>선택한 원료 정보를 확인하기 전에는 새 후보를 표시하지 않습니다.</p>
      {compareItems.length ? <button ref={compareDockButtonRef} type="button" className="primary-action" onClick={() => openSwitchCompare('nutrition')}>담아둔 후보 영양 비교하기</button> : null}
      <button type="button" className="secondary-action" onClick={() => {
        requestExplicitScroll('change')
        updateSession((current) => ({ ...current, compareOpen: false, detailProductId: null, detailTab: 'overview', step: 'change' }), 'push', 'step')
      }}>조건 수정</button>
    </main></div>
  }

  if (detailProduct && !compareOpen) {
    const isCandidate = detailProduct.product_id !== currentProduct?.product_id
    const compared = compareIds.includes(detailProduct.product_id)
    const canToggleComparison = isCandidate && (compared || ingredientResultsPending || candidates.some(({ product }) => product.product_id === detailProduct.product_id))
    return <ProductDetailRoute product={detailProduct} focusBackOnOpen={detailProductId === selectedCandidateId} switchNavigation={{ onHome, onModeChange, onRestart: restartTask }} compared={compared} compareFull={compareIds.length >= 5} onToggleCompare={canToggleComparison ? () => toggleCompare(detailProduct.product_id) : undefined} selectionContext={(selectTab) => <>{renderVariantRestoreStatus(true)}{renderCandidateContext(detailProduct, selectTab)}</>} reviewActions={isCandidate ? renderRetainAction(detailProduct) : undefined} reviewSummary={renderJourneyRecords()} onClose={closeSwitchDetail} initialTab={detailTab} onTabChange={changeSwitchDetailTab} />
  }

  if (currentProductId && !currentProduct) {
    return (
      <div className="research-shell switch-workflow-shell">
        {renderNavigation()}
        <main className="switch-find-stage">
          {error ? (
            <div className="switch-state-message is-error" role="alert"><span>{error}</span><button className="state-retry" type="button" onClick={retryCurrentCatalog}>다시 시도</button></div>
          ) : <div className="switch-state-message">{loading ? '저장된 SWITCH 작업을 불러오는 중입니다.' : '저장된 현재 사료를 확인할 수 없어 다시 선택해야 합니다.'}</div>}
          {error && hasJourneyWork(journey) ? <JourneyRecoveryCopy records={journey} /> : null}
        </main>
      </div>
    )
  }

  return (
    <div className={`research-shell switch-workflow-shell${compareDetailOpen ? ' is-detail-view' : ''}`}>
      {compareDetailOpen ? null : renderNavigation()}
      {renderJourneyOverlays()}
      {step === 'current' || step === 'sku' ? renderCurrentStage() : null}
      {step === 'change' || step === 'keep' ? renderChangeStep() : null}
      {step === 'results' ? renderResults() : null}
    </div>
  )
}
