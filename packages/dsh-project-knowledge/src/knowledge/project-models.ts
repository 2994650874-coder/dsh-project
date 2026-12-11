import type { ProjectModelRuntime } from '@local/dsh-project-core/contracts'

export async function scoreProjectCandidates(
  runtime: ProjectModelRuntime,
  query: string,
  candidates: readonly { id: string; text: string }[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Map<string, number>> {
  const scores = await runtime.score(query, candidates.map(candidate => ({ content: candidate.text })), signal, timeoutMs)
  if (scores === undefined || scores.length !== candidates.length) throw new Error('项目重排模型暂不可用')
  return new Map(candidates.map((candidate, index) => [candidate.id, scores[index]]))
}
