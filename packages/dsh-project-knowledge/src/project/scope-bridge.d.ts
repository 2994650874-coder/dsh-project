export function resolveKnowledgeProjectId(
  ctx: { get?(name: 'projectRegistry'): unknown },
  agent: unknown,
  executionSessionId?: unknown,
): string | undefined
