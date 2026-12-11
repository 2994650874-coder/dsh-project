const MAX_CAPTURE_CHARS = 2400

export function sanitizedText(text) {
  return text
    .replace(/(bearer\s+)[a-z0-9._~+/-]{8,}/gi, '$1[redacted]')
    .replace(/((?:api[_ -]?key|password|access[_ -]?token|secret)\s*[:=]\s*)\S{6,}/gi, '$1[redacted]')
    .replace(/\b(?:sk-[a-z0-9_-]{12,}|gh[pousr]_[a-z0-9_]{16,})\b/gi, '[redacted]')
    .trim().slice(0, MAX_CAPTURE_CHARS)
}

/** Project the fields allowed to survive in the memory queue from a host event. */
export function captureEvidence(event, replay = false) {
  if (!Number.isSafeInteger(event?.seq) || event.seq < 0) return undefined
  if (replay && event.format === 1 && ['user', 'assistant'].includes(event.kind)
      && typeof event.text === 'string') return event
  const data = event.data
  let message
  let kind
  if (event.type === 'user/message' && data?.source?.kind === 'user') {
    message = data
    kind = 'user'
  } else if (event.type === 'assistant/message' && !data?.interrupted
      && !data?.message?.content?.some?.(block => block?.type === 'tool-call')) {
    message = data?.message
    kind = 'assistant'
  } else {
    return undefined
  }
  const text = sanitizedText(extractText(message))
  if (text === '') return undefined
  const time = typeof event.time === 'number' ? event.time : Date.parse(event.time)
  return {
    format: 1, seq: event.seq, kind, text,
    ...(Number.isSafeInteger(time) && time > 0 ? { time } : {}),
    ...(typeof message?.id === 'string' ? { messageId: message.id } : {}),
  }
}

export function extractText(data) {
  if (typeof data === 'string') return data
  const content = data?.content ?? data?.text
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === 'string') return block
        if (block?.type === 'text' && typeof block.text === 'string') return block.text
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

/**
 * Collect the streamed text of one LLM call.
 *
 * `StreamChunk` is a discriminated union; assistant text arrives as
 * `text-delta`. Reasoning deltas are deliberately excluded: this collector wants
 * the answer, not the model's scratchpad. `block-end` is a fallback for an
 * adapter that emits a whole block instead of deltas.
 *
 * @param {AsyncIterable<object>} stream chunk stream from `ctx.llm.stream`
 * @param {(usage: object) => void} [onUsage] Per-call usage snapshot when supplied by the host.
 * @returns {Promise<string>}
 */
export async function collectText(stream, onUsage) {
  let out = ''
  for await (const chunk of stream) {
    if (chunk?.type === 'usage' && chunk.usage) onUsage?.(chunk.usage)
    if (chunk?.type === 'finish' && ['error', 'max-tokens', 'length', 'aborted'].includes(chunk.reason?.kind)) {
      throw new Error('Extraction model did not finish successfully')
    }
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') {
      out += chunk.text
    } else if (chunk?.type === 'block-end' && chunk.block?.type === 'text') {
      if (out === '' && typeof chunk.block.text === 'string') out = chunk.block.text
    }
  }
  return out
}
