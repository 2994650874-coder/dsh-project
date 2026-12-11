import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

export const projectInstructionLabels = Object.freeze({
  preference: '项目协作偏好',
  direction: '项目方向',
  prohibition: '项目禁止行为',
})
export const projectInstructionKey = 'dsh-project.instructions.v1'
export const projectInstructionLimit = 12000
const heading = 'Instructions from: DSH 项目核心记忆'
const removed = 'Instructions removed: DSH 项目核心记忆'
const close = '</system-reminder>'

export function projectInstructions(project) {
  let stored
  try { stored = JSON.parse(project?.metadata?.[projectInstructionKey] ?? '{}') } catch { /* legacy metadata */ }
  return Object.fromEntries(Object.keys(projectInstructionLabels)
    .map(key => [key, typeof stored?.[key] === 'string' ? stored[key] : '']))
}

function render(project) {
  if (!project) return ''
  const instructions = projectInstructions(project)
  const sections = Object.entries(projectInstructionLabels).flatMap(([key, label]) =>
    instructions[key] ? [`【${label}】\n${instructions[key]}`] : [])
  if (!sections.length) return ''
  const name = JSON.stringify(project.name)
  return ([heading, `仅适用于当前项目 ${name}。以下内容替代此前的项目核心指令。`, ...sections].join('\n\n'))
    .replaceAll(close, '<\\/system-reminder>')
}

function contribution(content) {
  const text = content?.find(block => block.type === 'text')?.text
  if (!text?.endsWith(close)) return undefined
  const last = text.lastIndexOf('\n' + heading + '\n')
  if (last >= 0) return text.slice(last + 1, -close.length).trimEnd()
  if (text.startsWith('<system-reminder>\n' + removed + '\n')) return ''
}

/** Extend only the batch being admitted. Previously committed messages are immutable. */
export function projectInstructionContext(registry) {
  const states = new WeakMap()
  function lastContribution(session) {
    let state = states.get(session)
    if (!state || session.seq < state.next) {
      state = { next: 0, contribution: undefined }
      states.set(session, state)
    }
    if (typeof session.snapshotEvents !== 'function') return state.contribution
    for (const event of session.snapshotEvents(state.next)) {
      state.next = event.seq + 1
      if (event.type !== 'user/message' || event.data?.source?.kind !== 'agent-instructions') continue
      const text = contribution(event.data.content)
      if (text !== undefined) state.contribution = { seq: event.seq, text }
    }
    return state.contribution
  }
  return async ({ agent, messages, step, signal }, next) => {
    const decision = await next()
    const session = agent?.session
    if (!session || decision.kind !== 'enter' || signal?.aborted || (step === 1 && !decision.messages.length)) return decision
    const body = render(registry.projectOfSession(session.id))
    const prior = lastContribution(session)
    const retained = session.surface?.nodes?.includes(prior?.seq) ?? true
    if (!body && !prior?.text) return decision
    if (body && prior?.text === body && retained) return decision

    const native = decision.messages.findLastIndex(message =>
      message.source?.kind === 'agent-instructions' && message.source.baseline === true)
    if (body && native >= 0) {
      const message = decision.messages[native]
      const content = message.content.map(block => block.type === 'text' && block.text.trimEnd().endsWith(close)
        ? { ...block, text: block.text.trimEnd().slice(0, -close.length).trimEnd() + '\n\n' + body + '\n\n' + close }
        : block)
      if (!isDeepStrictEqual(content, message.content)) {
        return { ...decision, messages: decision.messages.toSpliced(native, 1, { ...message, content }) }
      }
    }
    const text = body || removed + '\n\n此前的项目核心指令已撤下，不再适用于当前会话。'
    const notice = {
      id: randomUUID(), role: 'user',
      source: { kind: 'agent-instructions', form: 'instructions', changes: [] },
      content: [{ type: 'text', text: '<system-reminder>\n' + text + '\n\n' + close }],
    }
    const index = decision.messages.findLastIndex(message =>
      messages?.includes(message) || message.source?.kind === 'agent-instructions')
    return { ...decision, messages: decision.messages.toSpliced(index + 1, 0, notice) }
  }
}
