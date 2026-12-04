import { useEffect, useRef } from 'react'

/** If the failed route replaced the focused control, put it on the recovery
 * link. Leave focus alone if the user is already using another control. */
export function useRouteFailureFocus(failed?: boolean) {
  const reload = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (!failed || document.activeElement !== document.body) return
    if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
    reload.current?.focus({ preventScroll: true })
  }, [failed])
  return reload
}
