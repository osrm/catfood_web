import { useEffect, useId, useRef, useState } from 'react'

export default function PublicLinkCopy({ getUrl, title, linkLabel, copiedMessage, hint }: {
  getUrl: () => string
  title: string
  linkLabel: string
  copiedMessage: string
  hint?: string
}) {
  const [feedback, setFeedback] = useState<{ kind: 'copied' | 'manual'; url: string } | null>(null)
  const hintId = useId()
  const input = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (feedback?.kind === 'manual') {
      input.current?.focus()
      input.current?.select()
    }
  }, [feedback])
  async function copyLink() {
    const url = getUrl()
    try {
      await window.navigator.clipboard.writeText(url)
      setFeedback({ kind: 'copied', url })
    } catch {
      setFeedback({ kind: 'manual', url })
    }
  }
  return <div className="public-link-copy">
    {hint ? <p id={hintId} className="public-link-hint">{hint}</p> : null}
    <button className="secondary-action" type="button" aria-describedby={hint ? hintId : undefined} onClick={copyLink}>{title}</button>
    <span className={feedback?.kind === 'copied' ? 'public-link-status' : 'visually-hidden'} role="status">{feedback?.kind === 'copied' ? copiedMessage : ''}</span>
    {feedback?.kind === 'manual' ? <label className="public-link-manual">
      {linkLabel} · 직접 복사해 주세요.
      <input type="url" value={feedback.url} readOnly ref={input} />
    </label> : null}
  </div>
}
