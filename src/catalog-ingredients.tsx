import { useEffect } from 'react'

export interface CatalogIngredientLoad {
  status: 'idle' | 'loading' | 'error' | 'loaded'
  onRequest: () => void
  onRetry: () => void
}

export function useCatalogIngredients(load: CatalogIngredientLoad | undefined, needed = true) {
  useEffect(() => {
    if (needed && load?.status === 'idle') load.onRequest()
  }, [needed, load?.status, load?.onRequest])
}

export function CatalogIngredientNotice({ load, onContinueWithoutAvoidance }: { load?: CatalogIngredientLoad; onContinueWithoutAvoidance?: () => void }) {
  if (!load || load.status === 'loaded') return null
  return <div className="catalog-inline-state" role={load.status === 'error' ? 'alert' : 'status'}>
    <span>{load.status === 'error' ? '원료 확인 정보를 불러오지 못했습니다.' : '원료 확인 정보를 불러오는 중입니다.'}</span>
    {load.status === 'error' ? <button className="state-retry" type="button" onClick={load.onRetry}>다시 시도</button> : null}
    {load.status === 'error' && onContinueWithoutAvoidance ? <>
      <span id="avoidance-fallback-warning">원료 조건을 빼면 피하려던 원료가 포함된 제품도 나올 수 있습니다.</span>
      <button className="state-retry avoidance-fallback-action" type="button" aria-describedby="avoidance-fallback-warning" onClick={onContinueWithoutAvoidance}>원료 조건만 빼고 보기</button>
    </> : null}
  </div>
}
