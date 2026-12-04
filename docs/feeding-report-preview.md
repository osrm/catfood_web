# Feeding-change report: loopback-only prototype

This stacked prototype keeps both flags false by default. The additional
`VITE_FEEDING_REPORT_PREVIEW=true` only works when both the app and decision
gateway are on loopback. It is not an activation plan and is not deployable
as public reporting in this form.

The confirmation presents local save and save-and-send as distinct actions.
No retained candidate, review outcome, local record, settings change or reload
can create a feeding report on its own. The original acknowledged SWITCH
candidate/run must have the same baseline and variant, remain within the run
window and use the same live permission. A return after expiry or from before
opt-in can still save locally; it never creates a new run to upload that action.

The report and its withdrawal use their own record ID and ordered revisions.
Removing/replacing the local record neither hides nor alters the server receipt.
There is no automatic delivery on reload. An uncertain acknowledgement can
retry the exact operation; an uncertain initial report can instead be removed
via sharing settings without resending it. After acceptance expires, individual
withdrawal cannot be sent and sharing settings can still delete all reports and
exploration records associated with the capability. This is a management
fallback, not an extension of the acceptance window.
