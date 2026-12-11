/** Convert stored provenance to the model-facing shape. Legacy ranges stay ranges. */
export function projectSource(row, { excerpts = true } = {}) {
  const fields = {}
  if (typeof row.source_session === 'string' && row.source_session !== '') fields.sourceSession = row.source_session
  if (Number.isSafeInteger(row.source_event_start)) fields.sourceEventStart = row.source_event_start
  if (Number.isSafeInteger(row.source_event_end)) fields.sourceEventEnd = row.source_event_end
  if (Number.isSafeInteger(row.source_time)) fields.sourceTime = row.source_time
  try {
    const refs = JSON.parse(row.source_event_seqs ?? '[]')
    if (Array.isArray(refs) && refs.length > 0) {
      fields.sourceRefs = refs.map(({ text, ...ref }) => excerpts && typeof text === 'string' ? { ...ref, text } : ref)
    }
  } catch {
    // Upgraded rows may only have a legacy session id and event range.
  }
  return fields
}

export function sourceRef(row) {
  const { sourceSession, sourceRefs, sourceEventStart, sourceEventEnd } =
    'sourceSession' in row ? row : projectSource(row, { excerpts: false })
  if (!sourceSession) return ''
  if (sourceRefs?.length) return `来源 ${sourceSession}#${sourceRefs.map(ref => ref.seq).join(',')}`
  if (!Number.isSafeInteger(sourceEventStart)) return `来源 ${sourceSession}（事件位置未知）`
  const range = Number.isSafeInteger(sourceEventEnd) && sourceEventEnd !== sourceEventStart ? `–${sourceEventEnd}` : ''
  return `来源 ${sourceSession}#${sourceEventStart}${range}`
}
