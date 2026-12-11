/** Stable, project-local fact name. Reject empty or oversized names before writing. */
export function factKeyOf(value) {
  if (typeof value !== 'string') return undefined
  const key = value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return key && [...key].length <= 80 ? key : undefined
}

export const isTurnSummaryKey = key => /^turn-summary-[a-f0-9]{30}$/.test(key)
