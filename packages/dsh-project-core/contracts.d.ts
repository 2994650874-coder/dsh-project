/** Host-side contracts shared by the project engine, knowledge and memory. */

export interface ProjectRecord {
  readonly id: string
  readonly name: string
  readonly position: number
  readonly roots: readonly { readonly path: string; readonly position: number; readonly role: 'primary' | 'secondary' }[]
  readonly instructions: string
  readonly instructionsPath: string
  readonly metadata: Readonly<Record<string, string>>
  readonly createdAt: string
  readonly updatedAt: string
}

export interface ProjectRegistryService {
  get(projectId: string): ProjectRecord | undefined
  list(): readonly ProjectRecord[]
  projectOfSession(sessionId: string): ProjectRecord | undefined
  projectOfPath(path: string): ProjectRecord | undefined
}

/** Sent only after the host verifies a completed directory move. */
export interface ProjectMemorySessionMove {
  readonly sessionId: string
  readonly previousDirectory: string
  readonly directory: string
  readonly sequence: number
}

export interface ProjectMemorySessionMovesService {
  afterMove(move: ProjectMemorySessionMove): void
}

interface RemoteModelSettings {
  baseUrl: string
  model: string
  dshProvider: string
}

export interface ProjectLocalModelSettings {
  hfEndpoint: string
  cacheDir: string
  idleTimeoutMs: number
  rerankTimeoutMs: number
}

export interface ProjectModelSettings {
  embed: RemoteModelSettings & {
    provider: 'legacy' | 'api' | 'local' | 'ollama' | 'off'
    modelRoot: string
    revision: string
  }
  rerank: RemoteModelSettings & { mode: 'legacy' | 'api' | 'local' | 'off' }
  ollama: { baseUrl: string }
  local: ProjectLocalModelSettings
}

export interface LegacyMemoryModelSettings {
  embed: Partial<RemoteModelSettings> & { provider?: Exclude<ProjectModelSettings['embed']['provider'], 'legacy'>; modelRoot?: string; revision?: string }
  rerank?: Partial<RemoteModelSettings>
}

export interface ProjectModelRuntime {
  readonly profile?: string
  embedQuery(text: string, signal?: AbortSignal, timeoutMs?: number): Promise<number[] | undefined>
  embedBatch(texts: readonly string[], signal?: AbortSignal, timeoutMs?: number): Promise<(number[] | undefined)[]>
  score(query: string, hits: readonly { content: string }[], signal?: AbortSignal, timeoutMs?: number): Promise<number[] | undefined>
  rerank<T extends { content: string }>(query: string, hits: T[], signal?: AbortSignal, timeoutMs?: number): Promise<T[]>
}

/** Model operations shared with the library plugins. Management stays in the engine. */
export interface ProjectModelService {
  current(): { settings: ProjectModelSettings; runtime: ProjectModelRuntime }
  forMemory(legacy: LegacyMemoryModelSettings): ProjectModelRuntime
  getSettings(): ProjectModelSettings
  inheritLocalSettings(settings: ProjectLocalModelSettings): void
  verifyCachedRerankers(ids: string[]): void
}

export interface ProjectRecallTurn {
  readonly signal: AbortSignal
  readonly projectId: string
  readonly deadlineAt: number
  readonly embeddingDeadlineAt: number
  readonly responseDeadlineAt: number
  isCurrent(): boolean
  embedQuery(runtime: Pick<ProjectModelRuntime, 'profile' | 'embedQuery'>, text: string): Promise<number[] | undefined>
  until<T>(task: PromiseLike<T>, endsAt: number, fallback: T): Promise<T>
}

export interface ProjectRecallInput<Agent, Message> {
  agent: Agent
  messages: readonly Message[]
  signal?: AbortSignal
}

export interface ProjectRecallEvidence {
  readonly message: {
    readonly id: string
    readonly role: 'user'
    readonly content: readonly { readonly type: 'text'; readonly text: string }[]
    readonly source: { readonly kind: string }
  }
  isCurrent?(): boolean
  /** Called only after admission. The retrieval signal may already be cancelled. */
  commit?(): void
}

export interface ProjectRecallLane<Payload> {
  prepare(payload: Payload, turn: ProjectRecallTurn): Promise<ProjectRecallEvidence | undefined>
}

export interface ProjectContextService<Payload = ProjectRecallInput<unknown, unknown>> {
  register(id: string, lane: ProjectRecallLane<Payload>): () => void
}
