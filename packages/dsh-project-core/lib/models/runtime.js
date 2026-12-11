// src/models/runtime/embed.ts
import { createHash } from "node:crypto";

// src/models/runtime/local-model-runtime.ts
var LOCAL_MODEL_RUNTIME = Object.freeze({
  transformers: "4.3.1",
  onnxruntime: "1.30.0"
});

// src/models/runtime/embed.ts
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";

// src/models/runtime/net.ts
import { createRequire } from "node:module";
var load = createRequire(import.meta.url);
var proxyApplied = false;
function applyGlobalProxy() {
  if (proxyApplied) return;
  proxyApplied = true;
  const proxy = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
  if (proxy === void 0 || proxy.trim() === "") return;
  try {
    const { EnvHttpProxyAgent, setGlobalDispatcher } = load("undici");
    setGlobalDispatcher(new EnvHttpProxyAgent());
  } catch {
  }
}
async function httpFetch(url, options = {}) {
  const { method, headers, body, redirect, signal } = options;
  const timeoutMs = positiveDuration(options.timeoutMs, 3e4);
  const retries = nonNegativeInteger(options.retries, 1);
  const deadlineAt = options.deadlineAt !== void 0 && Number.isFinite(options.deadlineAt) ? options.deadlineAt : void 0;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    throwIfExternallyAborted(signal);
    const remainingMs = deadlineAt !== void 0 ? Math.ceil(deadlineAt - Date.now()) : timeoutMs;
    if (remainingMs <= 0) {
      lastError = new DOMException("The operation timed out", "TimeoutError");
      break;
    }
    const attemptTimeoutMs = Math.max(1, Math.min(timeoutMs, remainingMs));
    try {
      return await fetch(url, {
        method,
        headers,
        body,
        signal: signal !== void 0 ? AbortSignal.any([signal, AbortSignal.timeout(attemptTimeoutMs)]) : AbortSignal.timeout(attemptTimeoutMs),
        ...redirect !== void 0 ? { redirect } : {}
      });
    } catch (error) {
      throwIfExternallyAborted(signal);
      lastError = error;
    }
  }
  throw new Error(`network request failed: ${describeNetworkError(lastError)}`);
}
function positiveDuration(value, fallback) {
  if (value === void 0 || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(1, Math.trunc(value));
}
function nonNegativeInteger(value, fallback) {
  if (value === void 0 || !Number.isFinite(value) || value < 0) return fallback;
  return Math.trunc(value);
}
function throwIfExternallyAborted(signal) {
  if (signal?.aborted !== true) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new DOMException("The operation was aborted", "AbortError");
}
function describeNetworkError(error) {
  if (!(error instanceof Error)) return String(error);
  const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
  const cause = error.cause;
  if (cause !== void 0) {
    const causeText = cause instanceof Error ? cause.message : String(cause);
    return timedOut ? `timeout (${causeText})` : `${error.message} (${causeText})`;
  }
  return timedOut ? "timeout" : error.message;
}
var NETWORK_HINT = "\u82E5\u65E0\u6CD5\u8BBF\u95EE huggingface.co\uFF1A\u5728\u300C\u672C\u5730\u6A21\u578B\u300D\u9875\u9762\u8BBE\u7F6E\u955C\u50CF\u7AD9\uFF08\u5982 https://hf-mirror.com\uFF09\uFF0C\u6216\u914D\u7F6E HTTP(S)_PROXY \u4EE3\u7406\u540E\u91CD\u542F\u670D\u52A1\u3002";

// src/models/runtime/embed-protocol.ts
var LOCAL_EMBED_PROTOCOL_VERSION = 1;
function isLocalEmbedResponse(value) {
  if (value === null || typeof value !== "object") return false;
  const response = value;
  return response.protocolVersion === LOCAL_EMBED_PROTOCOL_VERSION && typeof response.id === "number" && Number.isInteger(response.id) && ["download", "load", "embed", "release", "shutdown"].includes(String(response.operation)) && typeof response.ok === "boolean";
}
function isLocalEmbedProgress(value) {
  if (value === null || typeof value !== "object") return false;
  const event = value;
  return event.type === "progress" && typeof event.modelId === "string" && ["idle", "downloading", "ready", "error"].includes(String(event.status)) && typeof event.progress === "number" && typeof event.message === "string" && (event.runtimeState === void 0 || ["unloaded", "loading", "loaded", "error"].includes(event.runtimeState)) && (event.loadStartedAt === void 0 || Number.isFinite(event.loadStartedAt)) && (event.loadDurationMs === void 0 || Number.isFinite(event.loadDurationMs) && event.loadDurationMs >= 0);
}

// src/models/runtime/text-safety.js
var LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
function ensureWellFormed(text) {
  return text.replace(LONE_SURROGATE, "\uFFFD");
}

// src/models/runtime/embedding-batch.ts
function isEmbeddingOutOfMemory(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /out[ -]?of[ -]?memory|allocation failed|failed to allocate|bad_alloc/i.test(message);
}

// src/models/runtime/embed.ts
applyGlobalProxy();
var DEFAULT_LOCAL_MODEL = "onnx-community/Qwen3-Embedding-0.6B-ONNX";
var cacheDirOverride;
var hfEndpointOverride;
function setLocalModelCacheDir(dir) {
  cacheDirOverride = dir !== void 0 && dir.trim() !== "" ? resolve(expandHomePath(dir.trim())) : void 0;
}
function setHfEndpoint(url) {
  hfEndpointOverride = url !== void 0 && url.trim() !== "" ? url.trim().replace(/\/+$/, "") : void 0;
}
function getHfEndpoint() {
  return hfEndpointOverride;
}
function expandHomePath(input) {
  if (input === "~") return homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) return join(homedir(), input.slice(2));
  return input;
}
function localModelCacheDir() {
  if (cacheDirOverride !== void 0) return cacheDirOverride;
  const envHome = typeof process !== "undefined" ? process.env.DSH_HOME : void 0;
  const home = envHome !== void 0 && envHome.trim() !== "" ? resolve(expandHomePath(envHome.trim())) : join(homedir(), ".dsh");
  return join(home, "cache", "dsh-knowledge", "local-models");
}
async function embedTexts(provider, baseUrl, model, apiKey, texts, signal) {
  throwIfAborted(signal);
  if (texts.length === 0) return [];
  if (provider === "none") throw new Error('embedding provider is "none" \u2014 configure an endpoint or a local model, or keep lexical search');
  const safeTexts = texts.map(ensureWellFormed);
  if (provider === "local") {
    return await embedLocalModel(model.trim() === "" ? DEFAULT_LOCAL_MODEL : model, safeTexts, signal);
  }
  if (model.trim() === "") throw new Error("embedding model is empty");
  if (provider === "openai") {
    if (baseUrl.trim() === "") throw new Error("embedding base URL is empty");
    return embedOpenAI(baseUrl, model, apiKey, safeTexts, signal);
  }
  if (provider === "ollama") return embedOllama(baseUrl, model, apiKey, safeTexts, signal);
  throw new Error(`unknown embedding provider ${String(provider)}`);
}
function throwIfAborted(signal) {
  if (signal?.aborted !== true) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new DOMException("The operation was aborted", "AbortError");
}
async function withAbortSignal(promise, signal) {
  if (signal === void 0) return promise;
  throwIfAborted(signal);
  return await new Promise((resolve3, reject) => {
    const onAbort = () => {
      if (signal.reason instanceof Error) reject(signal.reason);
      else reject(new DOMException("The operation was aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve3(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}
function poolingFor(modelId) {
  const id = modelId.toLowerCase();
  if (id.includes("qwen3")) return "last_token";
  if (id.includes("bge") || id.includes("bce")) return "cls";
  if (id.includes("e5")) return "mean";
  if (id.includes("gte")) return "mean";
  return "mean";
}
var localModelStatus = /* @__PURE__ */ new Map();
var EMBEDDING_READY_FILE = ".dsh-embedding-ready.json";
function getLocalModelStatus(modelId) {
  return localModelStatus.get(modelId) ?? { model: modelId, status: "idle", progress: 0, message: "", runtimeState: "unloaded" };
}
function markLocalModelError(modelId, message) {
  localModelStatus.set(modelId, { ...getLocalModelStatus(modelId), status: "error", progress: 0, message, runtimeState: "error" });
}
async function isLocalModelDownloaded(modelId) {
  try {
    const modelRoot = join(localModelCacheDir(), modelId);
    const [config, onnxEntries, tokenizer] = await Promise.all([
      stat(join(modelRoot, "config.json")),
      readdir(join(modelRoot, "onnx")),
      Promise.any([
        stat(join(modelRoot, "tokenizer.json")),
        stat(join(modelRoot, "tokenizer_config.json")),
        stat(join(modelRoot, "vocab.txt")),
        stat(join(modelRoot, "spiece.model"))
      ])
    ]);
    if (config.size <= 0 || tokenizer.size <= 0) return false;
    for (const name of onnxEntries) {
      if (!name.endsWith(".onnx")) continue;
      if ((await stat(join(modelRoot, "onnx", name))).size > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}
function embeddingReadinessPath(modelId) {
  return join(localModelCacheDir(), modelId, EMBEDDING_READY_FILE);
}
async function localModelFingerprint(modelId) {
  const root = join(localModelCacheDir(), modelId);
  const files = [];
  const walk = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === EMBEDDING_READY_FILE) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) {
        const metadata = await stat(path);
        files.push({
          path: path.slice(root.length + 1).replaceAll("\\", "/"),
          size: metadata.size,
          mtimeMs: Math.trunc(metadata.mtimeMs)
        });
      }
    }
  };
  try {
    await walk(root);
    files.sort((a, b) => a.path.localeCompare(b.path));
    return createHash("sha256").update(JSON.stringify(files)).digest("hex");
  } catch {
    return void 0;
  }
}
async function getLocalEmbeddingReadiness(modelId) {
  try {
    const record = JSON.parse(await readFile(embeddingReadinessPath(modelId), "utf8"));
    const dimensions = record.dimensions;
    if (record.schemaVersion !== 1 || record.modelId !== modelId || !Number.isInteger(dimensions) || dimensions === void 0 || dimensions <= 0 || typeof record.fingerprint !== "string" || typeof record.validatedAt !== "number" || typeof record.runtime?.node !== "string" || record.runtime.transformers !== LOCAL_MODEL_RUNTIME.transformers || record.runtime.onnxruntime !== LOCAL_MODEL_RUNTIME.onnxruntime) return void 0;
    const fingerprint = await localModelFingerprint(modelId);
    return fingerprint !== void 0 && fingerprint === record.fingerprint ? record : void 0;
  } catch {
    return void 0;
  }
}
async function writeLocalEmbeddingReadiness(modelId, dimensions) {
  const fingerprint = await localModelFingerprint(modelId);
  if (fingerprint === void 0 || dimensions <= 0) return;
  const record = {
    schemaVersion: 1,
    modelId,
    fingerprint,
    dimensions,
    validatedAt: Date.now(),
    runtime: { node: process.versions.node, ...LOCAL_MODEL_RUNTIME }
  };
  const destination = embeddingReadinessPath(modelId);
  const temporary = `${destination}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temporary, `${JSON.stringify(record)}
`, "utf8");
  await rename(temporary, destination);
}
var localWorkerIdleTimeoutMs = 6e4;
var LOCAL_WORKER_REQUEST_TIMEOUT_MS = 30 * 6e4;
var LOCAL_RELEASE_ACK_TIMEOUT_MS = 3e3;
var LOCAL_PROCESS_MAX_PENDING = 16;
function setLocalWorkerIdleTimeoutMs(ms) {
  localWorkerIdleTimeoutMs = Number.isFinite(ms) && ms >= 0 ? Math.trunc(ms) : 6e4;
  clearIdleTimer();
  if (localWorkerIdleTimeoutMs > 0 && localWorker !== null) armIdleTimer();
}
var localWorker = null;
var localWorkerIdleTimer = null;
var localRequestSeq = 0;
var reArmActiveRequest;
var localActiveModelId = null;
var localPending = /* @__PURE__ */ new Map();
function localWorkerPath() {
  return fileURLToPath(new URL("./embed-process.mjs", import.meta.url));
}
function stagingCacheDir() {
  return join(localModelCacheDir(), ".staging");
}
function stagingModelPath(modelId) {
  return join(stagingCacheDir(), modelId);
}
function clearIdleTimer() {
  if (localWorkerIdleTimer !== null) {
    clearTimeout(localWorkerIdleTimer);
    localWorkerIdleTimer = null;
  }
}
function failAllPending(error) {
  for (const { reject } of localPending.values()) reject(error);
  localPending.clear();
}
function ensureLocalWorker() {
  if (localWorker !== null) return localWorker;
  const worker = fork(localWorkerPath(), [], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    // Test runners and `--input-type` cannot be forwarded to a child that
    // executes an ESM file. The process needs no debugger inheritance either.
    execArgv: process.execArgv.filter((arg) => !arg.startsWith("--input-type") && !arg.startsWith("--inspect"))
  });
  worker.unref();
  worker.on("message", (message) => {
    if (localWorker !== worker) return;
    if (isLocalEmbedProgress(message)) {
      localModelStatus.set(message.modelId, {
        ...getLocalModelStatus(message.modelId),
        model: message.modelId,
        status: message.status,
        progress: message.progress,
        message: message.message,
        ...message.runtimeState !== void 0 ? { runtimeState: message.runtimeState } : {},
        ...message.loadStartedAt !== void 0 ? { loadStartedAt: message.loadStartedAt } : {},
        ...message.loadDurationMs !== void 0 ? { loadDurationMs: message.loadDurationMs } : {}
      });
      armIdleTimer();
      reArmActiveRequest?.();
      return;
    }
    if (!isLocalEmbedResponse(message)) {
      const id = message !== null && typeof message === "object" ? message.id : void 0;
      if (typeof id !== "number") return;
      const pending2 = localPending.get(id);
      if (pending2 !== void 0) {
        localPending.delete(id);
        pending2.reject(new Error("local embedding process returned an invalid response envelope"));
        void terminateLocalWorker(new Error("local embedding process returned an invalid response envelope"));
      }
      return;
    }
    const pending = localPending.get(message.id);
    if (pending === void 0) return;
    localPending.delete(message.id);
    if (message.operation !== pending.operation) {
      pending.reject(new Error("local embedding process returned an invalid response operation"));
      void terminateLocalWorker(new Error("local embedding process returned an invalid response operation"));
      return;
    }
    if (message.ok === false) {
      const failure = new Error(`${message.error.code}: ${message.error.message}`);
      if (pending.operation === "load" || pending.operation === "embed") {
        void terminateLocalWorker(failure);
      }
      pending.reject(failure);
      return;
    }
    try {
      if (pending.operation === "embed") {
        const vectors = validateEmbeddingResponse(message, pending.expectedCount ?? 0);
        markRuntimeLoaded(pending.modelId);
        pending.resolve(vectors);
      } else {
        if (pending.operation === "load") markRuntimeLoaded(pending.modelId);
        if (pending.operation === "release") {
          localModelStatus.set(pending.modelId, { ...getLocalModelStatus(pending.modelId), runtimeState: "unloaded" });
        }
        pending.resolve(void 0);
      }
    } catch (error) {
      const invalid = error instanceof Error ? error : new Error(String(error));
      pending.reject(invalid);
      void terminateLocalWorker(invalid);
    }
  });
  const onWorkerFailure = (error) => {
    if (localWorker !== worker) return;
    resetRuntimeStates(error);
    failAllPending(error);
    localWorker = null;
    clearIdleTimer();
  };
  worker.on("error", (error) => onWorkerFailure(error instanceof Error ? error : new Error(String(error))));
  worker.on("exit", (code, signal) => onWorkerFailure(new Error(`local embedding process exited (${code ?? "null"}${signal === null ? "" : `, ${signal}`})`)));
  localWorker = worker;
  return worker;
}
function validateEmbeddingResponse(response, expectedCount) {
  const vectors = response.ok === true ? response.vectors : void 0;
  if (!Array.isArray(vectors) || vectors.length !== expectedCount) {
    throw new Error("local embedding process returned an invalid vector count");
  }
  let dimension;
  for (const vector of vectors) {
    if (!Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))) {
      throw new Error("local embedding process returned an invalid vector");
    }
    if (dimension === void 0) dimension = vector.length;
    else if (vector.length !== dimension) throw new Error("local embedding process returned inconsistent vector dimensions");
  }
  return vectors;
}
function markRuntimeLoaded(modelId) {
  const current = getLocalModelStatus(modelId);
  localModelStatus.set(modelId, {
    ...current,
    status: "ready",
    progress: 100,
    message: "",
    runtimeState: "loaded",
    loadDurationMs: current.runtimeState === "loading" && current.loadStartedAt !== void 0 ? Date.now() - current.loadStartedAt : current.loadDurationMs
  });
}
function resetRuntimeStates(error) {
  for (const [id, state] of localModelStatus) {
    if (state.runtimeState !== void 0 && state.runtimeState !== "unloaded") {
      localModelStatus.set(id, {
        ...state,
        runtimeState: error === void 0 ? "unloaded" : "error",
        ...error !== void 0 ? { message: error.message } : {}
      });
    }
  }
}
function armIdleTimer() {
  clearIdleTimer();
  if (localWorkerIdleTimeoutMs <= 0) return;
  localWorkerIdleTimer = setTimeout(() => {
    localWorkerIdleTimer = null;
    if (localPending.size > 0) {
      armIdleTimer();
      return;
    }
    if (localWorker === null || localActiveModelId === null) return;
    void callWorker("release", { modelId: localActiveModelId }).catch(() => {
    });
  }, localWorkerIdleTimeoutMs);
  localWorkerIdleTimer.unref?.();
}
function postToWorker(message) {
  const worker = ensureLocalWorker();
  armIdleTimer();
  if (worker.connected !== true || worker.send(message) !== true) {
    throw new Error("local embedding process is not available");
  }
}
function callWorker(operation, payload) {
  return new Promise((resolve3, reject) => {
    if (localPending.size >= LOCAL_PROCESS_MAX_PENDING) {
      reject(new Error("local embedding process is busy"));
      return;
    }
    const id = ++localRequestSeq;
    const progressAware = operation === "download" || operation === "load";
    let requestTimer;
    const armRequestTimer = () => {
      requestTimer = setTimeout(() => {
        localPending.delete(id);
        void terminateLocalWorker(new Error("local embedding process timed out"));
        reject(new Error("local embedding process timed out"));
      }, LOCAL_WORKER_REQUEST_TIMEOUT_MS);
    };
    const clearRequestTimer = () => {
      clearTimeout(requestTimer);
      if (progressAware && reArmActiveRequest === armRequestTimer) reArmActiveRequest = void 0;
    };
    if (progressAware) reArmActiveRequest = armRequestTimer;
    armRequestTimer();
    localPending.set(id, {
      operation,
      modelId: payload.modelId,
      expectedCount: payload.texts?.length,
      resolve: (value) => {
        clearRequestTimer();
        resolve3(value);
      },
      reject: (error) => {
        clearRequestTimer();
        reject(error);
      }
    });
    const current = getLocalModelStatus(payload.modelId);
    if ((operation === "embed" || operation === "load") && current.runtimeState !== "loaded" && current.runtimeState !== "loading") {
      localModelStatus.set(payload.modelId, { ...current, runtimeState: "loading", loadStartedAt: Date.now(), message: "" });
    }
    localActiveModelId = payload.modelId;
    try {
      postToWorker({
        protocolVersion: LOCAL_EMBED_PROTOCOL_VERSION,
        id,
        operation,
        modelId: payload.modelId,
        cacheDir: payload.cacheDir ?? localModelCacheDir(),
        hfEndpoint: hfEndpointOverride ?? (typeof process !== "undefined" && process.env.HF_ENDPOINT !== void 0 ? process.env.HF_ENDPOINT : void 0),
        texts: payload.texts,
        pooling: payload.pooling
      });
    } catch (error) {
      localPending.delete(id);
      clearRequestTimer();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
async function embedLocal(modelId, texts, cacheDir) {
  try {
    const vectors = await callWorker("embed", { modelId, texts: [...texts], pooling: poolingFor(modelId), cacheDir });
    if (cacheDir === localModelCacheDir()) void writeLocalEmbeddingReadiness(modelId, vectors[0]?.length ?? 0).catch(() => {
    });
    return vectors;
  } catch (error) {
    if (!isRecoverableLocalProcessError(error)) throw error;
    const vectors = await callWorker("embed", { modelId, texts: [...texts], pooling: poolingFor(modelId), cacheDir });
    if (cacheDir === localModelCacheDir()) void writeLocalEmbeddingReadiness(modelId, vectors[0]?.length ?? 0).catch(() => {
    });
    return vectors;
  }
}
async function embedLocalModel(modelId, texts, signal, cacheDir = localModelCacheDir()) {
  throwIfAborted(signal);
  if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)?$/.test(modelId) || modelId.includes("..")) {
    throw new Error("\u672C\u5730\u6A21\u578B\u540D\u79F0\u65E0\u6548");
  }
  if (!await isDownloadedAt(join(cacheDir, modelId))) throw new Error("\u672C\u5730\u5D4C\u5165\u6A21\u578B\u5C1A\u672A\u4E0B\u8F7D");
  throwIfAborted(signal);
  return await withAbortSignal(embedLocal(modelId, texts.map(ensureWellFormed), cacheDir), signal);
}
async function loadLocalModel(modelId) {
  if (await isLocalModelDownloaded(modelId)) {
    await callWorker("load", { modelId });
    const probe2 = await callWorker("embed", { modelId, texts: ["dsh local embedding readiness probe"], pooling: poolingFor(modelId) });
    await writeLocalEmbeddingReadiness(modelId, probe2[0]?.length ?? 0);
    return;
  }
  const staging = stagingCacheDir();
  localModelStatus.set(modelId, { model: modelId, status: "downloading", progress: 0, message: "" });
  await callWorker("download", { modelId, cacheDir: staging });
  if (!await isDownloadedAt(stagingModelPath(modelId))) {
    throw new Error("local embedding process completed without a valid model cache");
  }
  await callWorker("release", { modelId, cacheDir: staging });
  const finalPath = join(localModelCacheDir(), modelId);
  await mkdir(dirname(finalPath), { recursive: true });
  await rm(finalPath, { recursive: true, force: true });
  await rename(stagingModelPath(modelId), finalPath);
  await callWorker("load", { modelId });
  const probe = await callWorker("embed", { modelId, texts: ["dsh local embedding readiness probe"], pooling: poolingFor(modelId) });
  await writeLocalEmbeddingReadiness(modelId, probe[0]?.length ?? 0);
}
async function isDownloadedAt(modelRoot) {
  try {
    const [config, onnxEntries, tokenizer] = await Promise.all([
      stat(join(modelRoot, "config.json")),
      readdir(join(modelRoot, "onnx")),
      Promise.any([
        stat(join(modelRoot, "tokenizer.json")),
        stat(join(modelRoot, "tokenizer_config.json")),
        stat(join(modelRoot, "vocab.txt")),
        stat(join(modelRoot, "spiece.model"))
      ])
    ]);
    if (config.size <= 0 || tokenizer.size <= 0) return false;
    for (const name of onnxEntries) {
      if (name.endsWith(".onnx") && (await stat(join(modelRoot, "onnx", name))).size > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}
async function cancelLocalModel(modelId) {
  if (localModelStatus.get(modelId)?.status !== "downloading") return;
  await terminateLocalWorker(new Error("local embedding download cancelled"));
  localModelStatus.set(modelId, { model: modelId, status: "idle", progress: 0, message: "" });
  await rm(join(localModelCacheDir(), ".staging", modelId), { recursive: true, force: true }).catch(() => {
  });
}
async function removeLocalModel(modelId) {
  if (localModelStatus.get(modelId)?.status === "downloading") {
    throw new Error("\u6A21\u578B\u6B63\u5728\u4E0B\u8F7D\uFF0C\u5B8C\u6210\u540E\u624D\u80FD\u5220\u9664");
  }
  await withTimeout(callWorker("release", { modelId }), LOCAL_RELEASE_ACK_TIMEOUT_MS).catch(() => {
  });
  localModelStatus.delete(modelId);
  await rm(join(localModelCacheDir(), modelId), { recursive: true, force: true });
}
async function terminateLocalWorker(error) {
  const worker = localWorker;
  resetRuntimeStates(error);
  localWorker = null;
  localActiveModelId = null;
  clearIdleTimer();
  failAllPending(error);
  if (worker === null) return;
  const processToStop = worker;
  await new Promise((resolve3) => {
    const timer = setTimeout(done, LOCAL_RELEASE_ACK_TIMEOUT_MS);
    function done() {
      clearTimeout(timer);
      processToStop.removeListener("exit", done);
      resolve3();
    }
    processToStop.once("exit", done);
    try {
      processToStop.kill("SIGTERM");
    } catch {
      done();
    }
  });
}
function isRecoverableLocalProcessError(error) {
  if (isEmbeddingOutOfMemory(error)) return false;
  const message = error instanceof Error ? error.message : String(error);
  return /process (?:exited|timed out|is not available)|process_crash|runtime_error/i.test(message);
}
function withTimeout(promise, timeoutMs) {
  return new Promise((resolve3, reject) => {
    const timer = setTimeout(() => reject(new Error("local embedding operation timed out")), timeoutMs);
    timer.unref?.();
    promise.then((value) => {
      clearTimeout(timer);
      resolve3(value);
    }, (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}
async function disposeLocalModelWorker() {
  clearIdleTimer();
  const worker = localWorker;
  if (worker === null) {
    resetRuntimeStates();
    return;
  }
  await withTimeout(callWorker("shutdown", { modelId: localActiveModelId ?? "" }), LOCAL_RELEASE_ACK_TIMEOUT_MS).catch(() => {
  });
  if (localWorker === worker) await terminateLocalWorker(new Error("local embedding process disposed"));
  resetRuntimeStates();
}
function hasActiveLocalModelDownload() {
  for (const status of localModelStatus.values()) {
    if (status.status === "downloading") return true;
  }
  return false;
}
async function embedOpenAI(baseUrl, model, apiKey, texts, signal) {
  const url = `${trimBase(baseUrl)}/embeddings`;
  const response = await httpFetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...apiKey ? { authorization: `Bearer ${apiKey}` } : {}
    },
    body: JSON.stringify({ model, input: texts }),
    timeoutMs: 6e4,
    ...signal !== void 0 ? { signal } : {}
  });
  if (!response.ok) {
    throw new Error(`embedding request failed: HTTP ${response.status} ${await response.text()}`);
  }
  const json = await response.json();
  const data = json?.data;
  if (!Array.isArray(data) || data.length !== texts.length) {
    throw new Error("embedding response did not return one vector per input");
  }
  if (!data.some((entry) => entry?.index !== void 0)) {
    return normalizeProviderVectors(data.map((entry) => entry?.embedding), texts.length);
  }
  const ordered = Array(texts.length).fill(void 0);
  const seen = /* @__PURE__ */ new Set();
  for (const entry of data) {
    const index = entry?.index;
    if (index === void 0 || !Number.isInteger(index) || index < 0 || index >= texts.length || seen.has(index)) {
      throw new Error("embedding response returned an invalid input index");
    }
    ordered[index] = entry?.embedding;
    seen.add(index);
  }
  return normalizeProviderVectors(ordered, texts.length);
}
async function embedOllama(baseUrl, model, _apiKey, texts, signal) {
  const base = trimBase(baseUrl.trim() === "" ? "http://127.0.0.1:11434" : baseUrl);
  const response = await httpFetch(`${base}/api/embed`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, input: texts }),
    timeoutMs: 6e4,
    ...signal !== void 0 ? { signal } : {}
  });
  if (response.ok) {
    const json = await response.json();
    if (json.embeddings?.length === texts.length) return normalizeProviderVectors(json.embeddings, texts.length);
  }
  const vectors = [];
  for (const text of texts) {
    const legacy = await httpFetch(`${base}/api/embeddings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, prompt: text }),
      timeoutMs: 6e4,
      ...signal !== void 0 ? { signal } : {}
    });
    if (!legacy.ok) throw new Error(`ollama embedding failed: HTTP ${legacy.status} ${await legacy.text()}`);
    const json = await legacy.json();
    if (json.embedding === void 0 || json.embedding.length === 0) {
      throw new Error("ollama embedding response missing a vector");
    }
    vectors.push(json.embedding);
  }
  return normalizeProviderVectors(vectors, texts.length);
}
function normalizeProviderVectors(vectors, expectedCount) {
  if (vectors.length !== expectedCount || !vectors.every((vector) => Array.isArray(vector) && vector.length > 0 && vector.every((value) => typeof value === "number" && Number.isFinite(value)))) {
    throw new Error("embedding response did not return one finite vector per input");
  }
  return vectors.map(normalize);
}
function normalize(vector) {
  let sum = 0;
  for (const value of vector) sum += value * value;
  const length = Math.sqrt(sum);
  if (length === 0) return vector;
  return vector.map((value) => value / length);
}
function trimBase(baseUrl) {
  return baseUrl.replace(/\/+$/, "");
}

// src/models/runtime/localModels.ts
import { createHash as createHash2 } from "node:crypto";
import { mkdir as mkdir2, readdir as readdir2, readFile as readFile2, rename as rename2, rm as rm2, stat as stat2, writeFile as writeFile2 } from "node:fs/promises";
import { basename, dirname as dirname2, join as join2, relative } from "node:path";

// src/models/runtime/local-rerank.ts
import { fork as fork2 } from "node:child_process";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/models/runtime/rerank-protocol.ts
var LOCAL_RERANK_PROTOCOL_VERSION = 1;
function isProgressEvent(value) {
  if (value === null || typeof value !== "object") return false;
  const event = value;
  return event.protocolVersion === LOCAL_RERANK_PROTOCOL_VERSION && event.event === "progress" && typeof event.modelId === "string" && typeof event.status === "string" && typeof event.progress === "number" && typeof event.message === "string";
}
function isResponseEnvelope(value) {
  if (value === null || typeof value !== "object") return false;
  const response = value;
  return response.protocolVersion === LOCAL_RERANK_PROTOCOL_VERSION && typeof response.id === "number" && typeof response.operation === "string" && typeof response.ok === "boolean";
}

// src/models/runtime/local-rerank.ts
var LocalRerankError = class extends Error {
  constructor(code, message, retryable) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.name = "LocalRerankError";
  }
};
var MAX_QUEUE_SIZE = 16;
var CIRCUIT_FAILURE_LIMIT = 3;
var CIRCUIT_COOLDOWN_MS = 5 * 6e4;
var circuits = /* @__PURE__ */ new Map();
var rerankIdleTimeoutMs = 6e4;
var child = null;
var active = null;
var queue = [];
var requestSequence = 0;
var idleTimer = null;
var childModelId;
var childGeneration = 0;
var progressListener;
var childGoneListener;
var childWarm = false;
function localRerankChildIsWarm() {
  return child !== null && childWarm;
}
function notifyChildGone() {
  const modelId = childModelId;
  childModelId = void 0;
  if (modelId !== void 0) childGoneListener?.(modelId);
}
function abortError(signal) {
  return signal.reason instanceof Error ? signal.reason : new DOMException("The operation was aborted", "AbortError");
}
function processPath() {
  return fileURLToPath2(new URL("./rerank-process.mjs", import.meta.url));
}
function clearIdleTimer2() {
  if (idleTimer !== null) clearTimeout(idleTimer);
  idleTimer = null;
}
function armIdleTimer2() {
  clearIdleTimer2();
  if (rerankIdleTimeoutMs <= 0 || active !== null || queue.length > 0 || child === null) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    terminateChild();
  }, rerankIdleTimeoutMs);
  idleTimer.unref?.();
}
function normalizeChildError(response) {
  const supported = ["invalid_response", "runtime_error"];
  const code = supported.includes(response.error.code) ? response.error.code : "runtime_error";
  return new LocalRerankError(code, response.error.message, response.error.retryable);
}
function validateSuccess(entry, response) {
  if (response.operation !== entry.operation) {
    throw new LocalRerankError("invalid_response", `local rerank response operation mismatch: expected ${entry.operation}, received ${response.operation}`, false);
  }
  if (response.operation === "rerank") {
    if (!Array.isArray(response.scores) || response.scores.some((score) => typeof score !== "number" || !Number.isFinite(score))) {
      throw new LocalRerankError("invalid_response", "local rerank response contained invalid scores", false);
    }
    const expected = entry.request.operation === "rerank" ? entry.request.texts.length : -1;
    if (response.scores.length !== expected) {
      throw new LocalRerankError("invalid_response", `local rerank score count mismatch: expected ${expected}, received ${response.scores.length}`, false);
    }
    return response.scores;
  }
  if (response.operation === "self_test") {
    const health = response.health;
    if (health?.healthy !== true || !Number.isFinite(health.latencyMs) || !Array.isArray(health.scores) || health.scores.length !== 2 || health.scores.some((score) => !Number.isFinite(score))) {
      throw new LocalRerankError("invalid_response", "local rerank self-test returned an invalid health report", false);
    }
    return health;
  }
  return void 0;
}
function finishActive(error, value) {
  const entry = active;
  if (entry === null) return;
  active = null;
  entry.cleanup();
  if (error !== void 0) entry.reject(error);
  else entry.resolve(value);
  queueMicrotask(pump);
}
function onMessage(message, generation) {
  if (generation !== childGeneration) return;
  if (isProgressEvent(message)) {
    progressListener?.(message);
    return;
  }
  const entry = active;
  if (entry === null) return;
  if (!isResponseEnvelope(message)) {
    finishActive(new LocalRerankError("invalid_response", "local rerank process returned an invalid response envelope", false));
    terminateChild();
    return;
  }
  if (message.id !== entry.id) return;
  if (message.ok === false) {
    finishActive(normalizeChildError(message));
    return;
  }
  try {
    const value = validateSuccess(entry, message);
    if (entry.request.operation === "rerank") childWarm = true;
    finishActive(void 0, value);
  } catch (error) {
    finishActive(error instanceof Error ? error : new Error(String(error)));
    terminateChild();
  }
}
function spawnChild() {
  if (child !== null) return child;
  childWarm = false;
  const generation = ++childGeneration;
  const spawned = fork2(processPath(), [], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    // Host-only eval/test/debug flags can make a file-based fork fail or make
    // every rerank child fight for the same inspector port.
    execArgv: process.execArgv.filter((argument) => argument !== "--test" && !argument.startsWith("--input-type") && !argument.startsWith("--inspect"))
  });
  spawned.on("message", (message) => onMessage(message, generation));
  spawned.unref();
  spawned.on("error", (error) => {
    if (child !== spawned) return;
    child = null;
    childWarm = false;
    notifyChildGone();
    finishActive(new LocalRerankError("process_crash", `local rerank process failed: ${error.message}`, true));
  });
  spawned.on("exit", (code, signal) => {
    if (child !== spawned) return;
    child = null;
    childWarm = false;
    clearIdleTimer2();
    notifyChildGone();
    if (active !== null) {
      finishActive(new LocalRerankError("process_crash", `local rerank process exited (${signal ?? code ?? "unknown"})`, true));
    }
  });
  child = spawned;
  return spawned;
}
function terminateChild() {
  clearIdleTimer2();
  const running = child;
  child = null;
  childWarm = false;
  childGeneration += 1;
  if (running === null) {
    notifyChildGone();
    return;
  }
  running.removeAllListeners("message");
  running.kill("SIGKILL");
  notifyChildGone();
}
function pump() {
  if (active !== null) return;
  while (queue.length > 0) {
    const next = queue.shift();
    if (Date.now() >= next.deadline) {
      next.cleanup();
      next.reject(new LocalRerankError("timeout", "local rerank request timed out while queued", true));
      continue;
    }
    active = next;
    childModelId = next.modelId;
    clearIdleTimer2();
    try {
      spawnChild().send(next.request);
    } catch (error) {
      finishActive(new LocalRerankError("process_crash", error instanceof Error ? error.message : String(error), true));
      terminateChild();
    }
    return;
  }
  armIdleTimer2();
}
function callProcess(operation, modelId, cacheDir, hfEndpoint, timeoutMs, input, signal) {
  if (signal?.aborted === true) return Promise.reject(abortError(signal));
  if ((active === null ? 0 : 1) + queue.length >= MAX_QUEUE_SIZE) {
    return Promise.reject(new LocalRerankError("busy", "local rerank queue is full", true));
  }
  const id = ++requestSequence;
  const base = { protocolVersion: LOCAL_RERANK_PROTOCOL_VERSION, id, operation, modelId, cacheDir, hfEndpoint };
  const request = operation === "rerank" ? { ...base, operation, query: input?.query ?? "", texts: input?.texts ?? [] } : { ...base, operation };
  return new Promise((resolve3, reject) => {
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    let entry = {};
    const cleanup = () => {
      clearTimeout(entry.timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const settleResolve = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve3(value);
    };
    const settleReject = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => {
      const error = abortError(signal);
      if (active === entry) {
        active = null;
        entry.reject(error);
        terminateChild();
        queueMicrotask(pump);
        return;
      }
      const index = queue.indexOf(entry);
      if (index >= 0) queue.splice(index, 1);
      entry.reject(error);
    };
    const timer = setTimeout(() => {
      if (active === entry) {
        active = null;
        entry.reject(new LocalRerankError("timeout", "local rerank inference timed out", true));
        terminateChild();
        queueMicrotask(pump);
        return;
      }
      const index = queue.indexOf(entry);
      if (index >= 0) queue.splice(index, 1);
      entry.reject(new LocalRerankError("timeout", "local rerank request timed out while queued", true));
    }, timeoutMs);
    entry = { id, operation, modelId, request, deadline, timer, cleanup, resolve: settleResolve, reject: settleReject };
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted === true) {
      onAbort();
      return;
    }
    queue.push(entry);
    pump();
  });
}
function circuitFor(modelId) {
  const existing = circuits.get(modelId);
  if (existing !== void 0) return existing;
  const created = { failures: 0, openUntil: 0, halfOpenProbe: false };
  circuits.set(modelId, created);
  return created;
}
function enterCircuit(modelId) {
  const state = circuitFor(modelId);
  const now = Date.now();
  if (state.openUntil > now) throw new LocalRerankError("circuit_open", "local rerank is temporarily disabled after repeated failures", true);
  if (state.openUntil > 0) {
    if (state.halfOpenProbe) throw new LocalRerankError("circuit_open", "local rerank recovery probe is already running", true);
    state.halfOpenProbe = true;
  }
}
function circuitSuccess(modelId) {
  circuits.set(modelId, { failures: 0, openUntil: 0, halfOpenProbe: false });
}
function circuitFailure(modelId, error) {
  const state = circuitFor(modelId);
  state.halfOpenProbe = false;
  if (!(error instanceof LocalRerankError) || !["timeout", "process_crash", "runtime_error", "invalid_response"].includes(error.code)) return;
  state.failures += 1;
  if (state.failures >= CIRCUIT_FAILURE_LIMIT) state.openUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
}
function setLocalRerankIdleTimeoutMs(ms) {
  rerankIdleTimeoutMs = Number.isFinite(ms) && ms >= 0 ? Math.trunc(ms) : 6e4;
  armIdleTimer2();
}
function setLocalRerankProgressListener(listener) {
  progressListener = listener;
}
function setLocalRerankChildGoneListener(listener) {
  childGoneListener = listener;
}
async function rerankInLocalProcess(modelId, cacheDir, hfEndpoint, query, texts, timeoutMs, signal) {
  enterCircuit(modelId);
  try {
    const scores = await callProcess("rerank", modelId, cacheDir, hfEndpoint, timeoutMs, { query, texts: [...texts] }, signal);
    circuitSuccess(modelId);
    return scores;
  } catch (error) {
    circuitFailure(modelId, error);
    throw error;
  }
}
async function loadLocalReranker(modelId, cacheDir, hfEndpoint) {
  await callProcess("load", modelId, cacheDir, hfEndpoint, 30 * 6e4);
}
async function selfTestLocalReranker(modelId, cacheDir, hfEndpoint) {
  const health = await callProcess("self_test", modelId, cacheDir, hfEndpoint, 5 * 6e4);
  circuitSuccess(modelId);
  return health;
}
async function releaseLocalReranker(modelId, cacheDir, hfEndpoint) {
  if (child === null) return;
  await callProcess("dispose", modelId, cacheDir, hfEndpoint, 3e3).catch(() => {
  });
}
async function cancelLocalReranker(modelId) {
  const cancelled = new LocalRerankError("runtime_error", "local rerank operation cancelled", true);
  queue = queue.filter((entry) => {
    if (entry.modelId !== modelId) return true;
    clearTimeout(entry.timer);
    entry.reject(cancelled);
    return false;
  });
  if (active?.modelId === modelId) {
    const entry = active;
    active = null;
    clearTimeout(entry.timer);
    entry.reject(cancelled);
    terminateChild();
    queueMicrotask(pump);
  }
}
async function disposeLocalRerankProcess() {
  clearIdleTimer2();
  const error = new LocalRerankError("process_crash", "local rerank process disposed", true);
  if (active !== null) {
    clearTimeout(active.timer);
    active.reject(error);
    active = null;
  }
  for (const entry of queue) {
    clearTimeout(entry.timer);
    entry.reject(error);
  }
  queue = [];
  terminateChild();
}
function localRerankRuntimeSnapshot() {
  return { active: active !== null, queued: queue.length, process: child !== null };
}

// src/models/runtime/localModels.ts
var REGISTRY_FILE = ".dsh-rerank-models.json";
var READY_FILE = ".dsh-rerank-ready.json";
var RERANK_STATUS_STALE_MS = 2 * 6e4;
var liveRerankStatus = /* @__PURE__ */ new Map();
var cancelledRerankers = /* @__PURE__ */ new Set();
var registryWriteChain = Promise.resolve();
var LOCAL_MODELS = [
  { id: "onnx-community/Qwen3-Embedding-0.6B-ONNX", name: "Qwen3 Embedding 0.6B", kind: "embedding", subtitle: "1024 \u7EF4 \xB7 \u4E2D\u6587\u5F3A \xB7 last-token \u6C60\u5316", dimensions: 1024, maxTokens: 32768 },
  { id: "Xenova/bge-small-zh-v1.5", name: "BGE Small zh v1.5", kind: "embedding", subtitle: "512 \u7EF4 \xB7 \u4E2D\u6587\u68C0\u7D22 \xB7 CLS \u6C60\u5316", dimensions: 512, maxTokens: 512 },
  { id: "Xenova/bge-small-en-v1.5", name: "BGE Small en v1.5", kind: "embedding", subtitle: "384 \u7EF4 \xB7 \u82F1\u6587\u68C0\u7D22 \xB7 CLS \u6C60\u5316", dimensions: 384, maxTokens: 512 },
  { id: "Xenova/gte-small", name: "GTE Small", kind: "embedding", subtitle: "384 \u7EF4 \xB7 \u591A\u8BED\u8A00 \xB7 mean \u6C60\u5316", dimensions: 384, maxTokens: 512 },
  { id: "Xenova/multilingual-e5-small", name: "Multilingual E5 Small", kind: "embedding", subtitle: "384 \u7EF4 \xB7 \u591A\u8BED\u8A00 \xB7 CLS \u6C60\u5316", dimensions: 384, maxTokens: 512 },
  {
    id: "Xenova/bge-reranker-base",
    name: "BGE Reranker Base",
    kind: "reranking",
    support: "official",
    subtitle: "\u672C\u5730\u91CD\u6392 \xB7 \u5355 logit \u8DE8\u7F16\u7801\u5668 \xB7 sigmoid \xB7 \u53CC\u8BED\uFF08\u7EA6 280MB\uFF09",
    maxTokens: 512,
    recommendedBatchSize: 16
  }
];
setLocalRerankProgressListener((event) => {
  liveRerankStatus.set(event.modelId, {
    status: event.status === "ready" ? "ready" : event.status,
    health: event.status === "ready" ? "healthy" : event.status === "validating" ? "checking" : event.status === "error" ? "unhealthy" : "unchecked",
    progress: event.progress,
    message: event.message,
    statusChangedAt: Date.now()
  });
});
setLocalRerankChildGoneListener((modelId) => {
  liveRerankStatus.delete(modelId);
});
function validateHuggingFaceRepoId(id) {
  const normalized = id.trim();
  if (normalized.length < 3 || normalized.length > 200 || normalized.includes("..") || normalized.includes("\\") || normalized.startsWith("/") || normalized.endsWith("/") || !/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)?$/.test(normalized)) {
    throw new Error('invalid Hugging Face repository id; expected "owner/model" without paths or ".."');
  }
  return normalized;
}
function customRegistryPath() {
  return join2(localModelCacheDir(), REGISTRY_FILE);
}
function readinessPath(modelId) {
  return join2(localModelCacheDir(), modelId, READY_FILE);
}
async function readRegistry(path = customRegistryPath()) {
  try {
    const parsed = JSON.parse(await readFile2(path, "utf8"));
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.rerankers)) return { schemaVersion: 1, rerankers: [] };
    return {
      schemaVersion: 1,
      rerankers: parsed.rerankers.filter((entry) => entry !== null && typeof entry === "object" && typeof entry.id === "string" && typeof entry.addedAt === "number")
    };
  } catch {
    return { schemaVersion: 1, rerankers: [] };
  }
}
async function writeJsonAtomic(path, value) {
  await mkdir2(dirname2(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}`;
  await writeFile2(temporary, `${JSON.stringify(value, null, 2)}
`, "utf8");
  await rename2(temporary, path);
}
function writeRegistry(update) {
  const run = registryWriteChain.then(async () => {
    const registry = await readRegistry();
    update(registry);
    await writeJsonAtomic(customRegistryPath(), registry);
  });
  registryWriteChain = run.catch(() => {
  });
  return run;
}
async function mergeLocalModelRegistryAt(dir) {
  await registryWriteChain;
  const origin = await readRegistry();
  if (origin.rerankers.length === 0) return;
  const target = join2(dir, REGISTRY_FILE);
  const existing = await readRegistry(target);
  const ids = new Set(existing.rerankers.map((entry) => entry.id));
  existing.rerankers.push(...origin.rerankers.filter((entry) => !ids.has(entry.id)));
  await writeJsonAtomic(target, existing);
}
async function descriptors() {
  const registry = await readRegistry();
  const custom = registry.rerankers.filter((entry) => !LOCAL_MODELS.some((model) => model.id === entry.id)).map((entry) => ({
    id: entry.id,
    name: basename(entry.id),
    kind: "reranking",
    support: "experimental",
    subtitle: "\u81EA\u5B9A\u4E49\u672C\u5730\u91CD\u6392 \xB7 \u5B9E\u9A8C\u6027 \xB7 \u9700\u8981\u517C\u5BB9\u6027\u9A8C\u8BC1",
    maxTokens: 512,
    recommendedBatchSize: 16
  }));
  return [...LOCAL_MODELS, ...custom];
}
async function findModel(id) {
  const descriptor = (await descriptors()).find((model) => model.id === id);
  if (descriptor === void 0) throw new Error(`unknown local model: ${id}`);
  return descriptor;
}
async function modelFingerprint(modelId) {
  const root = join2(localModelCacheDir(), modelId);
  const entries = [];
  let hasConfig = false;
  let hasTokenizer = false;
  let hasWeights = false;
  async function walk(dir) {
    const children = await readdir2(dir, { withFileTypes: true });
    for (const child2 of children) {
      if (child2.name === READY_FILE) continue;
      const path = join2(dir, child2.name);
      if (child2.isDirectory()) await walk(path);
      else if (child2.isFile()) {
        const info = await stat2(path);
        const rel = relative(root, path).replaceAll("\\", "/");
        entries.push({ path: rel, size: info.size, mtimeMs: Math.trunc(info.mtimeMs) });
        if (rel === "config.json") hasConfig = info.size > 0;
        if (/tokenizer|vocab|sentencepiece|spiece/i.test(rel)) hasTokenizer ||= info.size > 0;
        if (rel.endsWith(".onnx")) hasWeights ||= info.size > 0;
      }
    }
  }
  try {
    await walk(root);
  } catch {
    return { fingerprint: "", complete: false };
  }
  entries.sort((a, b) => a.path.localeCompare(b.path));
  return { fingerprint: createHash2("sha256").update(JSON.stringify(entries)).digest("hex"), complete: hasConfig && hasTokenizer && hasWeights };
}
async function readReadiness(modelId, fingerprint) {
  try {
    const record = JSON.parse(await readFile2(readinessPath(modelId), "utf8"));
    if (record.schemaVersion !== 1 || record.modelId !== modelId || record.kind !== "reranking" || record.runtime?.transformers !== LOCAL_MODEL_RUNTIME.transformers || record.runtime?.onnxruntime !== LOCAL_MODEL_RUNTIME.onnxruntime) return void 0;
    if (record.fingerprint !== fingerprint) return void 0;
    return record;
  } catch {
    return void 0;
  }
}
async function writeReadiness(descriptor, latencyMs) {
  const files = await modelFingerprint(descriptor.id);
  if (!files.complete) throw new Error("local rerank model cache is incomplete");
  const record = {
    schemaVersion: 1,
    modelId: descriptor.id,
    kind: "reranking",
    support: descriptor.support ?? "experimental",
    fingerprint: files.fingerprint,
    validatedAt: Date.now(),
    latencyMs,
    runtime: LOCAL_MODEL_RUNTIME
  };
  await writeJsonAtomic(readinessPath(descriptor.id), record);
  return record;
}
async function summarize(descriptor) {
  if (descriptor.kind === "embedding") {
    const live2 = getLocalModelStatus(descriptor.id);
    const runtimeDescriptor = {
      ...descriptor,
      runtimeState: live2.runtimeState ?? "unloaded",
      loadStartedAt: live2.loadStartedAt,
      loadDurationMs: live2.loadDurationMs
    };
    if (live2.status === "downloading" || live2.status === "error") {
      return { ...runtimeDescriptor, status: live2.status, health: live2.status === "error" ? "unhealthy" : "unchecked", progress: live2.progress, message: live2.message };
    }
    const downloaded = live2.status === "ready" || await isLocalModelDownloaded(descriptor.id);
    if (!downloaded) return {
      ...runtimeDescriptor,
      status: live2.runtimeState === "loading" ? "validating" : "not_downloaded",
      health: live2.runtimeState === "loading" ? "checking" : "unchecked",
      progress: 0,
      message: ""
    };
    const ready2 = await getLocalEmbeddingReadiness(descriptor.id);
    if (ready2 === void 0) {
      return {
        ...runtimeDescriptor,
        status: live2.status === "ready" || live2.runtimeState === "loading" ? "validating" : "unhealthy",
        health: live2.status === "ready" || live2.runtimeState === "loading" ? "checking" : "unchecked",
        progress: 100,
        message: "\u6A21\u578B\u5DF2\u4E0B\u8F7D\uFF0C\u6B63\u5728\u6216\u7B49\u5F85\u9694\u79BB\u8FD0\u884C\u65F6\u517C\u5BB9\u6027\u9A8C\u8BC1"
      };
    }
    return { ...runtimeDescriptor, status: "ready", health: "healthy", progress: 100, message: live2.message, lastCheckedAt: ready2.validatedAt };
  }
  const live = liveRerankStatus.get(descriptor.id);
  if (live !== void 0 && live.status !== "ready") return { ...descriptor, ...live };
  const files = await modelFingerprint(descriptor.id);
  if (!files.complete) return { ...descriptor, status: "not_downloaded", health: "unchecked", progress: 0, message: "" };
  const ready = await readReadiness(descriptor.id, files.fingerprint);
  if (ready === void 0) return { ...descriptor, status: "unhealthy", health: "unchecked", progress: 100, message: "\u6A21\u578B\u5DF2\u4E0B\u8F7D\uFF0C\u4F7F\u7528\u524D\u9700\u8981\u5B8C\u6210\u517C\u5BB9\u6027\u9A8C\u8BC1" };
  return { ...descriptor, status: "ready", health: "healthy", progress: 100, message: "", lastCheckedAt: ready.validatedAt, latencyMs: ready.latencyMs };
}
async function listLocalModels() {
  return Promise.all((await descriptors()).map(summarize));
}
function hasActiveLocalRerankDownload() {
  for (const status of liveRerankStatus.values()) if (status.status === "downloading" || status.status === "validating") return true;
  return false;
}
async function validateReranker(descriptor) {
  liveRerankStatus.set(descriptor.id, { status: "validating", health: "checking", progress: 100, message: "", statusChangedAt: Date.now() });
  try {
    const report = await selfTestLocalReranker(descriptor.id, localModelCacheDir(), getHfEndpoint());
    const record = await writeReadiness(descriptor, report.latencyMs);
    liveRerankStatus.set(descriptor.id, { status: "ready", health: "healthy", progress: 100, message: "", lastCheckedAt: record.validatedAt, latencyMs: record.latencyMs, statusChangedAt: Date.now() });
  } catch (error) {
    liveRerankStatus.set(descriptor.id, { status: "unhealthy", health: "unhealthy", progress: 100, message: error instanceof Error ? error.message : String(error), statusChangedAt: Date.now() });
  }
  return summarize(descriptor);
}
async function selfTestLocalModel(id) {
  const descriptor = await findModel(id);
  if (descriptor.kind !== "reranking") throw new Error("self-test is available only for local rerankers");
  return validateReranker(descriptor);
}
async function downloadLocalModel(id) {
  const descriptor = await findModel(id);
  if (descriptor.kind === "embedding") {
    void loadLocalModel(id).catch((error) => markLocalModelError(descriptor.id, error instanceof Error ? error.message : String(error)));
    return summarize(descriptor);
  }
  const cached = await modelFingerprint(id);
  liveRerankStatus.set(id, {
    status: cached.complete ? "validating" : "downloading",
    health: cached.complete ? "checking" : "unchecked",
    progress: cached.complete ? 100 : 0,
    message: "",
    statusChangedAt: Date.now()
  });
  cancelledRerankers.delete(id);
  void loadLocalReranker(id, localModelCacheDir(), getHfEndpoint()).then(() => validateReranker(descriptor)).catch((error) => {
    if (cancelledRerankers.delete(id)) return;
    liveRerankStatus.set(id, { status: "error", health: "unhealthy", progress: 0, message: error instanceof Error ? error.message : String(error), statusChangedAt: Date.now() });
  });
  return summarize(descriptor);
}
async function registerCustomLocalReranker(id) {
  const normalized = validateHuggingFaceRepoId(id);
  await writeRegistry((registry) => {
    if (!registry.rerankers.some((entry) => entry.id === normalized)) registry.rerankers.push({ id: normalized, addedAt: Date.now() });
  });
  return downloadLocalModel(normalized);
}
async function cancelLocalModelDownload(id) {
  const descriptor = await findModel(id);
  if (descriptor.kind === "embedding") await cancelLocalModel(id);
  else {
    const live = liveRerankStatus.get(id);
    if (live?.status !== "downloading") return summarize(descriptor);
    cancelledRerankers.add(id);
    await cancelLocalReranker(id);
    liveRerankStatus.delete(id);
    await rm2(join2(localModelCacheDir(), id), { recursive: true, force: true }).catch(() => {
    });
  }
  return summarize(descriptor);
}
async function deleteLocalModel(id) {
  const descriptor = await findModel(id);
  if (descriptor.kind === "embedding") await removeLocalModel(id);
  else {
    await releaseLocalReranker(id, localModelCacheDir(), getHfEndpoint());
    await rm2(join2(localModelCacheDir(), id), { recursive: true, force: true });
    liveRerankStatus.delete(id);
    cancelledRerankers.delete(id);
    if (descriptor.support === "experimental") await writeRegistry((registry) => {
      registry.rerankers = registry.rerankers.filter((entry) => entry.id !== id);
    });
  }
  return { ...descriptor, status: "not_downloaded", health: "unchecked", progress: 0, message: "" };
}
async function assertLocalRerankerReady(modelId) {
  let descriptor;
  try {
    descriptor = await findModel(modelId);
  } catch {
    throw new LocalRerankError("unsupported_model", "\u672C\u5730\u91CD\u6392\u6A21\u578B\u5C1A\u672A\u767B\u8BB0\uFF0C\u8BF7\u5728\u8BBE\u7F6E \u2192 \u672C\u5730\u6A21\u578B\u4E2D\u6DFB\u52A0\u5E76\u9A8C\u8BC1", false);
  }
  if (descriptor.kind !== "reranking") throw new LocalRerankError("unsupported_model", "\u6240\u9009\u672C\u5730\u6A21\u578B\u4E0D\u662F\u91CD\u6392\u6A21\u578B", false);
  const live = liveRerankStatus.get(modelId);
  const liveIsFresh = live?.statusChangedAt === void 0 || Date.now() - live.statusChangedAt < RERANK_STATUS_STALE_MS;
  if (liveIsFresh && (live?.status === "downloading" || live?.status === "validating")) {
    throw new LocalRerankError("model_checking", "\u672C\u5730\u91CD\u6392\u6A21\u578B\u6B63\u5728\u4E0B\u8F7D\u6216\u9A8C\u8BC1\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5", true);
  }
  if (live?.status === "unhealthy" || live?.status === "error") throw new LocalRerankError("model_unhealthy", "\u672C\u5730\u91CD\u6392\u6A21\u578B\u9A8C\u8BC1\u5931\u8D25\uFF0C\u8BF7\u5728\u8BBE\u7F6E\u4E2D\u91CD\u65B0\u9A8C\u8BC1", false);
  const files = await modelFingerprint(modelId);
  if (!files.complete) throw new LocalRerankError("model_not_downloaded", "\u672C\u5730\u91CD\u6392\u6A21\u578B\u5C1A\u672A\u4E0B\u8F7D\uFF0C\u8BF7\u5728\u8BBE\u7F6E \u2192 \u672C\u5730\u6A21\u578B\u4E2D\u4E0B\u8F7D", false);
  if (await readReadiness(modelId, files.fingerprint) === void 0) throw new LocalRerankError("model_unhealthy", "\u672C\u5730\u91CD\u6392\u6A21\u578B\u5C1A\u672A\u901A\u8FC7\u517C\u5BB9\u6027\u9A8C\u8BC1\uFF0C\u8BF7\u5728\u8BBE\u7F6E\u4E2D\u8FD0\u884C\u81EA\u68C0", false);
}
function localRerankActionFor(code) {
  if (code === "model_not_downloaded") return "download_model";
  if (code === "model_checking" || code === "model_unhealthy") return "run_self_test";
  if (code === "unsupported_model") return "check_config";
  return "retry_later";
}

// src/models/runtime/rerank.ts
var RerankExecutionError = class extends Error {
  constructor(detail, status, technicalMessage = detail.message) {
    super(technicalMessage);
    this.detail = detail;
    this.status = status;
    this.name = "RerankExecutionError";
  }
};
function rerankErrorDetail(error) {
  if (error instanceof RerankExecutionError) return error.detail;
  if (error instanceof LocalRerankError) {
    const messages = {
      model_not_downloaded: "\u672C\u5730\u91CD\u6392\u6A21\u578B\u5C1A\u672A\u4E0B\u8F7D\uFF0C\u8BF7\u5148\u5728\u8BBE\u7F6E \u2192 \u672C\u5730\u6A21\u578B\u4E2D\u4E0B\u8F7D\u3002",
      model_checking: "\u672C\u5730\u91CD\u6392\u6A21\u578B\u6B63\u5728\u4E0B\u8F7D\u6216\u9A8C\u8BC1\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002",
      model_unhealthy: "\u672C\u5730\u91CD\u6392\u6A21\u578B\u672A\u901A\u8FC7\u5065\u5EB7\u68C0\u67E5\uFF0C\u8BF7\u5728\u8BBE\u7F6E\u4E2D\u91CD\u65B0\u9A8C\u8BC1\u3002",
      unsupported_model: "\u672C\u5730\u91CD\u6392\u6A21\u578B\u672A\u767B\u8BB0\u6216\u67B6\u6784\u4E0D\u53D7\u652F\u6301\uFF0C\u8BF7\u68C0\u67E5\u914D\u7F6E\u3002",
      timeout: "\u672C\u5730\u91CD\u6392\u8D85\u8FC7\u65F6\u95F4\u9884\u7B97\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002",
      invalid_response: "\u672C\u5730\u91CD\u6392\u8FD4\u56DE\u4E86\u65E0\u6548\u5206\u6570\uFF0C\u8BF7\u91CD\u65B0\u9A8C\u8BC1\u6A21\u578B\u3002",
      runtime_error: "\u672C\u5730\u91CD\u6392\u8FD0\u884C\u5931\u8D25\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002",
      process_crash: "\u672C\u5730\u91CD\u6392\u8FDB\u7A0B\u5F02\u5E38\u9000\u51FA\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002",
      circuit_open: "\u672C\u5730\u91CD\u6392\u8FDE\u7EED\u5931\u8D25\u540E\u5DF2\u4E34\u65F6\u6682\u505C\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002",
      busy: "\u672C\u5730\u91CD\u6392\u961F\u5217\u7E41\u5FD9\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002"
    };
    return { code: error.code, message: messages[error.code], retryable: error.retryable, action: localRerankActionFor(error.code) };
  }
  return { code: "provider_error", message: "\u91CD\u6392\u670D\u52A1\u6682\u65F6\u4E0D\u53EF\u7528\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002", retryable: true, action: "retry_later" };
}
function rerankTechnicalMessage(error) {
  return (error instanceof Error ? error.message : String(error)).slice(0, 1e3);
}
async function rerankCandidates(baseUrl, model, apiKey, query, candidates, optionsOrTopN, legacyTimeoutMs) {
  const options = normalizeExecutionOptions(optionsOrTopN, legacyTimeoutMs);
  throwIfAborted2(options.signal);
  if (candidates.length === 0) return /* @__PURE__ */ new Map();
  const safeQuery = ensureWellFormed(query);
  const safeTexts = candidates.map((candidate) => ensureWellFormed(candidate.text));
  const keep = options.topN !== void 0 ? Math.max(1, Math.min(Math.trunc(options.topN), candidates.length)) : candidates.length;
  if (model.startsWith("local:")) {
    const modelId = model.slice("local:".length).trim();
    if (modelId === "") throw new RerankExecutionError({ code: "unsupported_model", message: "local rerank model id is empty", retryable: false, action: "check_config" });
    await withAbortSignal2(assertLocalRerankerReady(modelId), options.signal);
    throwIfAborted2(options.signal);
    const timeoutMs = remainingTimeoutMs(options);
    if (timeoutMs <= 0) throw new LocalRerankError("timeout", "local rerank deadline expired before inference", true);
    const scores2 = await withAbortSignal2(rerankInLocalProcess(
      modelId,
      localModelCacheDir(),
      getHfEndpoint(),
      safeQuery,
      safeTexts,
      timeoutMs,
      options.signal
    ), options.signal);
    if (scores2.length !== candidates.length || scores2.some((score) => !Number.isFinite(score) || score < 0 || score > 1)) {
      throw new RerankExecutionError({ code: "invalid_response", message: "local rerank did not return one score in [0, 1] per candidate", retryable: false, action: "run_self_test" });
    }
    const out = /* @__PURE__ */ new Map();
    const ranked = candidates.map((candidate, i) => ({ id: candidate.id, score: scores2[i], index: i })).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, keep);
    for (const entry of ranked) out.set(entry.id, entry.score);
    return out;
  }
  if (baseUrl.trim() === "") throw new RerankExecutionError({ code: "provider_error", message: "rerank base URL is empty", retryable: false, action: "check_config" });
  const url = `${baseUrl.replace(/\/+$/, "")}/rerank`;
  let response;
  try {
    response = await httpFetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...apiKey ? { authorization: `Bearer ${apiKey}` } : {}
      },
      body: JSON.stringify({
        model,
        query: safeQuery,
        documents: safeTexts,
        top_n: keep
      }),
      timeoutMs: options.timeoutMs,
      ...options.deadlineAt !== void 0 ? { deadlineAt: options.deadlineAt } : {},
      retries: options.retries,
      ...options.signal !== void 0 ? { signal: options.signal } : {}
    });
  } catch (error) {
    throwIfAborted2(options.signal);
    const message = error instanceof Error ? error.message : String(error);
    if (Date.now() >= options.deadlineAt || /\b(?:timeout|timed out)\b/i.test(message)) {
      throw new RerankExecutionError({
        code: "timeout",
        message: "\u91CD\u6392\u670D\u52A1\u8D85\u8FC7\u65F6\u95F4\u9884\u7B97\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002",
        retryable: true,
        action: "retry_later"
      }, void 0, message);
    }
    throw error;
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => {
    });
    throw new RerankExecutionError({
      code: "provider_error",
      message: `\u91CD\u6392\u670D\u52A1\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ${response.status}\uFF09\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002`,
      retryable: ![400, 401, 403, 404].includes(response.status),
      action: [400, 401, 403, 404].includes(response.status) ? "check_config" : "retry_later"
    }, response.status, `rerank request failed: HTTP ${response.status}`);
  }
  let json;
  const bodyBudgetMs = remainingTimeoutMs(options);
  if (bodyBudgetMs <= 0) {
    throw remoteTimeoutError("rerank response body deadline expired before reading");
  }
  const bodyBudgetSignal = AbortSignal.timeout(bodyBudgetMs);
  const bodySignal = options.signal !== void 0 ? AbortSignal.any([options.signal, bodyBudgetSignal]) : bodyBudgetSignal;
  try {
    json = await withAbortSignal2(response.json(), bodySignal);
  } catch (error) {
    void response.body?.cancel().catch(() => {
    });
    throwIfAborted2(options.signal);
    if (bodyBudgetSignal.aborted || Date.now() >= options.deadlineAt) {
      throw remoteTimeoutError(error instanceof Error ? error.message : String(error));
    }
    throw new RerankExecutionError(
      { code: "invalid_response", message: "rerank provider returned invalid JSON", retryable: false, action: "check_config" },
      response.status,
      error instanceof Error ? error.message : String(error)
    );
  }
  if (!isRecord(json) || !Array.isArray(json.results)) {
    throw new RerankExecutionError({ code: "invalid_response", message: "rerank provider response must contain a results array", retryable: false, action: "check_config" });
  }
  if (json.results.length !== keep) {
    throw new RerankExecutionError({
      code: "invalid_response",
      message: `rerank provider returned ${json.results.length} results, expected ${keep}`,
      retryable: false,
      action: "check_config"
    });
  }
  const scores = /* @__PURE__ */ new Map();
  for (const result of json.results) {
    if (!isRecord(result)) {
      throw new RerankExecutionError({ code: "invalid_response", message: "rerank provider returned a malformed result entry", retryable: false, action: "check_config" });
    }
    const index = result.index;
    const score = result.relevance_score;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= candidates.length || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1) {
      throw new RerankExecutionError({ code: "invalid_response", message: "rerank provider returned an invalid index or score", retryable: false, action: "check_config" });
    }
    const candidate = candidates[index];
    if (scores.has(candidate.id)) throw new RerankExecutionError({ code: "invalid_response", message: "rerank provider returned duplicate candidate indexes", retryable: false, action: "check_config" });
    scores.set(candidate.id, score);
  }
  return scores;
}
function remoteTimeoutError(technicalMessage) {
  return new RerankExecutionError({
    code: "timeout",
    message: "\u91CD\u6392\u670D\u52A1\u8D85\u8FC7\u65F6\u95F4\u9884\u7B97\uFF0C\u672C\u6B21\u4F7F\u7528\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\u3002",
    retryable: true,
    action: "retry_later"
  }, void 0, technicalMessage);
}
function isRecord(value) {
  return typeof value === "object" && value !== null;
}
function normalizeExecutionOptions(optionsOrTopN, legacyTimeoutMs) {
  const raw = typeof optionsOrTopN === "number" ? { topN: optionsOrTopN, ...legacyTimeoutMs !== void 0 ? { timeoutMs: legacyTimeoutMs } : {} } : optionsOrTopN ?? (legacyTimeoutMs !== void 0 ? { timeoutMs: legacyTimeoutMs } : {});
  const timeoutMs = finitePositiveInt(raw.timeoutMs, 6e4);
  const deadlineAt = raw.deadlineAt !== void 0 && Number.isFinite(raw.deadlineAt) ? raw.deadlineAt : Date.now() + timeoutMs;
  return {
    ...raw,
    ...raw.topN !== void 0 && Number.isFinite(raw.topN) ? { topN: Math.max(1, Math.trunc(raw.topN)) } : { topN: void 0 },
    timeoutMs,
    deadlineAt,
    retries: finiteNonNegativeInt(raw.retries, 1)
  };
}
function remainingTimeoutMs(options) {
  if (options.deadlineAt === void 0) return options.timeoutMs;
  return Math.min(options.timeoutMs, Math.ceil(options.deadlineAt - Date.now()));
}
function finitePositiveInt(value, fallback) {
  if (value === void 0 || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(1, Math.trunc(value));
}
function finiteNonNegativeInt(value, fallback) {
  if (value === void 0 || !Number.isFinite(value) || value < 0) return fallback;
  return Math.trunc(value);
}
function throwIfAborted2(signal) {
  if (signal?.aborted !== true) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new DOMException("The operation was aborted", "AbortError");
}
async function withAbortSignal2(promise, signal) {
  if (signal === void 0) return promise;
  throwIfAborted2(signal);
  return await new Promise((resolve3, reject) => {
    const onAbort = () => {
      if (signal.reason instanceof Error) reject(signal.reason);
      else reject(new DOMException("The operation was aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve3(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}

// src/models/runtime/ollama.ts
var ollamaPullStatus = /* @__PURE__ */ new Map();
var ollamaPullInFlight = /* @__PURE__ */ new Map();
var ollamaPullAborts = /* @__PURE__ */ new Map();
var MAX_TRACKED_MODELS = 128;
function rememberStatus(model, status) {
  ollamaPullStatus.delete(model);
  ollamaPullStatus.set(model, status);
  if (ollamaPullStatus.size <= MAX_TRACKED_MODELS) return;
  const evictable = [];
  for (const key of ollamaPullStatus.keys()) {
    if (evictable.length >= ollamaPullStatus.size - MAX_TRACKED_MODELS) break;
    if (!ollamaPullInFlight.has(key)) evictable.push(key);
  }
  for (const key of evictable) ollamaPullStatus.delete(key);
}
var PULL_TIMEOUT_MS = 6 * 60 * 6e4;
function getOllamaPullStatus(model, baseUrl = "") {
  return ollamaPullStatus.get(pullKey(model, baseUrl)) ?? { status: "idle", progress: 0, message: "" };
}
function ollamaBase(baseUrl) {
  return (baseUrl.trim() === "" ? "http://127.0.0.1:11434" : baseUrl.trim()).replace(/\/+$/, "");
}
function pullKey(model, baseUrl) {
  return JSON.stringify([ollamaBase(baseUrl), model]);
}
async function listOllamaModels(baseUrl) {
  const response = await httpFetch(`${ollamaBase(baseUrl)}/api/tags`, { timeoutMs: 3e4 });
  if (!response.ok) throw new Error(`ollama tags failed: HTTP ${response.status}`);
  const json = await response.json();
  return (json.models ?? []).map((model) => ({
    name: model.name ?? "",
    ...typeof model.size === "number" && model.size > 0 ? { size: model.size } : {}
  })).filter((model) => model.name !== "");
}
async function deleteOllamaModel(model, baseUrl) {
  const response = await httpFetch(`${ollamaBase(baseUrl)}/api/delete`, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model }),
    timeoutMs: 12e4
  });
  if (!response.ok) {
    throw new Error(`ollama delete failed: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
  }
  ollamaPullStatus.delete(pullKey(model, baseUrl));
}
async function pullOllamaModel(model, baseUrl) {
  const key = pullKey(model, baseUrl);
  const existing = ollamaPullInFlight.get(key);
  if (existing !== void 0) return existing;
  const run = (async () => {
    rememberStatus(key, { status: "pulling", progress: 0, message: "" });
    const controller = new AbortController();
    ollamaPullAborts.set(key, controller);
    let timedOut = false;
    const watchdog = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, PULL_TIMEOUT_MS);
    try {
      const response = await fetch(`${ollamaBase(baseUrl)}/api/pull`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, stream: true }),
        signal: controller.signal
      });
      if (!response.ok) {
        throw new Error(`ollama pull failed: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
      }
      if (response.body === null) throw new Error("ollama pull returned an empty response");
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;
      const onLine = (line) => {
        if (line.trim() === "") return;
        const event = JSON.parse(line);
        if (typeof event.error === "string" && event.error !== "") throw new Error(event.error);
        if (event.status === "success" || event.status === "ready") {
          completed = true;
        } else if (typeof event.total === "number" && event.total > 0) {
          const progress = Math.min(100, Math.round((event.completed ?? 0) / event.total * 100));
          rememberStatus(key, { status: "pulling", progress, message: event.status ?? "" });
        } else if (event.status !== void 0) {
          rememberStatus(key, { status: "pulling", progress: 0, message: event.status });
        }
      };
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        if (buffer.length > 1e6) throw new Error("ollama pull progress line is too large");
        for (const line of lines) onLine(line);
      }
      onLine(buffer + decoder.decode());
      if (!completed) throw new Error("ollama pull ended without reporting success");
      rememberStatus(key, { status: "ready", progress: 100, message: "" });
    } catch (error) {
      const aborted = controller.signal.aborted;
      rememberStatus(key, {
        status: timedOut ? "error" : aborted ? "idle" : "error",
        progress: 0,
        message: timedOut ? "pull timed out" : aborted ? "" : error instanceof Error ? error.message : String(error)
      });
      if (aborted || timedOut) return;
      throw error;
    } finally {
      clearTimeout(watchdog);
      ollamaPullAborts.delete(key);
    }
  })();
  ollamaPullInFlight.set(key, run);
  void run.finally(() => {
    ollamaPullInFlight.delete(key);
  }).catch(() => {
  });
  return run;
}
function cancelOllamaPull(model, baseUrl = "") {
  ollamaPullAborts.get(pullKey(model, baseUrl))?.abort();
}
function activeOllamaPulls(baseUrl = "") {
  const pulls = [];
  const base = ollamaBase(baseUrl);
  for (const [key, status] of ollamaPullStatus) {
    if (status.status !== "pulling") continue;
    const [endpoint, model] = JSON.parse(key);
    if (endpoint === base) pulls.push({ model, ...status });
  }
  return pulls;
}

// src/models/runtime/cache.ts
import { randomUUID } from "node:crypto";
import { cp, lstat, mkdir as mkdir3, realpath, rename as rename3, rm as rm3 } from "node:fs/promises";
import { dirname as dirname3, isAbsolute, join as join3, relative as relative2, resolve as resolve2, sep } from "node:path";
function below(parent, child2) {
  const sub = relative2(parent, child2);
  return sub !== "" && sub !== ".." && !sub.startsWith(".." + sep) && !isAbsolute(sub);
}
async function prepareLocalModelCacheDirectory(path) {
  const target = path?.trim() ? resolve2(expandHomePath(path.trim())) : localModelCacheDir();
  await mkdir3(target, { recursive: true });
  return { path: await realpath(target) };
}
async function copyLocalModelCache(targetPath) {
  const from = await realpath(localModelCacheDir()).catch(() => localModelCacheDir());
  const { path: to } = await prepareLocalModelCacheDirectory(targetPath);
  if (relative2(from, to) === "") return { copied: 0, skipped: 0, from, to };
  if (below(from, to) || below(to, from)) throw new Error("\u8BF7\u9009\u62E9\u4E0E\u539F\u7F13\u5B58\u76EE\u5F55\u4E0D\u91CD\u53E0\u7684\u4F4D\u7F6E");
  let copied = 0;
  let skipped = 0;
  for (const { id } of await listLocalModels()) {
    const source = join3(from, id);
    const info = await lstat(source).catch(() => void 0);
    if (info?.isDirectory() !== true || !below(from, await realpath(source))) continue;
    const destination = join3(to, id);
    if (await lstat(destination).then(() => true).catch(() => false)) {
      skipped++;
      continue;
    }
    const parent = dirname3(destination);
    await mkdir3(parent, { recursive: true });
    const resolvedParent = await realpath(parent);
    if (resolvedParent !== to && !below(to, resolvedParent)) throw new Error("\u76EE\u6807\u6A21\u578B\u76EE\u5F55\u6307\u5411\u7F13\u5B58\u5916\u90E8");
    const staging = join3(resolvedParent, ".dsh-copy-" + randomUUID());
    try {
      await cp(source, staging, { recursive: true, force: false, errorOnExist: true });
      await rename3(staging, destination);
      copied++;
    } finally {
      await rm3(staging, { recursive: true, force: true });
    }
  }
  await mergeLocalModelRegistryAt(to);
  return { copied, skipped, from, to };
}

// src/models/runtime/catalog.ts
var MODEL_SUGGESTIONS = {
  embedding: [
    "text-embedding-3-small",
    "text-embedding-3-large",
    "text-embedding-ada-002",
    "bge-m3",
    "bge-large-zh-v1.5",
    "bge-small-zh-v1.5",
    "nomic-embed-text",
    "mxbai-embed-large",
    "snowflake-arctic-embed2"
  ],
  // Local models mirror the shipped registry (localModels.ts) — every entry is
  // a real, downloadable transformers.js ONNX repo with a known pooling rule.
  local: LOCAL_MODELS.filter((model) => model.kind === "embedding").map((model) => model.id),
  rerank: [
    "jina-reranker-v2-base-multilingual",
    "BAAI/bge-reranker-v2-m3",
    "bge-reranker-base",
    "bce-reranker-base_v1",
    // Local cross-encoder: download it in Settings → Local Models, then use
    // the `local:` prefix (e.g. `local:Xenova/bge-reranker-base`).
    "local:Xenova/bge-reranker-base"
  ],
  // Ollama registry recommendations (embedding + vision), mirroring the local
  // model registry posture: real, downloadable model names for the Ollama API.
  ollamaEmbedding: [
    "nomic-embed-text",
    "bge-m3",
    "qwen3-embedding:0.6b",
    "mxbai-embed-large",
    "snowflake-arctic-embed"
  ],
  ollamaVision: [
    "llava",
    "qwen2.5vl:7b",
    "llama3.2-vision:11b",
    "minicpm-v:8b"
  ]
};
export {
  DEFAULT_LOCAL_MODEL,
  LOCAL_MODELS,
  LocalRerankError,
  MODEL_SUGGESTIONS,
  NETWORK_HINT,
  RerankExecutionError,
  activeOllamaPulls,
  applyGlobalProxy,
  assertLocalRerankerReady,
  cancelLocalModel,
  cancelLocalModelDownload,
  cancelLocalReranker,
  cancelOllamaPull,
  copyLocalModelCache,
  deleteLocalModel,
  deleteOllamaModel,
  describeNetworkError,
  disposeLocalModelWorker,
  disposeLocalRerankProcess,
  downloadLocalModel,
  embedLocalModel,
  embedTexts,
  expandHomePath,
  getHfEndpoint,
  getLocalEmbeddingReadiness,
  getLocalModelStatus,
  getOllamaPullStatus,
  hasActiveLocalModelDownload,
  hasActiveLocalRerankDownload,
  httpFetch,
  isLocalModelDownloaded,
  listLocalModels,
  listOllamaModels,
  loadLocalModel,
  loadLocalReranker,
  localModelCacheDir,
  localRerankActionFor,
  localRerankChildIsWarm,
  localRerankRuntimeSnapshot,
  markLocalModelError,
  mergeLocalModelRegistryAt,
  normalize,
  poolingFor,
  prepareLocalModelCacheDirectory,
  pullOllamaModel,
  registerCustomLocalReranker,
  releaseLocalReranker,
  removeLocalModel,
  rerankCandidates,
  rerankErrorDetail,
  rerankInLocalProcess,
  rerankTechnicalMessage,
  selfTestLocalModel,
  selfTestLocalReranker,
  setHfEndpoint,
  setLocalModelCacheDir,
  setLocalRerankChildGoneListener,
  setLocalRerankIdleTimeoutMs,
  setLocalRerankProgressListener,
  setLocalWorkerIdleTimeoutMs,
  validateHuggingFaceRepoId
};
