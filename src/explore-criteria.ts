import type { DecisionCriterion } from './analytics'
import { FEED_TYPE_LABELS, LIFE_STAGE_LABELS, TARGET_LABELS, FEATURE_LABELS, RECIPE_FAMILY_LABELS, RECIPE_DETAIL_LABELS, optionLabel } from './catalog-criteria-labels'
import { energyBound, energyText } from './energy-refine'
import { INGREDIENT_AVOID_LABELS, type SearchState, type RefineState } from './search'

export function countAdditionalConditions(search: SearchState) {
  return search.officialTargets.length + search.features.length + search.recipeFamilies.length + Number(search.grainFree)
}

export function additionalConditionLabels(search: SearchState) {
  const values = [
    ...search.officialTargets.map((value) => optionLabel(value, TARGET_LABELS)),
    ...search.features.map((value) => optionLabel(value, FEATURE_LABELS)),
    ...search.recipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)),
  ]
  if (search.grainFree) values.push('Grain-Free 표기')
  return values
}

export function avoidanceCriteriaLabel(terms: SearchState['ingredientAvoidTerms']) {
  return terms?.length ? '피하고 싶은 원료 · ' + terms.map(term => optionLabel(term, INGREDIENT_AVOID_LABELS)).join(' · ') : null
}

export function comparisonCriteriaLabels(search: SearchState, refine: RefineState) {
  const values: string[] = []
  if (search.feedType.length) values.push(`사료 형태 · ${search.feedType.map(value => optionLabel(value, FEED_TYPE_LABELS)).join(' 또는 ')}`)
  if (search.lifeStage.length) values.push(`연령 · ${search.lifeStage.map(value => optionLabel(value, LIFE_STAGE_LABELS)).join(' 또는 ')}`)
  values.push(
    ...search.officialTargets.map((value) => `제품 표기 대상 · ${optionLabel(value, TARGET_LABELS)}`),
    ...search.features.map((value) => `제품 특징 · ${optionLabel(value, FEATURE_LABELS)}`),
    ...search.recipeFamilies.map((value) => `레시피 종류 · ${optionLabel(value, RECIPE_FAMILY_LABELS)}`),
  )
  const avoidanceLabel = avoidanceCriteriaLabel(search.ingredientAvoidTerms)
  if (avoidanceLabel) values.push(avoidanceLabel)
  if (search.grainFree) values.push('레시피 특성 · Grain-Free 표기')
  if (refine.brands?.length) values.push('브랜드 · ' + refine.brands.join(' 또는 '))
  if (energyBound(search, refine) != null) values.push('열량 · ' + energyText(refine.energyMax!) + ' 이하 · 미확인 포함')
  if (refine.recipeDetails.length) values.push(`주요 레시피 · ${refine.recipeDetails.map((value) => optionLabel(value, RECIPE_DETAIL_LABELS)).join(' 또는 ')}`)
  return values
}

export function exploreCriteriaSnapshot(search: SearchState, refine: RefineState): DecisionCriterion[] {
  const criteria: DecisionCriterion[] = []
  search.feedType.forEach(value => criteria.push({ axis: 'feed_type', value, role: 'hard_constraint', source: 'user_selected' }))
  search.lifeStage.forEach(value => criteria.push({ axis: 'life_stage', value, role: 'hard_constraint', source: 'user_selected' }))
  search.officialTargets.forEach((value) => criteria.push({ axis: 'official_target', value, role: 'desired', source: 'user_selected' }))
  search.features.forEach((value) => criteria.push({ axis: 'feature', value, role: 'desired', source: 'user_selected' }))
  search.recipeFamilies.forEach((value) => criteria.push({ axis: 'recipe_family', value, role: 'desired', source: 'user_selected' }))
  if (search.grainFree) criteria.push({ axis: 'official_recipe_trait', value: 'grain_free', role: 'desired', source: 'user_selected' })
  search.ingredientAvoidTerms?.forEach((value) => criteria.push({ axis: 'ingredient', value, role: 'ingredient_avoid', source: 'user_selected' }))
  refine.brands?.forEach((value) => criteria.push({ axis: 'brand', value, role: 'hard_constraint', source: 'user_selected' }))
  refine.recipeDetails.forEach((value) => criteria.push({ axis: 'recipe_detail', value, role: 'evidence_required', source: 'user_selected' }))
  return criteria
}

export function exploreRunKey(search: SearchState, refine: RefineState): string {
  return JSON.stringify([{ ...search, feedType: [...search.feedType].sort(), lifeStage: [...search.lifeStage].sort(), ingredientAvoidTerms: [...(search.ingredientAvoidTerms ?? [])].sort() }, { ...refine, brands: [...(refine.brands ?? [])].sort() }])
}
