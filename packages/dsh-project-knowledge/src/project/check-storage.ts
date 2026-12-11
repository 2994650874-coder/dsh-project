import { access, readFile, readdir, realpath, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

type Result = {status: 'ok' | 'issues' | 'unavailable'; issues: string[]; issueCount?: number}
type Rows<T> = Record<string, T>
type Metadata = {tables?: {bases?: Rows<{id: string}>; documents?: Rows<{
  id: string
  baseId: string
  title: string
  chunkCount: number
  rawFilePath?: string
  incomplete?: boolean
}>}}

const unavailable = (message: string): Result => ({status: 'unavailable', issues: [message]})

async function ifPresent<T>(operation: Promise<T>): Promise<T | undefined> {
  try {
    return await operation
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

async function fileStamp(path: string): Promise<string> {
  const info = await ifPresent(stat(path, {bigint: true}))
  return info === undefined ? '' : [info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/')
}

function isWithin(parent: string, child: string): boolean {
  const path = relative(parent, child)
  return path !== '' && path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
}

/** Observe persisted project knowledge without opening the engine or triggering recovery. */
export async function checkProjectStorage(
  paths: {metadata: string; chunkStore: string; rawDir: string},
  isBusy: () => boolean,
): Promise<Result> {
  const retry = () => unavailable('项目数据正在变动，请稍后重新检查。')
  if (isBusy()) return retry()

  const {metadata, chunkStore, rawDir} = paths
  const stamp = () => Promise.all([metadata, chunkStore, chunkStore + '-wal'].map(fileStamp))
  const issues: string[] = []
  let issueCount = 0
  const report = (message: string) => {
    issueCount++
    if (issues.length < 20) issues.push(message)
  }

  try {
    const before = await stamp()
    const persisted = await ifPresent(readFile(metadata, 'utf8'))
    const data: Metadata = persisted === undefined ? {} : JSON.parse(persisted)
    if (persisted !== undefined && (!data?.tables || typeof data.tables !== 'object' || Array.isArray(data.tables))) {
      return unavailable('无法读取知识库登记表。')
    }
    const {bases = {}, documents: docs = {}} = data.tables ?? {}
    if (!bases || !docs || typeof bases !== 'object' || typeof docs !== 'object'
      || Array.isArray(bases) || Array.isArray(docs)) {
      return unavailable('无法读取知识库登记表。')
    }
    for (const [id, base] of Object.entries(bases)) {
      if (base?.id !== id) report('知识库登记异常（' + id + '）。')
    }

    const counts = new Map<string, number>()
    if (before[1] !== '') {
      // A plain read-only WAL connection can create sidecar files on a cold
      // database. Use an immutable view only when there is no WAL to replay.
      if (before[2] !== '' && await fileStamp(chunkStore + '-shm') === '') {
        return unavailable('索引有待恢复的日志，请打开该项目知识库后再检查。')
      }
      const cold = before[2] === ''
      const uri = pathToFileURL(chunkStore)
      if (cold) uri.searchParams.set('immutable', '1')
      const db = new DatabaseSync(cold ? uri.href : chunkStore, {readOnly: true})
      try {
        const rows = db.prepare('SELECT base_id, doc_id, count(*) AS total FROM chunk GROUP BY base_id, doc_id').iterate()
        for (const row of rows) {
          const id = String(row.doc_id)
          if (!Object.hasOwn(docs, id) || docs[id]?.baseId !== row.base_id) {
            report('索引存在无对应文档登记的记录（' + id + '）。')
          } else {
            counts.set(id, Number(row.total))
          }
        }
      } finally {
        db.close()
      }
    }

    const rawRoot = await ifPresent(realpath(rawDir))
    for (const [id, doc] of Object.entries(docs)) {
      if (!doc || doc.id !== id || !Object.hasOwn(bases, doc.baseId)) {
        report('文档登记缺少对应的知识库（' + id + '）。')
        continue
      }
      const title = '「' + (doc.title || id) + '」'
      const count = counts.get(id) ?? 0
      if (doc.incomplete) {
        report(title + '的索引尚未完成。')
      } else if (doc.chunkCount !== count) {
        report(title + '登记 ' + doc.chunkCount + ' 个索引片段，实际为 ' + count + ' 个。')
      }
      if (doc.rawFilePath === undefined) continue
      if (typeof doc.rawFilePath !== 'string' || isAbsolute(doc.rawFilePath)) {
        report(title + '的原文件路径异常。')
        continue
      }
      const source = resolve(rawDir, doc.rawFilePath)
      if (!isWithin(rawDir, source)) {
        report(title + '的原文件路径异常。')
        continue
      }
      const actual = await ifPresent(realpath(source))
      if (!rawRoot || !actual) {
        report(title + '的原文件缺失。')
      } else if (!isWithin(rawRoot, actual) || !(await ifPresent(stat(actual)))?.isFile()) {
        report(title + '的原文件路径异常。')
      } else if (!await ifPresent(access(actual, constants.R_OK).then(() => true))) {
        report(title + '的原文件缺失。')
      }
    }
    const after = await stamp()
    if (isBusy() || before.some((value, index) => value !== after[index])) return retry()
    return {status: issueCount === 0 ? 'ok' : 'issues', issues, issueCount}
  } catch {
    if (isBusy()) return retry()
    return unavailable('无法读取知识库登记、索引或原文件。')
  }
}

const projectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export async function findUnregisteredProjectStorage(
  root: string,
  metadataRoot: string,
  registered: () => string[],
): Promise<Array<{id: string; name: string} & Result>> {
  const report = new Map<string, string[]>()
  const add = (id: string, issue: string) => report.set(id, [...(report.get(id) ?? []), issue])
  const known = new Set(registered())
  try {
    const dirs = await ifPresent(readdir(root, {withFileTypes: true})) ?? []
    for (const entry of dirs) {
      const id = entry.name
      if (!entry.isDirectory() || !projectIdPattern.test(id) || known.has(id)) continue
      const dir = join(root, id, 'knowledge')
      const files = await ifPresent(readdir(dir)) ?? []
      const raw = files.includes('knowledge-raw') && (await ifPresent(readdir(join(dir, 'knowledge-raw'))) ?? []).length > 0
      if (raw || files.some(file => file === 'knowledge-chunks.sqlite' || file === 'knowledge-chunks.sqlite-wal')) {
        add(id, '项目登记已不存在，仍有知识库索引或原文件存储。')
      }
    }

    const files = await ifPresent(readdir(metadataRoot, {withFileTypes: true})) ?? []
    for (const file of files) {
      if (!file.isFile() || !file.name.startsWith('knowledge_project_') || !file.name.endsWith('.json')) continue
      const id = file.name.slice('knowledge_project_'.length, -'.json'.length).replaceAll('_', '-')
      if (!projectIdPattern.test(id) || known.has(id)) continue
      const content = await ifPresent(readFile(join(metadataRoot, file.name), 'utf8'))
      if (content === undefined) continue
      try {
        const {tables}: Metadata = JSON.parse(content)
        if (!tables || Object.keys(tables.bases ?? {}).length || Object.keys(tables.documents ?? {}).length) {
          add(id, '项目登记已不存在，仍有知识库登记。')
        }
      } catch {
        add(id, '项目登记已不存在，仍有无法读取的知识库登记。')
      }
    }
  } catch {
    return [{id: 'project-residue', name: '未登记的项目存储', ...unavailable('无法完成未登记存储的检查。')}]
  }
  const current = new Set(registered())
  return [...report].filter(([id]) => !current.has(id)).map(([id, issues]) => ({
    id, name: '未登记项目（' + id + '）', status: 'issues', issues, issueCount: issues.length,
  }))
}
