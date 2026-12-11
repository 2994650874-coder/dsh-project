/** Isolates native allocation failures from transient worker recovery. */
export function isEmbeddingOutOfMemory(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /out[ -]?of[ -]?memory|allocation failed|failed to allocate|bad_alloc/i.test(message)
}
