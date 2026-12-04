import { canShareFeedingChange, feedingReportPreviewConfigured, feedingReportStatus, retryFeedingReport, shareFeedingChange, subscribeFeedingReport, withdrawFeedingReport } from './feeding-report'
import { useRef, useState, useSyncExternalStore } from 'react'
import type { ListIngredientSource } from './api'
import { journeyCopyText, type JourneyRecords, type RetainedCandidate } from './journey-records'
import { JourneyDialog } from './JourneyDialog'
import IngredientQuestionsButton from './IngredientQuestions'
import type { IngredientQuestions } from './ingredient-questions'
import { INGREDIENT_AVOID_LABELS } from './search'
import { DecisionPurposeSummary } from './DecisionPurpose'
import CandidateExplanationView from './CandidateExplanation'
import './journey-review.css'
export { JourneyDialog } from './JourneyDialog'

export function JourneyCopy({ records, onClose }: { records: JourneyRecords; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  return <JourneyDialog title="검토 기록 복사" onClose={onClose}><p>이 탭에서 이어볼 수 있습니다. 필요하면 따로 복사해 두세요.</p>
    <textarea aria-label="복사할 검토 기록" readOnly value={journeyCopyText(records)} onFocus={(event) => event.target.select()} rows={12} />
    <button type="button" className="primary-action" onClick={() => { void navigator.clipboard?.writeText(journeyCopyText(records)).then(() => setCopied(true)).catch(() => setFailed(true)); if (!navigator.clipboard) setFailed(true) }}>기록 복사</button>
    {copied ? <p role="status">복사했습니다.</p> : failed ? <p role="status">위 내용을 선택해 직접 복사해 주세요.</p> : null}</JourneyDialog>
}
export function JourneyMemo({ value, onSave, onClose, title = '찾으면서 기억해 둘 점' }: { title?: string; value: string; onSave: (value: string) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value)
  return <JourneyDialog title={title} onClose={onClose}><p>기억해 둘 내용이 있으면 적어 두세요. 조건이나 결과는 바뀌지 않습니다.</p>
    <label>내 메모 <span>(선택, 200자)</span><textarea maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="예: 요즘 잘 안 먹어서 다른 사료도 알아보는 중" /></label>
    <p className="journey-note">메모는 이 탭 안에만 남고 서버로 보내지 않습니다.</p><button type="button" className="primary-action" onClick={() => { onSave(draft); onClose() }}>메모 남기기</button></JourneyDialog>
}
export function JourneyRecordsShortcut({ count, hasSwitch = false }: { count: number; hasSwitch?: boolean }) {
  if (!count && !hasSwitch) return null
  return <button type="button" className="journey-inline-action journey-records-shortcut" aria-controls="journey-records" onClick={() => {
    const panel = document.querySelector<HTMLDetailsElement>('details#journey-records')
    if (!panel) return
    panel.open = true
    panel.focus({ preventScroll: true })
    panel.scrollIntoView({ block: 'start' })
  }}>{hasSwitch ? (count ? `교체 기록 · 남긴 후보 ${count}개` : '교체 기록 보기') : `남긴 후보 ${count}개`}</button>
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

export function JourneyRecordsPanel({ records, ingredientSources, selectionKey, storageAvailable, onNote, onRemove, onOutcome, onQuestions, onConfirmSwitch }: {
  ingredientSources: ReadonlyMap<string, ListIngredientSource | null>
  records: JourneyRecords; selectionKey: string; storageAvailable: boolean
  onNote: (id: string, value: string) => void; onRemove: (id: string) => void
  onOutcome: (kind: 'keep_current' | 'undecided') => void
  onConfirmSwitch: (retainedId: string | null) => void
  onQuestions?: (id: string, value?: IngredientQuestions) => void
}) {
  const [copy, setCopy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [changeAction, setChangeAction] = useState<{ id: string | null } | null>(null)
  const [reportNotice, setReportNotice] = useState('')
  const reportStatus = useSyncExternalStore(subscribeFeedingReport, feedingReportStatus, () => 'none')
  const changeSummary = useRef<HTMLDivElement>(null)
  const reportFeedback = useRef<HTMLParagraphElement>(null)
  const change = records.confirmedSwitch
  const pendingCandidate = records.retained.find(row => row.active && row.id === changeAction?.id)
  const changeInCurrentContext = change?.context.selectionKey === selectionKey
  const editing = records.retained.find((row) => row.id === editingId)
  const active = records.retained.filter((row) => row.active)
  const offerShare = Boolean(pendingCandidate && canShareFeedingChange(pendingCandidate))
  function finishChange(share = false) {
    if (!changeAction) return
    const action = changeAction
    onConfirmSwitch(action.id)
    setChangeAction(null)
    requestAnimationFrame(() => (pendingCandidate ? changeSummary.current : document.querySelector<HTMLElement>('#journey-records > summary'))?.focus({ preventScroll: true }))
    if (share && pendingCandidate) void shareFeedingChange(pendingCandidate).then(ok => setReportNotice(ok
      ? '교체 보고를 보냈습니다.' : '교체를 이 탭에 기록했습니다. 서버로 보냈다는 확인은 받지 못했습니다.'))
  }
  function manageReport(action: () => Promise<boolean>, success: string) {
    setReportNotice('요청을 처리하고 있습니다.')
    requestAnimationFrame(() => reportFeedback.current?.focus({ preventScroll: true }))
    void action().then(ok => setReportNotice(ok ? success : '요청을 확인하지 못했습니다. 공유 상태를 확인해 주세요.'))
  }
  return <details className="journey-records" id="journey-records" tabIndex={-1} aria-label="남긴 후보와 이번 정리" open={active.length > 0 || Boolean(records.outcome || change || reportStatus !== 'none') || !storageAvailable}>
    <summary>남긴 후보와 이번 정리 <span>{active.length}/5</span></summary>
    <div className="journey-panel-heading"><button className="secondary-action" type="button" onClick={() => setCopy(true)}>기록 복사</button></div>
    <p className="journey-note">{storageAvailable ? '이 탭에서만 보관합니다. 탭을 닫기 전 필요하면 복사해 두세요.' : '브라우저 저장을 사용할 수 없어 새로고침하면 기록을 잃을 수 있습니다. 필요한 기록은 복사해 두세요.'}</p>
    <div className="journey-switch-confirmation" ref={changeSummary} tabIndex={-1}>
      {change ? <>
        <strong>{changeInCurrentContext ? '실제 교체 기록' : '이전 기준의 실제 교체 기록'}</strong>
        <p>{change.context.current.brand} · {change.context.current.name} → {change.candidate.brand} · {change.candidate.name}</p>
        <button className="secondary-action" type="button" onClick={() => setChangeAction({ id: null })}>교체 기록 지우기</button>
      </> : null}
    </div>
    {reportStatus !== 'none' ? <div className="journey-switch-confirmation">
      <strong>교체 보고 공유 상태</strong>
      <p>이 탭의 교체 기록과 별개입니다. 이 탭에서 기록을 지우거나 바꿔도 보고는 철회되지 않습니다.</p>
      {reportStatus === 'working' ? <p role="status">서버 응답을 확인하는 중입니다.</p> : null}
      {reportStatus === 'shared' ? <button type="button" className="secondary-action" onClick={() => manageReport(withdrawFeedingReport, '보낸 교체 보고를 철회했습니다. 이 탭의 기록은 바뀌지 않았습니다.')}>보낸 교체 보고 철회</button> : null}
      {reportStatus === 'retry-withdrawal' || reportStatus === 'retry-report' ? <><p>{reportStatus === 'retry-report' ? '전송을 확인하지 못했습니다. 재시도 대신 공유 설정에서 보낸 기록 전체를 삭제할 수도 있습니다.' : '철회를 확인하지 못했습니다. 같은 요청을 다시 시도할 수 있습니다.'}</p>
        <button type="button" className="secondary-action" onClick={() => manageReport(retryFeedingReport, reportStatus === 'retry-report' ? '교체 보고를 보냈습니다.' : '보낸 교체 보고를 철회했습니다.')}>{reportStatus === 'retry-report' ? '같은 교체 보고 다시 보내기' : '철회 다시 시도'}</button>
      </> : null}
      {reportStatus === 'manage-sharing' ? <p>개별 철회 요청을 보낼 수 없습니다. 상단 공유 설정에서 보낸 탐색 기록 전체를 삭제할 수 있습니다.</p> : null}
    </div> : null}
    {reportNotice ? <p role="status" ref={reportFeedback} tabIndex={-1}>{reportNotice}</p> : null}
    {active.length ? <ul>{active.map((row) => {
      const evidence = savedIngredientEvidence(row)
      const purpose = row.context.purpose
      const showPurposeInline = purpose && (!evidence || purpose.reason || purpose.positives)
      return <li key={row.id}>
        <div className="journey-panel-heading"><strong>{row.candidate.brand} · {row.candidate.name}</strong><button className="journey-inline-action" type="button" onClick={() => onRemove(row.id)}>남긴 후보에서 제거</button></div>
        {row.context.selectionKey !== selectionKey ? <strong className="journey-old-context">이전 기준에서 남긴 후보</strong> : null}
        <p className="journey-note">기준: {row.context.current.brand} · {row.context.current.name} · {row.context.variantLabel}</p>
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
          <IngredientQuestionsButton product={row.candidate} source={ingredientSources.get(row.candidate.productId)} saved={row.checkQuestions} avoidLabels={row.context.criteria.filter(item => item.axis === 'ingredient' && item.role === 'ingredient_avoid').map(item => INGREDIENT_AVOID_LABELS[item.value] ?? item.value)} onSave={onQuestions ? value => onQuestions(row.id, value) : undefined} />
          {row.checkQuestions && onQuestions ? <button className="journey-inline-action" type="button" onClick={() => onQuestions(row.id)}>저장한 질문 지우기</button> : null}
        </div>
        {change?.retainedId !== row.id && row.candidate.productId !== row.context.current.productId ? <button className="secondary-action journey-switch-action" type="button" aria-label={`이 사료로 바꿨다고 기록: ${row.candidate.brand} · ${row.candidate.name}`} onClick={() => setChangeAction({ id: row.id })}>이 사료로 바꿨다고 기록</button> : null}
      </li>
    })}</ul> : <p>아직 남긴 후보가 없습니다. 후보 상세나 비교 화면에서 남길 수 있습니다.</p>}
    <div className="journey-outcome"><strong>{changeInCurrentContext ? '검토 단계의 판단 (선택)' : '이번에는 어떻게 정리할까요? (선택)'}</strong><DecisionPurposeSummary purpose={records.outcome?.context.purpose ?? records.purpose} compact /><div>
      <button className="secondary-action" type="button" aria-pressed={records.outcome?.kind === 'keep_current' && records.outcome.context.selectionKey === selectionKey} onClick={() => onOutcome('keep_current')}>지금 사료 유지</button>
      <button className="secondary-action" type="button" aria-pressed={records.outcome?.kind === 'undecided' && records.outcome.context.selectionKey === selectionKey} onClick={() => onOutcome('undecided')}>아직 못 고름</button></div><small>고른 뒤에도 계속 살펴볼 수 있습니다.</small>
      {records.outcome && records.outcome.context.selectionKey !== selectionKey ? <p>이전 기준의 정리: {records.outcome.kind === 'keep_current' ? '지금 사료 유지' : '아직 못 고름'} · {records.outcome.context.current.brand} {records.outcome.context.current.name}</p> : null}
    </div>{changeAction && (changeAction.id === null ? change : pendingCandidate) ? <JourneyDialog title={changeAction.id === null ? '교체 기록을 지울까요?' : '실제로 사료를 바꿨나요?'} onClose={() => setChangeAction(null)}>
      {pendingCandidate ? <>
        <p><strong>{pendingCandidate.context.current.brand} · {pendingCandidate.context.current.name} → {pendingCandidate.candidate.brand} · {pendingCandidate.candidate.name}</strong></p>
        <p>이미 이 사료로 바꿨다면 기록하세요. 비교 목록과 탐색 기준은 그대로입니다.</p>
        {change ? <p>이 탭에 남아 있는 기존 교체 기록을 새 기록으로 바꿉니다.</p> : null}
      </> : <p>실제 교체 기록만 지웁니다. 남긴 후보와 메모는 그대로입니다.</p>}
      <p className="journey-note">{offerShare ? '서버에 보내기를 따로 눌러야 교체 전·후 사료의 제품 정보와 직접 바꿨다는 응답을 공유 설정에서 고른 용도로 보냅니다. 메모와 실제 교체 시각은 보내지 않습니다.' : feedingReportPreviewConfigured() && pendingCandidate ? '이 후보는 연결된 공유 기록이 없거나 공유 기간이 끝났습니다. 기존에 보낸 보고가 있다면 먼저 정리해 주세요. 새 교체 기록은 이 탭에만 보관합니다.' : '실제 교체 기록은 이 탭에만 보관하며 서버로 보내지 않습니다.'}</p>
      <button className="primary-action" type="button" onClick={() => finishChange()}>{pendingCandidate ? offerShare ? '이 탭에만 기록하기' : '실제 교체 기록하기' : '실제 교체 기록 지우기'}</button>
      {offerShare ? <button className="secondary-action" type="button" onClick={() => finishChange(true)}>기록하고 교체 보고 보내기</button> : null}
    </JourneyDialog> : null}{copy ? <JourneyCopy records={records} onClose={() => setCopy(false)} /> : null}{editing ? <JourneyMemo title="후보 메모" value={editing.note} onSave={(note) => onNote(editing.id, note)} onClose={() => setEditingId(null)} /> : null}
  </details>
}
