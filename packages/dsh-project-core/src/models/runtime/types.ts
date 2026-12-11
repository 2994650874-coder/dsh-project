export type EmbeddingProvider = 'openai' | 'ollama' | 'local' | 'none'

export type RerankErrorCode =
  | 'model_not_downloaded'
  | 'model_checking'
  | 'model_unhealthy'
  | 'unsupported_model'
  | 'timeout'
  | 'invalid_response'
  | 'runtime_error'
  | 'process_crash'
  | 'circuit_open'
  | 'busy'
  | 'provider_error'

export interface RerankErrorDetail {
  readonly code: RerankErrorCode
  readonly message: string
  readonly retryable: boolean
  readonly action?: 'download_model' | 'run_self_test' | 'check_config' | 'retry_later'
}

