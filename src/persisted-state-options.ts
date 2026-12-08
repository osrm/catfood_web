// Shared allowlists for URL state and saved SWITCH sessions. Each caller keeps
// its own parsing rules (for example, scalar criteria in SWITCH).
export type DetailTab = 'overview' | 'nutrition' | 'ingredients' | 'context'
export type CompareTab = 'overview' | 'nutrition' | 'ingredients'

export const DETAIL_TABS: ReadonlySet<DetailTab> = new Set(['overview', 'nutrition', 'ingredients', 'context'])
export const COMPARE_TABS: ReadonlySet<CompareTab> = new Set(['overview', 'nutrition', 'ingredients'])
export const FEED_TYPES: ReadonlySet<string> = new Set(['건식', '습식', '동결건조'])
export const LIFE_STAGES: ReadonlySet<string> = new Set(['kitten', 'adult', 'senior', 'all_life_stages', 'gestation_lactation_and_kitten'])
export const TARGETS: ReadonlySet<string> = new Set(['indoor', 'sterilized'])
export const FEATURES: ReadonlySet<string> = new Set(['weight_management', 'stool', 'hairball', 'digestive', 'urinary', 'skin_coat', 'dental'])
export const RECIPE_FAMILIES: ReadonlySet<string> = new Set(['poultry', 'meat', 'fish'])
