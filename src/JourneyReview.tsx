import { useRef, useState } from 'react'
import type { ListIngredientSource } from './api'
import { journeyCopyText, journeyRecordsStorageAvailable, sameDecisionPurpose, type ConfirmedSwitch, type JourneyRecords, type RetainedCandidate } from './journey-records'
import { JourneyDialog } from './JourneyDialog'
import IngredientQuestionsButton from './IngredientQuestions'
import type { IngredientQuestions } from './ingredient-questions'
import { INGREDIENT_AVOID_LABELS } from './search'
import { DecisionPurposeSummary } from './DecisionPurpose'
import CandidateExplanationView from './CandidateExplanation'
import { publicProductUrl } from './product-metadata'
import './journey-review.css'
export { JourneyDialog } from './JourneyDialog'

export function JourneyClearError() {
  return <p role="alert">브라우저가 기록 삭제를 막았습니다. 기존 기록을 그대로 두었습니다.</p>
}

export function JourneyCopy({ records, onClose, priorContext = false }: { records: JourneyRecords; onClose: () => void; priorContext?: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'manual' | 'manual-unfocused'>('idle')
  const inProgress = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const text = journeyCopyText(records, priorContext)
  async function copy() {
    if (inProgress.current) return
    inProgress.current = true
    const focusAtStart = document.activeElement
    setStatus('copying')
    try {
      const clipboard = window.navigator.clipboard
      if (!clipboard?.writeText) throw new Error('Clipboard unavailable')
      await clipboard.writeText(text)
      if (field.current) setStatus('copied')
    } catch {
      const fallback = field.current
      if (!fallback) return
      // A delayed clipboard response must not interrupt keyboard navigation.
      if (document.activeElement !== focusAtStart) {
        setStatus('manual-unfocused')
        return
      }
      fallback.focus()
      fallback.select()
      setStatus('manual')
    } finally {
      inProgress.current = false
    }
  }
  return <JourneyDialog title="검토 기록 복사" onClose={onClose}><p>{journeyRecordsStorageAvailable()
      ? '이 탭에서 이어볼 수 있습니다. 필요하면 따로 복사해 두세요.'
      : '브라우저에 저장되지 않았습니다. 새로고침하거나 탭을 닫기 전에 복사해 두세요.'}</p>
    <textarea ref={field} aria-label="복사할 검토 기록" readOnly value={text} onFocus={(event) => event.target.select()} rows={12} />
    <button type="button" className="primary-action" aria-disabled={status === 'copying'} onClick={copy}>기록 복사</button>
    <p role="status" className={status === 'idle' ? 'visually-hidden' : undefined}>{status === 'copied' ? '복사했습니다.' : status === 'manual' ? '자동으로 복사하지 못했습니다. 선택한 내용을 직접 복사해 주세요.' : status === 'manual-unfocused' ? '자동으로 복사하지 못했습니다. 기록을 직접 선택해 복사해 주세요.' : status === 'copying' ? '복사 중입니다.' : ''}</p>
  </JourneyDialog>
}

export function JourneyRecoveryCopy({ records }: { records: JourneyRecords }) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="secondary-action" type="button" onClick={() => setOpen(true)}>남겨 둔 검토 기록 보기</button>
    {open ? <JourneyCopy records={records} priorContext onClose={() => setOpen(false)} /> : null}
  </>
}

export function JourneyMemo({ value, onSave, onClose, title = '찾으면서 기억해 둘 점' }: { title?: string; value: string; onSave: (value: string) => boolean; onClose: () => void }) {
  const [draft, setDraft] = useState(value)
  const [failed, setFailed] = useState(false)
  return <JourneyDialog title={title} onClose={onClose}><p>기억해 둘 내용이 있으면 적어 두세요. 조건이나 결과는 바뀌지 않습니다.</p>
    <label>내 메모 <span>(선택, 200자)</span><textarea maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="예: 요즘 잘 안 먹어서 다른 사료도 알아보는 중" /></label>
    <p className="journey-note">메모는 이 탭 안에만 남고 서버로 보내지 않습니다.</p>
    {failed ? <p role="alert">메모를 저장하지 못했습니다. 기존 메모는 그대로입니다. 다시 시도하거나 입력한 내용을 복사해 두세요.</p> : null}
    <button type="button" className="primary-action" onClick={() => { if (onSave(draft)) onClose(); else setFailed(true) }}>메모 남기기</button></JourneyDialog>
}
export function retainedCandidateHeadingId(id: string) {
  return `journey-retained-${id}`
}

export function openJourneyRecords(retainedId?: string) {
  const panel = document.querySelector<HTMLDetailsElement>('details#journey-records')
  if (!panel) return
  panel.open = true
  const record = retainedId ? document.getElementById(retainedCandidateHeadingId(retainedId)) : null
  const target = record && panel.contains(record) ? record : panel
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}

export function JourneyRecordsShortcut({ count, hasSwitch = false }: { count: number; hasSwitch?: boolean }) {
  if (!count && !hasSwitch) return null
  return <button type="button" className="journey-inline-action journey-records-shortcut" aria-controls="journey-records" onClick={() => openJourneyRecords()}>{hasSwitch ? (count ? `교체 기록 · 남긴 후보 ${count}개` : '교체 기록 보기') : `남긴 후보 ${count}개`}</button>
}

function savedIngredientEvidence({ context, explanation }: RetainedCandidate): string | undefined {
  if (!explanation) return
  // Reuse the result recorded at the time, with any selected-ingredient uncertainty first.
  const avoidance = [...explanation.unknowns, ...explanation.differences]
    .find(line => /^[^·]+ 포함 여부 · /.test(line))
  if (avoidance) return avoidance
  if (explanation.ingredientLabelExample) return `원료표 표기 예시 · ${explanation.ingredientLabelExample}`
  return context.purpose?.focus === 'disclosure'
    ? explanation.differences.find(line => line.startsWith('확인한 원료표 — '))
    : undefined
}

function FeedingChangePair({ candidate, context }: Pick<ConfirmedSwitch, 'candidate' | 'context'>) {
  return <p><strong>{context.current.brand} · {context.current.name} → {candidate.brand} · {candidate.name}</strong><br />
    <span>교체 전 사용 규격 · {context.variantLabel || '미확인'}</span></p>
}

export function JourneyRecordsPanel({ records, ingredientSources, selectionKey, storageAvailable, hasPublicProduct, onNote, onRemove, onOutcome, onQuestions, onConfirmSwitch }: {
  ingredientSources: ReadonlyMap<string, ListIngredientSource | null>
  records: JourneyRecords; selectionKey: string; storageAvailable: boolean
  hasPublicProduct?: (productId: string) => boolean
  onNote: (id: string, value: string) => boolean; onRemove: (id: string) => void
  onOutcome: (kind: 'keep_current' | 'undecided') => void
  onConfirmSwitch: (retainedId: string | null) => boolean
  onQuestions?: (id: string, value?: IngredientQuestions) => boolean
}) {
  const [copy, setCopy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [questionDeleteErrorId, setQuestionDeleteErrorId] = useState<string | null>(null)
  const [changeAction, setChangeAction] = useState<{ id: string | null; failed?: boolean } | null>(null)
  const changeSummary = useRef<HTMLDivElement>(null)
  const recordsPanel = useRef<HTMLDetailsElement>(null)
  const change = records.confirmedSwitch
  const pendingCandidate = records.retained.find(row => row.active && row.id === changeAction?.id)
  const changeInCurrentContext = change?.context.selectionKey === selectionKey
  const editing = records.retained.find((row) => row.id === editingId)
  const active = records.retained.filter((row) => row.active)
  const recordedOutcome = records.outcome
  const pastPurpose = recordedOutcome?.context.purpose
  const currentPurpose = records.purpose
  const outcomeInCurrentContext = recordedOutcome?.context.selectionKey === selectionKey
  const purposeChanged = !sameDecisionPurpose(pastPurpose, currentPurpose)
  const currentOutcome = outcomeInCurrentContext && !purposeChanged ? recordedOutcome : null
  function removeAt(index: number, button: HTMLButtonElement) {
    const wasFocused = document.activeElement === button
    const neighbor = active[index + 1] ?? active[index - 1]
    onRemove(active[index].id)
    if (!wasFocused) return
    requestAnimationFrame(() => {
      const panel = recordsPanel.current
      const focused = document.activeElement
      if (!panel || button.isConnected || (focused && focused !== document.body)) return
      const entry = neighbor && document.getElementById(retainedCandidateHeadingId(neighbor.id))
      const destination = panel.open && entry && panel.contains(entry) ? entry : panel.querySelector('summary')
      destination?.focus()
    })
  }
  return <details ref={recordsPanel} className="journey-records" id="journey-records" tabIndex={-1} aria-label="남긴 후보와 이번 정리" open={active.length > 0 || Boolean(records.outcome || change) || !storageAvailable}>
    <summary>남긴 후보와 이번 정리 <span>{active.length}/5</span></summary>
    <div className="journey-panel-heading"><button className="secondary-action" type="button" onClick={() => setCopy(true)}>기록 복사</button></div>
    <p className="journey-note">{storageAvailable ? '이 탭에서만 보관합니다. 탭을 닫기 전 필요하면 복사해 두세요.' : '브라우저 저장을 사용할 수 없어 새로고침하면 기록을 잃을 수 있습니다. 필요한 기록은 복사해 두세요.'}</p>
    <div className="journey-switch-confirmation" ref={changeSummary} tabIndex={-1}>
      {change ? <>
        <strong>{changeInCurrentContext ? '실제 교체 기록' : '이전 기준의 실제 교체 기록'}</strong>
        <FeedingChangePair candidate={change.candidate} context={change.context} />
        <button className="secondary-action" type="button" onClick={() => setChangeAction({ id: null })}>교체 기록 지우기</button>
      </> : null}
    </div>
    {active.length ? <ul>{active.map((row, index) => {
      const evidence = savedIngredientEvidence(row)
      const publicProductAvailable = hasPublicProduct?.(row.candidate.productId)
      const purpose = row.context.purpose
      const showPurposeInline = purpose && (!evidence || purpose.reason || purpose.positives)
      return <li key={row.id}>
        <div className="journey-panel-heading"><strong id={retainedCandidateHeadingId(row.id)} tabIndex={-1} className="journey-retained-heading">{row.candidate.brand} · {row.candidate.name}</strong><button className="journey-inline-action" type="button" onClick={(event) => removeAt(index, event.currentTarget)}>남긴 후보에서 제거</button></div>
        {row.context.selectionKey !== selectionKey ? <strong className="journey-old-context">이전 기준에서 남긴 후보</strong> : null}
        <p className="journey-note">기준: {row.context.current.brand} · {row.context.current.name} · {row.context.variantLabel}</p>
        {publicProductAvailable === true ? <a
          className="journey-inline-action journey-record-product-link"
          href={publicProductUrl(row.candidate.productId).href}
          target="_blank" rel="noopener noreferrer"
          aria-label={`공개 제품 상세 보기 (새 탭): ${row.candidate.brand} · ${row.candidate.name}`}
        >공개 제품 상세 보기 (새 탭)</a> : publicProductAvailable === false ? <p className="journey-note">현재 공개 목록에는 없지만 당시 기록은 그대로 볼 수 있습니다.</p> : null}
        {row.explanation ? <details className="saved-candidate-explanation">
          <summary>
            <span>남길 때 확인한 내용 · 당시 자료 기준</span>
            {evidence ? <strong className="saved-candidate-evidence">{evidence}</strong> : null}
          </summary>
          <CandidateExplanationView value={row.explanation} />
        </details> : null}
        {showPurposeInline ? <>
          <p className="journey-note">이 후보를 남길 때의 이유와 경험</p>
          <DecisionPurposeSummary purpose={purpose} compact />
        </> : null}
        <details>
          <summary>당시 조건과 내 메모</summary>
          {!showPurposeInline ? <DecisionPurposeSummary purpose={purpose} compact /> : null}
          <p>{row.context.labels.join(' · ') || '따로 고른 조건 없음'}</p>
          <p>{row.note || '작성한 메모 없음'}</p>
          <button className="journey-inline-action" type="button" onClick={() => setEditingId(row.id)}>후보 메모 {row.note ? '수정' : '쓰기'}</button>
        </details>
        <div className="saved-ingredient-questions">{row.checkQuestions ? <><strong>확인하려고 남긴 질문</strong><p>직접 확인할 때 사용할 질문 초안입니다.</p><p>질문을 남길 때 살펴본 자료 · {row.checkQuestions.source}</p><ol>{row.checkQuestions.items.map(item => <li key={item}>{item}</li>)}</ol></> : null}
          <IngredientQuestionsButton product={row.candidate} source={ingredientSources.get(row.candidate.productId)} saved={row.checkQuestions} avoidLabels={row.context.criteria.filter(item => item.axis === 'ingredient' && item.role === 'ingredient_avoid').map(item => INGREDIENT_AVOID_LABELS[item.value] ?? item.value)} onSave={onQuestions ? value => {
            const saved = onQuestions(row.id, value)
            if (saved && questionDeleteErrorId === row.id) setQuestionDeleteErrorId(null)
            return saved
          } : undefined} />
          {row.checkQuestions && onQuestions ? <button className="journey-inline-action" type="button" onClick={(event) => {
            if (!onQuestions(row.id)) { setQuestionDeleteErrorId(row.id); return }
            setQuestionDeleteErrorId(null)
            if (document.activeElement === event.currentTarget) event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.ingredient-questions-button')?.focus()
          }}>저장한 질문 지우기</button> : null}
          {row.checkQuestions && questionDeleteErrorId === row.id ? <p role="alert">질문을 지우지 못했습니다. 저장한 질문은 그대로입니다. 다시 시도해 주세요.</p> : null}
        </div>
        {change?.retainedId !== row.id && row.candidate.productId !== row.context.current.productId ? <button className="secondary-action journey-switch-action" type="button" aria-label={`이 사료로 바꿨다고 기록: ${row.candidate.brand} · ${row.candidate.name}`} onClick={() => setChangeAction({ id: row.id })}>이 사료로 바꿨다고 기록</button> : null}
      </li>
    })}</ul> : <p>아직 남긴 후보가 없습니다. 후보 상세나 비교 화면에서 남길 수 있습니다.</p>}
    <div className="journey-outcome"><strong>{changeInCurrentContext ? '검토 단계의 판단 (선택)' : '이번에는 어떻게 정리할까요? (선택)'}</strong><DecisionPurposeSummary purpose={currentPurpose} compact /><div className="journey-outcome-actions">
      <button className="secondary-action" type="button" aria-pressed={currentOutcome?.kind === 'keep_current'} onClick={() => onOutcome('keep_current')}>지금 사료 유지</button>
      <button className="secondary-action" type="button" aria-pressed={currentOutcome?.kind === 'undecided'} onClick={() => onOutcome('undecided')}>아직 못 고름</button></div><small>고른 뒤에도 계속 살펴볼 수 있습니다.</small>
      {recordedOutcome && (!outcomeInCurrentContext || purposeChanged) ? <div className="journey-past-outcome">
        <p>{outcomeInCurrentContext ? '앞서 기록한 정리' : '이전 기준의 정리'}: {recordedOutcome.kind === 'keep_current' ? '지금 사료 유지' : '아직 못 고름'} · {recordedOutcome.context.current.brand} {recordedOutcome.context.current.name}</p>
        {purposeChanged ? <DecisionPurposeSummary purpose={pastPurpose} compact historical /> : null}
      </div> : null}
    </div>{changeAction && (changeAction.id === null ? change : pendingCandidate) ? <JourneyDialog title={changeAction.id === null ? '교체 기록을 지울까요?' : '실제로 사료를 바꿨나요?'} onClose={() => setChangeAction(null)}>
      {pendingCandidate ? <>
        <FeedingChangePair candidate={pendingCandidate.candidate} context={pendingCandidate.context} />
        <p>이미 이 사료로 바꿨다면 기록하세요. 비교 목록과 탐색 기준은 그대로입니다.</p>
        {change ? <div><p>이 탭의 기존 교체 기록을 새 기록으로 바꿉니다.</p><FeedingChangePair candidate={change.candidate} context={change.context} /></div> : null}
      </> : change ? <><FeedingChangePair candidate={change.candidate} context={change.context} /><p>실제 교체 기록만 지웁니다. 남긴 후보와 메모는 그대로입니다.</p></> : null}
      <p className="journey-note">실제 교체 기록은 이 탭에만 보관하며 서버로 보내지 않습니다.</p>
      {changeAction.failed ? <p role="alert">{changeAction.id === null
        ? '브라우저가 삭제를 막았습니다. 저장된 교체 기록은 그대로입니다. 다시 시도하거나 닫을 수 있습니다.'
        : '새 교체 기록을 저장하지 못했습니다. 기존 교체 기록은 그대로입니다. 다시 시도하거나 닫을 수 있습니다.'}</p> : null}
      <button className="primary-action" type="button" onClick={() => {
        if (!onConfirmSwitch(changeAction.id)) {
          setChangeAction({ ...changeAction, failed: true })
          return
        }
        setChangeAction(null)
        requestAnimationFrame(() => (pendingCandidate ? changeSummary.current : document.querySelector<HTMLElement>('#journey-records > summary'))?.focus({ preventScroll: true }))
      }}>{pendingCandidate ? '실제 교체 기록하기' : '실제 교체 기록 지우기'}</button>
    </JourneyDialog> : null}{copy ? <JourneyCopy records={records} onClose={() => setCopy(false)} /> : null}{editing ? <JourneyMemo title="후보 메모" value={editing.note} onSave={(note) => onNote(editing.id, note)} onClose={() => setEditingId(null)} /> : null}
  </details>
}
