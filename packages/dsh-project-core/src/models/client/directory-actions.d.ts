/** Optional directory capabilities normalized across DSH client versions. */
export interface DirectoryActions {
  pickDirectory?: () => Promise<string | null>
  openPath?: (path: string) => Promise<void>
  canOpenPath?: () => Promise<boolean>
}

interface DirectoryServices {
  nativePicker?: unknown
  uiWorkspace?: unknown
  remote?: unknown
  workspaces?: unknown
}

export function createDirectoryActions(services: DirectoryServices | (() => DirectoryServices)): DirectoryActions
