import { useRouteFailureFocus } from './route-failure-focus'
import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from 'react'
import SiteHeader from './SiteHeader'
import type SwitchFlow from './SwitchFlow'

const LazySwitchFlow = lazy(() => import('./SwitchFlow'))
type RouteActions = Pick<ComponentProps<typeof SwitchFlow>, 'onHome' | 'onModeChange'>

function SwitchRoutePanel({ failed, onHome, onModeChange }: RouteActions & { failed?: boolean }) {
  const reload = useRouteFailureFocus(failed)
  return <>
    <SiteHeader className="research-topbar" active="switch" onHome={onHome} onModeChange={mode => { if (mode !== "switch") onModeChange(mode) }} />
    <main className="compare-route-panel" aria-label="교체 비교">
      <div className={'compare-state' + (failed ? ' is-error' : '')} role={failed ? 'alert' : 'status'}>
        <p>{failed ? '교체 비교 화면을 불러오지 못했습니다.' : '교체 비교 화면을 여는 중입니다.'}</p>
        {failed ? <a ref={reload} href={window.location.href}>이 화면 다시 불러오기</a> : null}
        <button type="button" className="secondary-action" onClick={onHome}>← 홈으로 돌아가기</button>
      </div>
    </main>
  </>
}

class SwitchRouteBoundary extends Component<RouteActions & { children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <SwitchRoutePanel failed onHome={this.props.onHome} onModeChange={this.props.onModeChange} /> : this.props.children
  }
}

export default function SwitchRoute(props: ComponentProps<typeof SwitchFlow>) {
  return <SwitchRouteBoundary onHome={props.onHome} onModeChange={props.onModeChange}>
    <Suspense fallback={<SwitchRoutePanel onHome={props.onHome} onModeChange={props.onModeChange} />}>
      <LazySwitchFlow {...props} />
    </Suspense>
  </SwitchRouteBoundary>
}
