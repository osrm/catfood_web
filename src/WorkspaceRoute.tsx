import { Component, Suspense, type ReactNode } from 'react'
import { useRouteFailureFocus } from './route-failure-focus'

type RouteProps = { children: ReactNode; renderPanel: (failed: boolean) => ReactNode }

// Each lazy route owns its boundary instance so errors cannot cross routes.
export default class WorkspaceRoute extends Component<RouteProps, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }

  render() {
    const { children, renderPanel } = this.props
    if (this.state.failed) return renderPanel(true)
    return <Suspense fallback={renderPanel(false)}>{children}</Suspense>
  }
}

export function WorkspaceRoutePanel({ as: Container = 'section', label, screen, failed, exitText, onExit }: {
  as?: 'section' | 'main'
  label: string
  screen: string
  failed: boolean
  exitText: string
  onExit: () => void
}) {
  const reload = useRouteFailureFocus(failed)
  return <Container className="compare-route-panel" aria-label={label}>
    <div className={'compare-state' + (failed ? ' is-error' : '')} role={failed ? 'alert' : 'status'}>
      <p>{failed ? `${screen} 화면을 불러오지 못했습니다.` : `${screen} 화면을 여는 중입니다.`}</p>
      {failed ? <a ref={reload} href={window.location.href}>이 화면 다시 불러오기</a> : null}
      <button type="button" className="secondary-action" onClick={onExit}>{exitText}</button>
    </div>
  </Container>
}
