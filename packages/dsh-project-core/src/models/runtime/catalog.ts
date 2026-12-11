import { LOCAL_MODELS } from './localModels.js'

export const MODEL_SUGGESTIONS = {
  embedding: [
    'text-embedding-3-small',
    'text-embedding-3-large',
    'text-embedding-ada-002',
    'bge-m3',
    'bge-large-zh-v1.5',
    'bge-small-zh-v1.5',
    'nomic-embed-text',
    'mxbai-embed-large',
    'snowflake-arctic-embed2',
  ],
  // Local models mirror the shipped registry (localModels.ts) — every entry is
  // a real, downloadable transformers.js ONNX repo with a known pooling rule.
  local: LOCAL_MODELS.filter(model => model.kind === 'embedding').map(model => model.id),
  rerank: [
    'jina-reranker-v2-base-multilingual',
    'BAAI/bge-reranker-v2-m3',
    'bge-reranker-base',
    'bce-reranker-base_v1',
    // Local cross-encoder: download it in Settings → Local Models, then use
    // the `local:` prefix (e.g. `local:Xenova/bge-reranker-base`).
    'local:Xenova/bge-reranker-base',
  ],
  // Ollama registry recommendations (embedding + vision), mirroring the local
  // model registry posture: real, downloadable model names for the Ollama API.
  ollamaEmbedding: [
    'nomic-embed-text',
    'bge-m3',
    'qwen3-embedding:0.6b',
    'mxbai-embed-large',
    'snowflake-arctic-embed',
  ],
  ollamaVision: [
    'llava',
    'qwen2.5vl:7b',
    'llama3.2-vision:11b',
    'minicpm-v:8b',
  ],
} as const
