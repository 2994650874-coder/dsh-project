// Memory also supports the legacy per-engine routes through the core runtime.
let runtimePath
try {
  runtimePath = import.meta.resolve('@local/dsh-project-core/model-runtime')
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND' && error?.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error
  runtimePath = new URL('../../dsh-project-core/src/models/recall.js', import.meta.url).href
}
export const { createModelRuntime, embedBatch, embedQuery, embeddingProfile,
  normalize, registeredProviders } = await import(runtimePath)
