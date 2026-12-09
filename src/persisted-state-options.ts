import {
  FEED_TYPES as FEED_OPTIONS,
  LIFE_STAGES as AGE_OPTIONS,
  TARGETS as TARGET_OPTIONS,
  FEATURES as FEATURE_OPTIONS,
  RECIPE_FAMILIES as RECIPE_OPTIONS,
} from './catalog-criteria-labels'

// Shared allowlists for URL state and saved SWITCH sessions. Each caller keeps
// its own parsing rules (for example, scalar criteria in SWITCH).
export type DetailTab = 'overview' | 'nutrition' | 'ingredients' | 'context'
export type CompareTab = 'overview' | 'nutrition' | 'ingredients'

export const DETAIL_TABS: ReadonlySet<DetailTab> = new Set(['overview', 'nutrition', 'ingredients', 'context'])
export const COMPARE_TABS: ReadonlySet<CompareTab> = new Set(['overview', 'nutrition', 'ingredients'])
// The visible criteria and accepted persisted keys use the same vocabulary.
function optionKeys(options: readonly (readonly [string, string])[]): ReadonlySet<string> {
  return new Set(options.map(([key]) => key))
}

export const FEED_TYPES = optionKeys(FEED_OPTIONS)
export const LIFE_STAGES = optionKeys(AGE_OPTIONS)
export const TARGETS = optionKeys(TARGET_OPTIONS)
export const FEATURES = optionKeys(FEATURE_OPTIONS)
export const RECIPE_FAMILIES = optionKeys(RECIPE_OPTIONS)
