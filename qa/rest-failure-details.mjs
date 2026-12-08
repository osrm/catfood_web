// Keep response bodies and raw error messages out of QA artifacts.
export async function captureRestFailureDetails(response, entry) {
  let body
  try {
    body = await response.json()
  } catch {
    return // A proxy can return a non-JSON response.
  }
  if (typeof body?.code === 'string' && /^[A-Za-z0-9_-]{1,45}$/.test(body.code)) entry.code = body.code
  if (body?.code === '57014' && typeof body.message === 'string') {
    entry.statementTimeout = /statement timeout/i.test(body.message)
  }
}
