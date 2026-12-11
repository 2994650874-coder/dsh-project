const exampleSessions = {
  'preview-01': { title: '项目设置讨论', pending: true },
  'preview-02': { title: '发布流程', turnProgress: { summarized: 6, waiting: { turns: 2, target: 3 } } },
  'preview-03': { title: '模型选型', pending: false },
  'preview-04': { title: '旧方案复盘', pending: false },
  'preview-05': { title: '回归测试安排', pending: false },
  'preview-06': { title: '索引刷新复核', pending: false },
}
const exampleMemories = [
  ['preview-02', '发布检查顺序', 'decision', 'active', 2, '先跑知识库和记忆库的回归测试，再更新交付包。'],
  ['preview-02', '交付说明偏好', 'preference', 'active', 1, '先给结论，再列出改动与验证结果。'],
  ['preview-03', '本地嵌入模型', 'decision', 'disputed', 1, '决定使用 BGE-M3。',
    { title: '本地模型实测', seq: 18, content: '决定使用 Qwen3 Embedding。' }],
  ['preview-05', '回归测试范围', 'procedure', 'active', 2, '发布前只跑已改动模块的回归测试。',
    { title: '发布前最终确认', seq: 27, content: '发布前跑完整回归，涵盖知识库和记忆库。', adopted: true }],
  ['preview-06', '索引刷新时机', 'decision', 'disputed', 3, '此前已裁决，文档保存后立即刷新索引。',
    { title: '大批量导入实测', seq: 61, content: '新增证据：批量导入时连续刷新会拖慢处理，改为导入完成后统一刷新。' }],
  ['preview-04', '旧版索引流程', 'procedure', 'archived', 3, '这套流程已归档，供回看旧版项目时参考。'],
].map(([sourceSession, factKey, category, status, version, content, alternative], index) => {
  const original = { content, sourceTitle: exampleSessions[sourceSession].title, sourceSession, sourceEventStart: 42 - index * 3 }
  const choices = alternative ? [{ ...original, id: 'current' }, {
    id: 'alternative', sourceTitle: alternative.title, sourceEventStart: alternative.seq, content: alternative.content,
  }] : undefined
  const picked = alternative?.adopted ? choices[1] : undefined
  const shown = picked ?? original
  return {
    id: 'example-' + index, sourceSession, factKey, category, status, version, scope: '',
    writeOrigin: index === 3 ? 'agent' : 'extraction',
    content: shown.content, sourceTitle: shown.sourceTitle, sourceEventStart: shown.sourceEventStart,
    sourceTime: Date.UTC(2026, 10, 25 - index, 6, 30),
    ...(choices ? { conflictCase: { choices, selectedId: picked?.id } } : {}),
  }
})

exampleMemories.push({
  id: 'example-index-policy', factKey: '批量导入后的索引刷新', category: 'decision', status: 'active',
  writeOrigin: 'agent', version: 3, enabled: false,
  content: '批量导入完成后统一刷新索引，减少导入过程中的重复处理。',
  sourceSession: 'preview-06', sourceTitle: '索引刷新复核', sourceEventStart: 30,
})

const summary = (start, lines) => ({ turns: lines.map((text, index) => ({ number: start + index, summary: text })) })
exampleSessions['preview-03'].summaries = [
  summary(1, ['用户提出用 BGE-M3 做默认嵌入。助手列出了待验证条件。',
    '另一场模型实测提出了 Qwen3 Embedding，当前项目尚未确认以哪个为准。',
    '两套结论都指向同一个默认模型设置，保留两边的来源，等待选择。']),
]
exampleSessions['preview-04'].summaries = [
  summary(1, ['回顾早期索引刷新流程。用户确认只保留旧记录供回查。']),
]

exampleSessions['preview-05'].summaries = [
  summary(1, ['用户询问是否只回归修改过的模块，助手建议先核对变更影响。',
    '用户确认发布前做完整回归，包括知识库和记忆库。',
    '助手整理了回归清单，实际测试结果仍待提供。']),
]
exampleSessions['preview-06'].summaries = [
  summary(1, ['文档保存后立即刷新索引曾是默认方案。',
    '批量导入实测提出导入完成后统一刷新，是否替代现行方案仍待确认。']),
]

Object.assign(exampleSessions['preview-02'], {
  overview: '已完成：发布清单已整理；未完成：隔离环境回归；接续：先核对知识库和记忆库，再更新交付包。',
  overviewTurns: [4, 5, 6],
  progress: 'failed',
  failure: '模型返回的整理结果不完整或格式不符',
  failedBatchTurns: [7, 8, 9],
  extractionStats: { requests: 7, usageSamples: 7, cacheSamples: 2, uncachedTokens: 1650,
    cacheReadTokens: 750, cacheWriteTokens: 0, outputTokens: 475 },
})
exampleSessions['preview-02'].summaries = [
  previewBatch(1, '确认发布前回归范围，知识库和记忆库都要覆盖。', '先确认发布前的验证范围。', [
    ['发布之前要先跑哪些检查？', '建议先看改动模块。'],
    ['这次要覆盖知识库和记忆库。', '两项都列入隔离环境验收。'],
    ['就按完整回归做，再更新交付包。', '已记录，先验收再打包。'],
  ], [{ category: 'decision', content: '完整回归通过后再更新交付包。', status: '已保留为核心记忆' }]),
  previewBatch(4, '已整理发布清单，隔离环境回归还未开始。', '发布清单已整理，下一步在隔离环境做完整回归。', [
    ['先整理发布清单。', '正在整理，测试还没有运行。'],
    ['记录测试环境和对应结果，后面好查。', '会把环境和结果一起整理。'],
    ['好，接下来先跑隔离验收。', '下一步是隔离环境里的完整回归。'],
  ], [], '先确认发布前的验证范围。'),
]

exampleSessions['preview-02'].summaries[0].extractionStats = { requests: 1, usageSamples: 1, cacheSamples: 1,
  uncachedTokens: 672, cacheReadTokens: 328, cacheWriteTokens: 0, outputTokens: 127 }

function previewBatch(firstTurn, summary, overview, messages, outcomes, replacedOverview) {
  const turnNumbers = messages.map((_turn, index) => firstTurn + index)
  return { id: 'release-' + firstTurn, firstTurn, lastTurn: turnNumbers.at(-1), turnNumbers, summary, detail: {
    overview, replacedOverview, outcomes, turns: messages.map(([user, assistant], index) => ({
      user: { seq: (firstTurn + index) * 2 - 1, text: user },
      assistant: { seq: (firstTurn + index) * 2, text: assistant },
    })),
  } }
}

const exampleCoreExtras = [
  { id: 'example-constraint', writeOrigin: 'extraction', sourceSession: 'preview-02', category: 'constraint', status: 'active', content: '用户确认交付前，不提交到 GitHub。' },
]

export { exampleSessions, exampleMemories, exampleCoreExtras }
