import { rename, stat } from 'node:fs/promises'
import { StorageUnavailableError } from '../knowledge/store.js'

/** Restore an interrupted directory check before opening or removing the store. */
export async function restoreProjectStoreAfterDeleteCheck(storeDir: string): Promise<void> {
  const checkedDir = `${storeDir}.dsh-delete-check`
  try {
    await stat(checkedDir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  try {
    await stat(storeDir)
    throw new StorageUnavailableError('both active and staged project knowledge directories exist')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  await rename(checkedDir, storeDir)
}

/** On Windows, an open file that denies delete sharing blocks this directory move. */
export async function checkProjectStoreCanBeRemoved(storeDir: string): Promise<void> {
  await restoreProjectStoreAfterDeleteCheck(storeDir)
  try {
    await rename(storeDir, `${storeDir}.dsh-delete-check`)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  await restoreProjectStoreAfterDeleteCheck(storeDir)
}
