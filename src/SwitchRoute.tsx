import { lazy, type ComponentProps } from 'react'
import SiteHeader from './SiteHeader'
import WorkspaceRoute, { WorkspaceRoutePanel } from './WorkspaceRoute'
import type SwitchFlow from './SwitchFlow'

const LazySwitchFlow = lazy(() => import('./SwitchFlow'))

export default function SwitchRoute(props: ComponentProps<typeof SwitchFlow>) {
  const { onHome, onModeChange } = props
  return <WorkspaceRoute renderPanel={failed => <>
    <SiteHeader className="research-topbar" active="switch" onHome={onHome} onModeChange={mode => { if (mode !== 'switch') onModeChange(mode) }} />
    <WorkspaceRoutePanel as="main" label="교체 비교" screen="교체 비교" failed={failed} exitText="← 홈으로 돌아가기" onExit={onHome} />
  </>}>
    <LazySwitchFlow {...props} />
  </WorkspaceRoute>
}
