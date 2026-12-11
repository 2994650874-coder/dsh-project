import { createHash } from 'node:crypto'
import { captureEvidence } from './extract.js'

const SOURCE_LIMIT = 100

/** Preview and import only saved chats whose original project can be checked. */
export function createSessionImport({ ctx, registry, store, onQueued }) {
  async function plan(projectId, sessionId) {
    if (typeof sessionId !== 'string' || !/^session-[a-f0-9-]{12,80}$/iu.test(sessionId)) {
      throw new Error('请填写完整的 DSH 会话 ID')
    }
    if (store.canCaptureSession(projectId, sessionId) === false) throw new Error('这条对话已暂停记录')
    const persistence = ctx.get?.('sessionPersistence')
    if (!persistence?.open) throw new Error('当前模式不能读取已保存的会话')
    const project = registry.get(projectId)
    if (!project) throw new Error('项目已不存在')
    const handle = await persistence.open(sessionId, 'read')
    try {
      if (registry.projectOfPath(handle.header?.cwd)?.id !== projectId) {
        throw new Error('无法确认该会话属于当前项目')
      }
      const { events } = await handle.read(0)
      if (events.some(event =>
        (event.type === 'working-directory/change' || event.type === 'workspace-root/change')
        && registry.projectOfPath(event.data?.cwd ?? event.data?.path)?.id !== projectId)) {
        throw new Error('该会话跨过项目边界，无法整段导入')
      }
      if (registry.get(projectId)?.updatedAt !== project.updatedAt) throw new Error('项目已修改，请重新预览')
      const earliest = Date.parse(project.updatedAt ?? project.createdAt)
      const cursor = store.cursor(projectId, sessionId)?.last_seq ?? -1
      const captured = []
      let users = [], assistant
      for (const event of events) {
        if (event.seq <= cursor || event.seq < (handle.inheritedEventCount ?? 0) || !(event.time >= earliest)) continue
        if (event.type === 'turn/end') {
          const reason = event.data?.reason?.kind ?? event.reason?.kind
          if (users.length && assistant && (reason === 'completed' || reason === 'stop')) {
            for (const user of users) captured.push(user)
            captured.push(assistant)
          }
          users = []
          assistant = undefined
          if (captured.length >= SOURCE_LIMIT) break
          continue
        }
        const evidence = captureEvidence(event)
        if (evidence?.kind === 'user') {
          users.push(evidence)
          assistant = undefined
        } else if (event.type === 'assistant/message') assistant = evidence
      }
      const token = createHash('sha256').update(JSON.stringify([projectId, sessionId, project.updatedAt, captured])).digest('hex')
      return { captured, token, revision: project.updatedAt }
    } finally {
      await handle.close()
    }
  }

  return {
    async preview(projectId, sessionId) {
      const { captured, token } = await plan(projectId, sessionId)
      return {
        count: captured.length, token, firstSeq: captured[0]?.seq, lastSeq: captured.at(-1)?.seq,
        mayHaveMore: captured.length >= SOURCE_LIMIT,
      }
    },
    async import(projectId, { sessionId, token }) {
      const result = await plan(projectId, sessionId)
      if (result.token !== token) throw new Error('会话或处理进度已变化，请重新预览')
      const project = registry.get(projectId)
      if (!project || project.updatedAt !== result.revision) throw new Error('项目已修改，请重新预览')
      if (!result.captured.length) return { queued: 0 }
      const queued = store.captureEvents(projectId, sessionId, result.captured, true)
      while (store.sealInbox(projectId, { sessionId }) > 0) {}
      onQueued()
      return { queued }
    },
  }
}
