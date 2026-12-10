import { RECIPE_DETAIL_LABELS, FEED_TYPE_LABELS, LIFE_STAGE_LABELS, TARGET_LABELS, FEATURE_LABELS, RECIPE_FAMILY_LABELS, optionLabel } from './catalog-criteria-labels'
import type { CatalogProduct } from './api'
import type { DecisionCriterion } from './analytics'
import type { SwitchSearchState as SearchState } from './search'

const INGREDIENT_LABELS: Record<string, string> = {
  ...RECIPE_DETAIL_LABELS,
  poultry: '가금류',
  fish: '생선',
}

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

export type SwitchEvaluation = {
  product: CatalogProduct
  keepMatches: string[]
  changeMatches: string[]
  unknowns: string[]
  ingredientReviewedNotFound: string[]
  ingredientInsufficient: string[]
}

export function ingredientLabel(value: string): string {
  return optionLabel(value, INGREDIENT_LABELS)
}

export function criteriaCount(criteria: SearchState): number {
  return Number(Boolean(criteria.feedType))
    + Number(Boolean(criteria.lifeStage))
    + criteria.officialTargets.length
    + criteria.features.length
    + criteria.recipeFamilies.length
    + Number(criteria.grainFree)
}

export function criteriaLabels(criteria: SearchState): string[] {
  const values: string[] = []
  if (criteria.feedType) values.push(optionLabel(criteria.feedType, FEED_TYPE_LABELS))
  if (criteria.lifeStage) values.push(optionLabel(criteria.lifeStage, LIFE_STAGE_LABELS))
  values.push(...criteria.officialTargets.map((value) => optionLabel(value, TARGET_LABELS)))
  values.push(...criteria.features.map((value) => optionLabel(value, FEATURE_LABELS)))
  values.push(...criteria.recipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)))
  if (criteria.grainFree) values.push('Grain-Free 표기')
  return values
}

export function additionalChangeLabels(criteria: SearchState, ingredientAvoidTerms: string[]): string[] {
  const values: string[] = []
  if (criteria.lifeStage) values.push(optionLabel(criteria.lifeStage, LIFE_STAGE_LABELS))
  values.push(...ingredientAvoidTerms.map((term) => `피함 · ${ingredientLabel(term)}`))
  values.push(...criteria.officialTargets.map((value) => optionLabel(value, TARGET_LABELS)))
  values.push(...criteria.features.map((value) => optionLabel(value, FEATURE_LABELS)))
  values.push(...criteria.recipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)))
  if (criteria.grainFree) values.push('Grain-Free 표기')
  return values
}

type SwitchCriteriaInput = {
  change: SearchState
  keep: SearchState
  changeBrand: boolean
  keepBrand: boolean
  ingredientAvoidTerms: string[]
  currentProduct: CatalogProduct
}

type SearchCriterion = Pick<SwitchCondition, 'value' | 'label' | 'hard'> & {
  kind: Exclude<ConditionKind, 'brand' | 'ingredientAvoid'>
  axis: DecisionCriterion['axis']
}

// Keep candidate matching and the recorded criteria snapshot in the same order.
function searchCriteria(criteria: SearchState): SearchCriterion[] {
  const rows: SearchCriterion[] = []
  if (criteria.feedType) {
    rows.push({
      kind: 'feedType', axis: 'feed_type', value: criteria.feedType, hard: true,
      label: `형태 · ${optionLabel(criteria.feedType, FEED_TYPE_LABELS)}`,
    })
  }
  if (criteria.lifeStage) {
    rows.push({
      kind: 'lifeStage', axis: 'life_stage', value: criteria.lifeStage, hard: true,
      label: `연령 · ${optionLabel(criteria.lifeStage, LIFE_STAGE_LABELS)}`,
    })
  }
  for (const value of criteria.officialTargets) {
    rows.push({ kind: 'officialTarget', axis: 'official_target', value, label: `공식 대상 · ${optionLabel(value, TARGET_LABELS)}`, hard: false })
  }
  for (const value of criteria.features) {
    rows.push({ kind: 'feature', axis: 'feature', value, label: `기능 · ${optionLabel(value, FEATURE_LABELS)}`, hard: false })
  }
  for (const value of criteria.recipeFamilies) {
    rows.push({ kind: 'recipeFamily', axis: 'recipe_family', value, label: `레시피 · ${optionLabel(value, RECIPE_FAMILY_LABELS)}`, hard: false })
  }
  if (criteria.grainFree) {
    rows.push({ kind: 'grainFree', axis: 'official_recipe_trait', value: 'grain_free', label: 'Grain-Free 표기', hard: false })
  }
  return rows
}

export function buildConditions({
  change,
  keep,
  changeBrand,
  keepBrand,
  ingredientAvoidTerms,
  currentProduct,
}: SwitchCriteriaInput): SwitchCondition[] {
  const conditions: SwitchCondition[] = []

  if (changeBrand) {
    conditions.push({ source: 'change', kind: 'brand', value: currentProduct.brand, label: '다른 브랜드', hard: true })
  }
  if (keepBrand) {
    conditions.push({ source: 'keep', kind: 'brand', value: currentProduct.brand, label: `브랜드 · ${currentProduct.brand}`, hard: true })
  }

  const pushSearch = (source: ConditionSource, criteria: SearchState) => {
    for (const { kind, value, label, hard } of searchCriteria(criteria)) {
      conditions.push({ source, kind, value, label, hard })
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

export function switchCriteriaSnapshot({
  change,
  keep,
  changeBrand,
  keepBrand,
  ingredientAvoidTerms,
  currentProduct,
}: SwitchCriteriaInput): DecisionCriterion[] {
  const criteria: DecisionCriterion[] = []
  const pushSearch = (
    values: SearchState,
    role: 'desired_change' | 'keep',
    source: 'user_selected' | 'current_baseline_derived',
  ) => {
    for (const { axis, value } of searchCriteria(values)) {
      criteria.push({ axis, value, role, source })
    }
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

export function evaluateSwitchCandidate(product: CatalogProduct, conditions: SwitchCondition[], includeAllLifeStages = false): SwitchEvaluation | null {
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
