import { randomUUID } from 'node:crypto'
import { cp, lstat, mkdir, realpath, rename, rm } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { expandHomePath, localModelCacheDir } from './embed.js'
import { listLocalModels, mergeLocalModelRegistryAt } from './localModels.js'

function below(parent: string, child: string): boolean {
  const sub = relative(parent, child)
  return sub !== '' && sub !== '..' && !sub.startsWith('..' + sep) && !isAbsolute(sub)
}

export async function prepareLocalModelCacheDirectory(path?: string): Promise<{ path: string }> {
  const target = path?.trim() ? resolve(expandHomePath(path.trim())) : localModelCacheDir()
  await mkdir(target, { recursive: true })
  return { path: await realpath(target) }
}

/** Copy only registered model directories. The old cache remains a recovery source. */
export async function copyLocalModelCache(targetPath: string): Promise<{ copied: number; skipped: number; from: string; to: string }> {
  const from = await realpath(localModelCacheDir()).catch(() => localModelCacheDir())
  const { path: to } = await prepareLocalModelCacheDirectory(targetPath)
  if (relative(from, to) === '') return { copied: 0, skipped: 0, from, to }
  if (below(from, to) || below(to, from)) throw new Error('请选择与原缓存目录不重叠的位置')

  let copied = 0
  let skipped = 0
  for (const { id } of await listLocalModels()) {
    const source = join(from, id)
    const info = await lstat(source).catch(() => undefined)
    if (info?.isDirectory() !== true || !below(from, await realpath(source))) continue
    const destination = join(to, id)
    if (await lstat(destination).then(() => true).catch(() => false)) {
      skipped++
      continue
    }
    const parent = dirname(destination)
    await mkdir(parent, { recursive: true })
    const resolvedParent = await realpath(parent)
    if (resolvedParent !== to && !below(to, resolvedParent)) throw new Error('目标模型目录指向缓存外部')
    const staging = join(resolvedParent, '.dsh-copy-' + randomUUID())
    try {
      await cp(source, staging, { recursive: true, force: false, errorOnExist: true })
      await rename(staging, destination)
      copied++
    } finally {
      // Only this invocation's temporary copy can be removed here.
      await rm(staging, { recursive: true, force: true })
    }
  }
  await mergeLocalModelRegistryAt(to)
  return { copied, skipped, from, to }
}
