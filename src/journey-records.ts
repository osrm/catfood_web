import type { DecisionCriterion, ExplicitDecisionInput, ExplicitDecisionKind } from './analytics'
import { validIngredientQuestions, type IngredientQuestions } from './ingredient-questions'
import { validCandidateExplanation, type CandidateExplanation } from './candidate-explanation'

// Deliberately separate from navigation/history: user text never enters a URL or intake body.
export type JourneyIdentity = { productId: string; brand: string; name: string }
export type DecisionPurpose = { focus: 'disclosure' | 'ingredients' | 'energy' | 'other' | null; reason: string; positives: string }
export function validDecisionPurpose(value: unknown): value is DecisionPurpose {
  if (!value || typeof value !== 'object') return false
  const row = value as DecisionPurpose
  return (row.focus === null || ['disclosure', 'ingredients', 'energy', 'other'].includes(row.focus))
    && typeof row.reason === 'string' && row.reason.length <= 200 && typeof row.positives === 'string' && row.positives.length <= 200
}
export function sameDecisionPurpose(previous?: DecisionPurpose, current?: DecisionPurpose): boolean {
  return (previous?.focus ?? null) === (current?.focus ?? null)
    && (previous?.reason ?? '') === (current?.reason ?? '')
    && (previous?.positives ?? '') === (current?.positives ?? '')
}
export type JourneyContext = {
  purpose?: DecisionPurpose
  criteriaUndecided?: boolean
  candidateRefined?: boolean
  selectionKey: string
  current: JourneyIdentity
  variantId: string | null
  variantLabel: string
  criteria: DecisionCriterion[]
  labels: string[]
}
export type JourneyPendingIntake = { pending: ExplicitDecisionInput | null; following: Array<{ kind: ExplicitDecisionKind; productId: string | null; runId: string | null }> }
export type RetainedCandidate = {
  id: string; revision: number; active: boolean; candidate: JourneyIdentity
  context: JourneyContext; note: string; createdAt: string
  checkQuestions?: IngredientQuestions
  explanation?: CandidateExplanation
  pendingIntake?: JourneyPendingIntake
  intakeRevision?: number
  searchRunId: string | null
}
export type JourneyOutcome = {
  id: string; revision: number; kind: 'keep_current' | 'undecided'
  context: JourneyContext; pendingIntake?: JourneyPendingIntake; intakeRevision?: number; searchRunId: string | null
}
// A feeding change is self-reported, not a shortlist action or an intake event.
export type ConfirmedSwitch = { retainedId: string; candidate: JourneyIdentity; context: JourneyContext }
export type JourneyRecords = { confirmedSwitch?: ConfirmedSwitch; purpose?: DecisionPurpose; context?: JourneyContext | null; memo: string; retained: RetainedCandidate[]; outcome: JourneyOutcome | null }
const KEY = 'catfood.switch-review.v1'
let memory: JourneyRecords = { memo: '', retained: [], outcome: null }
let unstoredChanges = false
let storageReadable = true
export function journeyRecordsStorageAvailable(): boolean { return storageReadable && !unstoredChanges }
export function emptyJourneyRecords(): JourneyRecords { return { memo: '', retained: [], outcome: null } }
export function readJourneyRecords(): JourneyRecords {
  // If a write was blocked, the storage copy may be empty or stale. Keep
  // the newer in-page version (including removals) until a write succeeds.
  if (unstoredChanges) return memory
  try {
    const raw = sessionStorage.getItem(KEY)
    storageReadable = true
    if (!raw) return memory = emptyJourneyRecords()
    const value = JSON.parse(raw) as JourneyRecords
    if (typeof value.memo !== 'string' || !Array.isArray(value.retained)) return memory
    // Only our own bounded, local record shape is restored; old navigation snapshots need no migration.
    const text = (item: unknown, max = 400): item is string => typeof item === 'string' && item.length <= max
    const identity = (item: JourneyIdentity) => item && text(item.productId, 100) && text(item.brand) && text(item.name)
    const axes = new Set(['brand', 'feed_type', 'life_stage', 'official_target', 'feature', 'recipe_family', 'recipe_detail', 'official_recipe_trait', 'ingredient'])
    const roles = new Set(['hard_constraint', 'desired', 'desired_change', 'keep', 'ingredient_avoid', 'evidence_required'])
    const validContext = (context: JourneyContext) => context && text(context.selectionKey, 12000)
      && (context.criteriaUndecided === undefined || typeof context.criteriaUndecided === 'boolean')
      && (context.candidateRefined === undefined || typeof context.candidateRefined === 'boolean')
      && identity(context.current) && (context.variantId === null || text(context.variantId, 100)) && text(context.variantLabel)
      && Array.isArray(context.labels) && context.labels.length <= 64 && context.labels.every((item) => text(item))
      && Array.isArray(context.criteria) && context.criteria.length <= 64 && context.criteria.every((item) => item && axes.has(item.axis)
        && text(item.value) && roles.has(item.role) && ['user_selected', 'current_baseline_derived'].includes(item.source))
    const decisionKinds = new Set(['candidate_retained', 'retained_candidate_removed', 'keep_current', 'undecided'])
    const cleanContext = (context: JourneyContext): JourneyContext => {
      const { purpose, ...rest } = context
      return { ...rest, ...(validDecisionPurpose(purpose) ? { purpose } : {}) }
    }
    const pending = (value: JourneyPendingIntake | undefined): JourneyPendingIntake | undefined => {
      if (!value || !Array.isArray(value.following) || value.following.length > 100) return undefined
      if (!value.following.every((row) => row && decisionKinds.has(row.kind) && (row.productId === null || text(row.productId, 100)) && (row.runId === null || text(row.runId, 100)))) return undefined
      const row = value.pending
      if (row && (!text(row.recordId, 100) || !text(row.searchRunId, 100) || !Number.isInteger(row.revision) || row.revision < 1
        || row.previousRevision !== row.revision - 1 || !decisionKinds.has(row.kind) || row.productId !== null && !text(row.productId, 100))) return undefined
      return value
    }
    const intake = (row: { pendingIntake?: JourneyPendingIntake; intakeRevision?: number }) => ({
      pendingIntake: pending(row.pendingIntake), intakeRevision: Number.isInteger(row.intakeRevision) && row.intakeRevision! >= 0 ? row.intakeRevision : undefined,
    })
    const change = value.confirmedSwitch
    const confirmedSwitch = change && text(change.retainedId, 100) && identity(change.candidate)
      && validContext(change.context) && change.candidate.productId !== change.context.current.productId
      ? { retainedId: change.retainedId, candidate: change.candidate, context: cleanContext(change.context) } : undefined
    memory = { confirmedSwitch, ...(validDecisionPurpose(value.purpose) ? { purpose: value.purpose } : {}), context: value.context && validContext(value.context) ? cleanContext(value.context) : null, memo: value.memo.slice(0, 200), retained: value.retained.filter((row) => row && text(row.id, 100)
      && identity(row.candidate) && text(row.note, 200) && text(row.createdAt, 100)
      && typeof row.active === 'boolean' && Number.isInteger(row.revision) && row.revision > 0 && validContext(row.context)
      && (row.searchRunId === null || text(row.searchRunId, 100))).map((row) => {
        const { checkQuestions, explanation, ...rest } = row
        return { ...rest, context: cleanContext(row.context), ...intake(row), ...(validIngredientQuestions(checkQuestions) ? { checkQuestions } : {}), ...(validCandidateExplanation(explanation) ? { explanation } : {}) }
      }),
      outcome: value.outcome && text(value.outcome.id, 100) && Number.isInteger(value.outcome.revision)
        && value.outcome.revision > 0 && validContext(value.outcome.context)
        && ['keep_current', 'undecided'].includes(value.outcome.kind) ? { ...value.outcome, context: cleanContext(value.outcome.context), ...intake(value.outcome) } : null }
    return memory
  } catch { storageReadable = false; return memory }
}
function persistJourneyRecords(value: JourneyRecords): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value))
    unstoredChanges = false
    storageReadable = true
    return true
  } catch { return false }
}
export function writeJourneyRecords(value: JourneyRecords, requireStorage = false): boolean {
  const saved = persistJourneyRecords(value)
  if (requireStorage && !saved) return false
  memory = value
  if (!saved) unstoredChanges = true
  return saved
}

// A failed replacement keeps the previous report in view and in storage.
export function saveConfirmedSwitch(value: JourneyRecords, change: ConfirmedSwitch): 'stored' | 'memory' | 'blocked' {
  const next = { ...value, confirmedSwitch: change }
  if (persistJourneyRecords(next)) {
    memory = next
    return 'stored'
  }
  if (value.confirmedSwitch) return 'blocked'
  // The first report can remain in the current page with an explicit warning.
  memory = next
  unstoredChanges = true
  return 'memory'
}

// A deletion must not look complete while a saved report could reappear.
// Never remove the entire key: it also holds the shortlist and notes.
export function removeConfirmedSwitch(value: JourneyRecords): 'stored' | 'memory' | 'blocked' {
  const next = { ...value, confirmedSwitch: undefined }
  if (persistJourneyRecords(next)) {
    memory = next
    return 'stored'
  }
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw !== null) {
      const stored: unknown = JSON.parse(raw)
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)
        || ('confirmedSwitch' in stored && stored.confirmedSwitch != null)) return 'blocked'
    }
  } catch { return 'blocked' }
  // The only copy of the feeding change is in this page.
  memory = next
  unstoredChanges = true
  return 'memory'
}

// A recorded candidate must remain retryable if its deletion could not be stored.
export function removeRetainedCandidate(value: JourneyRecords, id: string): { status: 'stored' | 'memory' | 'blocked'; records: JourneyRecords } {
  const next = { ...value, retained: value.retained.map(row => row.id === id ? { ...row, active: false, revision: row.revision + 1 } : row) }
  if (persistJourneyRecords(next)) {
    memory = next
    return { status: 'stored', records: next }
  }
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw !== null) {
      const rows: unknown = JSON.parse(raw)?.retained
      if (!Array.isArray(rows) || rows.some(row => row?.id === id && row.active === true)) return { status: 'blocked', records: value }
    }
  } catch { return { status: 'blocked', records: value } }
  // The active candidate only exists in this page.
  memory = next
  unstoredChanges = true
  return { status: 'memory', records: next }
}

export function clearJourneyRecords(): boolean {
  const empty = emptyJourneyRecords()
  try {
    // A quota error can block writes even though removing this one key works.
    sessionStorage.removeItem(KEY)
  } catch {
    try {
      // Some storage environments allow replacing a value but not removing it.
      if (sessionStorage.getItem(KEY) !== null) sessionStorage.setItem(KEY, JSON.stringify(empty))
    } catch { return false }
  }
  memory = empty
  unstoredChanges = false
  storageReadable = true
  return true
}
export function hasJourneyWork(value = readJourneyRecords()): boolean {
  return Boolean(value.purpose?.focus || value.purpose?.reason || value.purpose?.positives || value.memo || value.retained.some((row) => row.active) || value.outcome || value.confirmedSwitch)
}
export function journeyCopyText(value: JourneyRecords, priorContext = false): string {
  const context = (row: JourneyContext) => [`현재 사료: ${row.current.brand} · ${row.current.name}`, `사용 규격: ${row.variantLabel}`,
    row.purpose?.reason ? `바꾸려는 이유: ${row.purpose.reason}` : '', row.purpose?.positives ? `지금 사료에서 좋았던 점 (보호자 경험): ${row.purpose.positives}` : '',
    row.purpose?.focus ? `먼저 살펴본 정보: ${{disclosure:'원료의 구체적인 표기',ingredients:'피하고 싶은 원료',energy:'표기 열량',other:'직접 정한 기준'}[row.purpose.focus]}` : '',
    `찾은 조건: ${row.labels.join(' / ') || '따로 고르지 않음'}`].filter(Boolean).join('\n')
  return ['사료 검토 기록', value.context ? `${priorContext ? '이전에 살펴본 기준' : '현재 살펴보는 기준'}\n${context(value.context)}` : [value.purpose?.reason ? `바꾸려는 이유: ${value.purpose.reason}` : '', value.purpose?.positives ? `지금 사료에서 좋았던 점 (보호자 경험): ${value.purpose.positives}` : ''].filter(Boolean).join('\n'), value.memo ? `탐색 메모: ${value.memo}` : '',
    ...value.retained.filter((row) => row.active).map((row) => [`남긴 후보: ${row.candidate.brand} · ${row.candidate.name}`, context(row.context), row.explanation ? [
      '남길 때 확인한 내용 (당시 자료 기준)',
      ...(row.explanation.ingredientLabelExample ? [`원료표 표기 예시: ${row.explanation.ingredientLabelExample}`] : []),
      ...(['kept','differences','unknowns','references'] as const).flatMap(key => row.explanation![key].map(text => `${{kept:'유지되는 점',differences:'확인한 차이',unknowns:'아직 모르는 점',references:'자료 범위'}[key]}: ${text}`)),
    ].join('\n') : '', row.note ? `내 메모: ${row.note}` : '', row.checkQuestions ? [`확인하려고 남긴 질문`, `질문 작성 때 살펴본 자료: ${row.checkQuestions.source}`, ...row.checkQuestions.items.map((item,index) => `${index + 1}. ${item}`)].join('\n') : ''].filter(Boolean).join('\n')),
    value.confirmedSwitch ? [`실제 교체 기록 (직접 입력): ${value.confirmedSwitch.candidate.brand} · ${value.confirmedSwitch.candidate.name}`, `교체 전 사료: ${value.confirmedSwitch.context.current.brand} · ${value.confirmedSwitch.context.current.name}`, `교체 전 사용 규격: ${value.confirmedSwitch.context.variantLabel || '미확인'}`].join('\n') : '',
    value.outcome ? [(value.confirmedSwitch?.context.selectionKey === value.outcome.context.selectionKey ? '기록했던 검토 판단: ' : '이번 정리: ') + (value.outcome.kind === 'keep_current' ? '지금 사료 유지' : '아직 못 고름'), context(value.outcome.context)].join('\n') : '',
    '검토 후보는 구매·급여 전환 기록이 아닙니다.'].filter(Boolean).join('\n\n')
}
