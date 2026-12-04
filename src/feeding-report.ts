import { feedingReportPreviewConfigured, feedingReportRun, sendFeedingReportRevision } from './analytics'
import { activeCollectionPermission, collectionGeneration, readCollectionState, subscribeCollectionState } from './collection-permission'
import type { RetainedCandidate } from './journey-records'
export { feedingReportPreviewConfigured } from './analytics'

// This is separate from the person's local feeding record and from retained-candidate revisions.
const KEY = 'catfood.feeding-report-receipt.v1'
type Receipt = {
  permissionId: string; searchRunId: string; recordId: string; productId: string
  operationId: string; revision: 1 | 2; acknowledged: boolean
}
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value)
const listeners = new Set<() => void>()
let pending = false
let receipt: Receipt | null = null
try {
  const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Receipt | null
  if (p && uuid(p.permissionId) && uuid(p.searchRunId) && uuid(p.recordId) && uuid(p.operationId)
    && typeof p.productId === 'string' && p.productId.length > 0 && p.productId.length <= 100
    && (p.revision === 1 || p.revision === 2) && typeof p.acknowledged === 'boolean') receipt = p
} catch { /* No restorable receipt. */ }
function notify() { for (const listener of listeners) listener() }
function save(next: Receipt | null): boolean {
  try {
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next))
    else sessionStorage.removeItem(KEY)
    receipt = next
    notify()
    return true
  } catch { return false }
}
subscribeCollectionState(() => {
  // Stopping or expiry alone is not deletion. Retain the unresolved receipt until the
  // matching sharing setting is actually deleted, even if it can no longer send.
  if (receipt && readCollectionState().permission?.permissionId !== receipt.permissionId) {
    if (!save(null)) receipt = null
  }
  notify()
})
export function canShareFeedingChange(row: RetainedCandidate): boolean {
  return feedingReportPreviewConfigured() && !pending && !receipt && row.active && !row.context.criteriaUndecided && !row.context.candidateRefined
    && row.candidate.productId !== row.context.current.productId && Boolean(row.searchRunId && row.intakeRevision
      && feedingReportRun(row.searchRunId, row.context.current.productId, row.context.variantId))
}
export function subscribeFeedingReport(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }
export function feedingReportStatus() {
  if (!receipt || readCollectionState().permission?.permissionId !== receipt.permissionId) return 'none'
  if (pending) return 'working'
  if (!feedingReportPreviewConfigured() || activeCollectionPermission()?.permissionId !== receipt.permissionId) return 'manage-sharing'
  if (receipt.revision === 2) return 'retry-withdrawal'
  return receipt.acknowledged ? 'shared' : 'retry-report'
}
async function send(next: Receipt): Promise<boolean> {
  if (pending || activeCollectionPermission()?.permissionId !== next.permissionId) return false
  const generation = collectionGeneration()
  pending = true
  try {
    if (!save(next) || generation !== collectionGeneration()) return false
    if (!await sendFeedingReportRevision(next) || generation !== collectionGeneration()) return false
    // Even if acknowledgement can't be persisted, the exact pending request remains
    // retryable, never a second record. No automatic reload submissions are needed.
    return save(next.revision === 2 ? null : { ...next, acknowledged: true })
  } finally { pending = false; notify() }
}
export async function shareFeedingChange(row: RetainedCandidate): Promise<boolean> {
  const permissionId = activeCollectionPermission()?.permissionId
  if (!permissionId || !row.searchRunId || !canShareFeedingChange(row)) return false
  return send({ permissionId, searchRunId: row.searchRunId, recordId: crypto.randomUUID(),
    productId: row.candidate.productId, operationId: crypto.randomUUID(), revision: 1, acknowledged: false })
}
export async function retryFeedingReport(): Promise<boolean> {
  const status = feedingReportStatus()
  if (!receipt || status !== 'retry-report' && status !== 'retry-withdrawal') return false
  return send(receipt)
}
export async function withdrawFeedingReport(): Promise<boolean> {
  if (feedingReportStatus() !== 'shared' || !receipt) return false
  return send({ ...receipt, operationId: crypto.randomUUID(), revision: 2, acknowledged: false })
}
