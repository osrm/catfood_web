import { useRouteFailureFocus } from './route-failure-focus'
import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from 'react'
import type CompareView from './CompareView'

// Most visits begin in search or the current-food picker. Keep their initial
// module graph free of the comparison workspace.
const LazyCompareView = lazy(() => import('./CompareView'))

function CompareRoutePanel({ failed, onClose }: { failed?: boolean; onClose: () => void }) {
  const reload = useRouteFailureFocus(failed)
  return <section className="compare-route-panel" aria-label="제품 비교">
    <div className={'compare-state' + (failed ? ' is-error' : '')} role={failed ? 'alert' : 'status'}>
      <p>{failed ? '비교 화면을 불러오지 못했습니다.' : '비교 화면을 여는 중입니다.'}</p>
      {failed ? <a ref={reload} href={window.location.href}>이 화면 다시 불러오기</a> : null}
      <button type="button" className="secondary-action" onClick={onClose}>← 목록으로 돌아가기</button>
    </div>
  </section>
}

class CompareRouteBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <CompareRoutePanel failed onClose={this.props.onClose} />
      : this.props.children
  }
}

export default function CompareRoute(props: ComponentProps<typeof CompareView>) {
  return <CompareRouteBoundary onClose={props.onClose}>
    <Suspense fallback={<CompareRoutePanel onClose={props.onClose} />}>
      <LazyCompareView {...props} />
    </Suspense>
  </CompareRouteBoundary>
}
