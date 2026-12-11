const STATUS_LABEL = {
  active: '生效',
  disputed: '有争议',
  archived: '已归档',
  forgotten: '已遗忘',
}

const CATEGORY_LABEL = {
  general: ['一般', '尚未归入具体类别的项目记忆。'],
  decision: ['决策', '已经采纳的项目结论。'],
  preference: ['偏好', '用户希望持续沿用的方式。'],
  procedure: ['操作流程', '后续可以复用的操作步骤。'],
  environment: ['环境事实', '关于项目或运行环境的事实。'],
  constraint: ['约束', '后续工作需要遵守的条件。'],
  checkpoint: ['接续点', '用户希望在之后的对话继续的事项。'],
}
const STATUS_HELP = {
  archived: '这条记忆已归档，退出日常召回。',
  forgotten: '这条记忆已遗忘，模型无法再查阅。',
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const formatMemoryTime = time => dateFormat.format(time)
const memoryTime = memory => memory.sourceTime || memory.updatedAt || 0

export { STATUS_LABEL, CATEGORY_LABEL, STATUS_HELP, formatMemoryTime, memoryTime }
