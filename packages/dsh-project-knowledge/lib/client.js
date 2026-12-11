window.__ModuleLoader__.load({ id: "@local/dsh-project-knowledge", factory: (require) => {
var module = { exports: {} };

"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/ui/client/index.tsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);
var import_react9 = require("react");

// src/ui/client/api.ts
var KNOWLEDGE_ROUTE_PREFIX = "/project-knowledge";
var KnowledgeApi = class {
  constructor(projectId) {
    __publicField(this, "prefix");
    this.prefix = projectId ? `${KNOWLEDGE_ROUTE_PREFIX}/projects/${encodeURIComponent(projectId)}` : KNOWLEDGE_ROUTE_PREFIX;
  }
  rawDocumentUrl(documentId) {
    return `${this.prefix}/documents/${encodeURIComponent(documentId)}/raw`;
  }
  artifactUrl(documentId, revision, assetId) {
    return `${this.prefix}/documents/${encodeURIComponent(documentId)}/artifacts/${encodeURIComponent(assetId)}?revision=${encodeURIComponent(revision)}`;
  }
  async call(method2, path, body, timeoutMs = 6e4) {
    const response = await fetch(`${this.prefix}${path}`, {
      method: method2,
      headers: { ...body !== void 0 ? { "content-type": "application/json" } : {}, ...path.startsWith("/processors/managed/") ? { "x-dsh-mineru-management": "1" } : {} },
      body: body !== void 0 ? JSON.stringify(body) : void 0,
      // A hung host must not pin the panel's busy state forever: fail the
      // call with a clear error instead of an indefinite spinner. Long-running
      // jobs (reindex of a whole base) pass a larger budget so a slow sweep is
      // not cut short while the server is still working.
      signal: AbortSignal.timeout(timeoutMs)
    });
    let envelope;
    try {
      envelope = await response.json();
    } catch {
      throw new Error(`knowledge request failed (HTTP ${response.status})`);
    }
    if (!response.ok || envelope.ok !== true || envelope.value === void 0) {
      throw new Error(envelope.error?.message ?? `knowledge request failed (HTTP ${response.status})`);
    }
    return envelope.value;
  }
  getConfig() {
    return this.call("GET", "/config");
  }
  planMineruDeployment(root, existingModels, pythonExecutable) {
    return this.call("POST", "/processors/managed/plan", { root, existingModels, pythonExecutable }, 31e4);
  }
  detectMineruPython(executable) {
    return this.call("POST", "/processors/managed/python", { executable }, 7e4);
  }
  mineruDeploymentStatus() {
    return this.call("GET", "/processors/managed/status");
  }
  prepareMineruDeployment(planId) {
    return this.call("POST", "/processors/managed/prepare", { planId, confirm: true });
  }
  mineruDeploymentAction(action) {
    return this.call("POST", `/processors/managed/${action}`, {});
  }
  useManagedMineru() {
    return this.call("POST", "/processors/managed/use", {});
  }
  /**
   * Probe the saved document-processor settings and return its capabilities.
   *
   * A capability reply is the only proof that a parser is reachable; the
   * settings themselves are just strings. This was dropped when `api.ts` was
   * cut down, while `global-config.tsx` kept calling it — the button then threw
   * `api.checkProcessor is not a function` and showed that as the result.
   *
   * @param baseId optional base whose stored settings to probe
   * @returns the processor's version and the tiers it offers
   */
  checkProcessor(baseId) {
    return this.call("POST", "/processors/check", baseId === void 0 ? {} : { baseId });
  }
  getLocalModelStatus(model) {
    const query = model !== void 0 ? `?model=${encodeURIComponent(model)}` : "";
    return this.call("GET", `/local-model-status${query}`);
  }
  getOcrStatus() {
    return this.call("GET", "/local-ocr");
  }
  downloadOcr() {
    return this.call("POST", "/local-ocr/download", {});
  }
  removeOcr() {
    return this.call("DELETE", "/local-ocr/remove");
  }
  listOllamaModels(baseUrl) {
    return this.call("GET", `/local-ollama/tags?baseUrl=${encodeURIComponent(baseUrl)}`);
  }
  setConfig(overrides) {
    return this.call("PUT", "/config", overrides);
  }
  /**
   * Embed one probe text through the given (or current) embedding config and
   * return the vector width (Cherry's dimension probe, run before a save).
   */
  probeEmbeddingDimensions(options = {}) {
    return this.call("POST", "/probe-embedding-dimensions", options);
  }
  listBases() {
    return this.call("GET", "/bases");
  }
  createBase(name, description, config) {
    return this.call("POST", "/bases", { name, description, config });
  }
  updateBase(id, patch) {
    return this.call("PATCH", `/bases/${encodeURIComponent(id)}`, patch);
  }
  /**
   * Batch file add with server-authoritative conflict detection: 'detect'
   * returns {status:'conflicts'} listing every collision (or 'clean'), and
   * 'rename'/'replace' add the whole batch under that strategy.
   */
  addFiles(baseId, files, conflict, parentDirectoryId) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/files-batch`, { files, conflict, parentDirectoryId }, conflict === "replace" ? 2 * 60 * 6e4 : void 0);
  }
  deleteBase(id) {
    return this.call("DELETE", `/bases/${encodeURIComponent(id)}`);
  }
  stats(baseId) {
    return this.call("GET", baseId !== void 0 ? `/bases/${encodeURIComponent(baseId)}/stats` : "/stats");
  }
  startReindexBase(baseId) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/reindex`);
  }
  restoreBase(baseId, name, config) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/restore`, { name, config });
  }
  getReindexJob(jobId) {
    return this.call("GET", `/reindex/${encodeURIComponent(jobId)}`);
  }
  cancelReindexJob(jobId) {
    return this.call("POST", `/reindex/${encodeURIComponent(jobId)}/cancel`);
  }
  listDocuments(baseId) {
    return this.call("GET", `/bases/${encodeURIComponent(baseId)}/documents`);
  }
  addTextDocument(baseId, title, content, parentDirectoryId) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/documents`, {
      baseId,
      title,
      content,
      ...parentDirectoryId !== void 0 ? { parentDirectoryId } : {}
    });
  }
  addFileDocument(baseId, fileName, mimeType, contentBase64, conflict, parentDirectoryId) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/documents`, {
      baseId,
      fileName,
      mimeType,
      contentBase64,
      conflict,
      ...parentDirectoryId !== void 0 ? { parentDirectoryId } : {}
    });
  }
  createDirectory(baseId, title, parentDirectoryId) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/directories`, {
      baseId,
      title,
      ...parentDirectoryId !== void 0 ? { parentDirectoryId } : {}
    });
  }
  addUrlDocument(baseId, url, parentDirectoryId) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/documents`, {
      baseId,
      url,
      ...parentDirectoryId !== void 0 ? { parentDirectoryId } : {}
    });
  }
  startDirectoryImport(baseId, path) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/import-directory`, { baseId, path });
  }
  importDirectoryTree(baseId, path) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/import-directory-tree`, { baseId, path });
  }
  /** Import a local directory or single file by its absolute path (validated server-side). */
  importFromPath(baseId, path) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/import-path`, { baseId, path }, 30 * 6e4);
  }
  /** Repoint the base's source path (validated server-side). */
  setBaseSourcePath(baseId, sourceId, path) {
    return this.call("POST", `/bases/${encodeURIComponent(baseId)}/source-path`, { baseId, sourceId, path });
  }
  getDirectoryImport(jobId) {
    return this.call("GET", `/import-directory/${encodeURIComponent(jobId)}`);
  }
  cancelDirectoryImport(jobId) {
    return this.call("POST", `/import-directory/${encodeURIComponent(jobId)}/cancel`);
  }
  getIndexingStatus() {
    return this.call("GET", "/indexing-status");
  }
  getDocument(documentId, opts) {
    const query = opts?.rawTextLimit !== void 0 ? `?rawTextLimit=${encodeURIComponent(String(opts.rawTextLimit))}&includeChunks=false` : "";
    return this.call("GET", `/documents/${encodeURIComponent(documentId)}${query}`);
  }
  reindexDocument(documentId, mode) {
    return this.call("POST", `/documents/${encodeURIComponent(documentId)}/reindex`, mode === void 0 ? void 0 : { mode }, 2 * 60 * 6e4 + 3e4);
  }
  cancelProcessing(documentId) {
    return this.call("POST", `/documents/${encodeURIComponent(documentId)}/cancel`);
  }
  readDocumentEvidence(documentId, options = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(options)) if (value !== void 0) params.set(key, String(value));
    return this.call("GET", `/documents/${encodeURIComponent(documentId)}/evidence?${params}`);
  }
  refreshUrlDocument(documentId) {
    return this.call("POST", `/documents/${encodeURIComponent(documentId)}/refresh`);
  }
  reindexDocuments(ids) {
    return this.call("POST", "/documents/reindex", { ids }, 30 * 6e4);
  }
  /** Preview the subtree and durable snapshots a delete would remove. */
  getDeleteImpact(documentId) {
    return this.call("GET", `/documents/${encodeURIComponent(documentId)}/delete-impact`);
  }
  deleteDocument(id, recursive = false) {
    const query = recursive ? "?recursive=true" : "";
    return this.call("DELETE", `/documents/${encodeURIComponent(id)}${query}`);
  }
  /** Delete a selection. `deleted` is the number of documents removed (including
   *  the descendants of a selected directory); `roots` is the folded count. */
  deleteDocuments(ids, recursive = false) {
    return this.call("DELETE", "/documents", { ids, recursive });
  }
  listChunks(documentId, limit) {
    const params = new URLSearchParams();
    if (limit !== void 0) params.set("limit", String(limit));
    params.set("includeEmbeddings", "false");
    return this.call("GET", `/documents/${encodeURIComponent(documentId)}/chunks?${params.toString()}`);
  }
  search(request) {
    return this.call("POST", "/search", request);
  }
};

// src/ui/client/KnowledgeSection.tsx
var import_react5 = require("react");

// ../dsh-project-core/src/models/runtime/text-safety.js
var isHighSurrogate = (code) => code >= 55296 && code <= 56319;
var isLowSurrogate = (code) => code >= 56320 && code <= 57343;
function snapSliceEnd(text, index) {
  return index > 0 && index < text.length && isHighSurrogate(text.charCodeAt(index - 1)) && isLowSurrogate(text.charCodeAt(index)) ? index - 1 : index;
}

// src/knowledge/source-spans.ts
function validSourceSpan(value) {
  if (typeof value !== "object" || value === null) return false;
  const span = value;
  return typeof span.revision === "string" && span.revision.length > 0 && typeof span.blockId === "string" && span.blockId.length > 0 && ["text", "heading", "table", "equation", "image", "caption", "code", "list", "unknown"].includes(span.blockType) && [span.chunkStart, span.chunkEnd, span.blockStart, span.blockEnd].every((n) => Number.isSafeInteger(n) && n >= 0) && span.chunkEnd > span.chunkStart && span.blockEnd > span.blockStart && span.chunkEnd - span.chunkStart === span.blockEnd - span.blockStart && (span.pageIndex === void 0 || Number.isSafeInteger(span.pageIndex) && span.pageIndex >= 0);
}
function sourceSpanLabel(spans) {
  const unique = /* @__PURE__ */ new Map();
  for (const span of spans ?? []) {
    if (validSourceSpan(span)) unique.set(`${span.revision}\0${span.blockId}`, span);
  }
  if (unique.size === 0) return "";
  const labels = [...unique.values()].slice(0, 3).map((span) => {
    const normalizedId = span.blockId.replace(/[\r\n\[\]\u0000-\u001f]/g, "_");
    const id = normalizedId.slice(0, snapSliceEnd(normalizedId, 40));
    return `${span.pageIndex === void 0 ? "" : `p.${span.pageIndex + 1} `}${span.blockType}:${id}`;
  });
  return `[source ${labels.join("; ")}${unique.size > 3 ? `; +${unique.size - 3}` : ""}] `;
}

// src/knowledge/context-protocol.ts
function serializeContextWindow(window2) {
  const parts = [];
  for (const excerpt of window2.before) parts.push(serializeExcerpt(excerpt, false));
  parts.push(serializeExcerpt(window2.anchor, true));
  for (const excerpt of window2.after) parts.push(serializeExcerpt(excerpt, false));
  return parts.join("\n\n");
}
function serializeExcerpt(excerpt, anchor) {
  const heading = excerpt.heading?.trim();
  void anchor;
  const prefix = `${heading !== void 0 && heading.length > 0 ? `[${heading}] ` : ""}`;
  return `${prefix}${sourceSpanLabel(excerpt.sourceSpans)}${excerpt.text}`;
}

// src/ui/client/processing-evidence.tsx
var import_react = require("react");

// ../dsh-project-core/src/client/avatar-color.js
var AVATAR_COLORS = [
  "#3b6ef6",
  "#8b5cf6",
  "#ec4899",
  "#f59e0b",
  "#10b981",
  "#06b6d4",
  "#ef4444",
  "#6366f1"
];
function avatarColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = hash * 31 + name.charCodeAt(i) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

// src/ui/client/theme.ts
var C = {
  bg: "var(--dsw-alias-bg-base, #f6f7f9)",
  surface: "var(--dsw-alias-bg-layer-1, #ffffff)",
  surface2: "var(--dsw-alias-bg-layer-2, #f1f2f5)",
  overlay: "var(--dsw-alias-bg-overlay, #ffffff)",
  text: "var(--dsw-alias-label-primary, #1f2329)",
  // DSH's label-secondary is extremely faint in the light theme (#cfd3d6 on
  // white ≈ 1.4:1), which makes hint/secondary text visually merge with the
  // surface. Derive a readable "muted" from the primary label color instead
  // (≈72% of near-black in light, ≈72% of near-white in dark), so it stays
  // legible in both DSH themes while still reading as secondary.
  muted: "color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 72%, transparent)",
  // DSH's border-l1 is ~6% black / 9% white — too faint to separate panels.
  // Use the stronger border-l2 / border-l3 tiers for card and control edges.
  border: "var(--dsw-alias-border-l2, #c7ccd4)",
  borderStrong: "var(--dsw-alias-border-l3, #9aa1ab)",
  accent: "var(--dsw-alias-brand-primary, #3b6ef6)",
  danger: "var(--dsw-alias-state-error-primary, #e5484d)",
  success: "var(--dsw-alias-state-success-primary, #30a46c)",
  warn: "var(--dsw-alias-state-warn-primary, #f5a623)"
};
var accentSoft = "color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 10%, transparent)";
var PANEL_CSS = `
@keyframes kb-spin { to { transform: rotate(360deg) } }
/* Side-panel drawer entry. The sidePanel style object names this animation, so
   it has to exist here: a reference to an undefined keyframe is silently
   ignored, which is why the drawer animated nothing while the code read as if
   it did. */
@keyframes kb-fade-in { from { opacity: 0; transform: translateX(16px) } to { opacity: 1; transform: none } }
/* Enter and leave are one horizontal gesture, left to right: the page is pushed
   in from the sidebar side and pulled back out the same way. Horizontal (not a
   fade in place) because the center column is a keyed slot \u2014 going back unmounts
   this page and mounts the conversation, so anything that reaches low opacity
   early shows the empty column instead of the page leaving. Keeping the page
   opaque while it slides covers that hand-off. */
@keyframes kb-slide-in { from { opacity: 0; transform: translateX(-12px) } to { opacity: 1; transform: none } }
/* Deliberately slower than the entry looks like it should be. Going back also
   unmounts this page and remounts the conversation, and that hand-off is visible
   on top of the slide, so the way in has to be the longer of the two for the two
   directions to feel like one round trip at the same speed. */
@keyframes kb-slide-out {
  from { opacity: 1; transform: none }
  60% { opacity: 1; transform: translateX(-14px) }
  to { opacity: 0; transform: translateX(-24px) }
}
.kb-spinner { animation: kb-spin 0.9s linear infinite }
.kb-panel-in { animation: kb-slide-in 0.24s ease-out }
/* Duration is mirrored by EXIT_FALLBACK_MS in KnowledgeSection.tsx: React must
   not unmount before it ends, so the two must stay in step. */
.kb-panel-out { animation: kb-slide-out 0.11s ease-in forwards; pointer-events: none }
@media (prefers-reduced-motion: reduce) {
  .kb-panel-in, .kb-panel-out { animation: none }
}/* Theme-adaptive interaction fills. DSH's own layer tokens are pure white in
   the light theme and its interactive-bg-hover is only ~6% alpha, so hovers
   built on them are nearly invisible. Derive hover/active fills from the
   inverted label-primary token instead: ~9% black-on-white in light, ~9%
   white-on-dark in dark \u2014 clearly visible in both base themes. Declared on
   body (portal menus and the sidebar action render outside the panel) and
   re-scoped to the panel root. */
body, .kb-panel-in {
  --kb-hover: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 9%, transparent);
  --kb-active: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 16%, transparent);
}
.kb-row { transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease }
.kb-row:hover { background: var(--kb-hover) }
/* Menu items fill on hover/active; the fill rides a CSS variable referenced from
   the inline background so the class can override the inline style. */
.kb-menuitem { transition: background 0.15s ease }
.kb-menuitem:hover { --kb-mibg: var(--kb-hover) }
.kb-menuitem:active { --kb-mibg: var(--kb-active) }
.kb-card { transition: border-color 0.15s ease, background 0.15s ease }
.kb-card:hover { border-color: var(--dsw-alias-border-l2, #c7ccd4) }
.kb-iconbtn { transition: color 0.15s ease, background 0.15s ease }
.kb-iconbtn:hover { color: var(--dsw-alias-brand-primary, #3b6ef6); background: ${accentSoft} }
/* Buttons styled with style.button get a hover tint like the shell's own
   buttons. The tint rides a CSS variable referenced from the inline
   background, because inline styles outrank plain class rules: on hover the
   variable flips and the inline background follows it. The .kb-panel-in rule
   covers every panel button even without the kb-btn class (the class is only
   required for the settings section, which lives outside the panel). */
.kb-btn { transition: background 0.15s ease, border-color 0.15s ease }
.kb-btn:hover { --kb-btn-bg: var(--kb-hover) }
.kb-btn:disabled:hover { --kb-btn-bg: var(--dsw-alias-bg-layer-1, #ffffff) }
.kb-panel-in button:hover { --kb-btn-bg: var(--kb-hover) }
.kb-panel-in button:disabled:hover { --kb-btn-bg: var(--dsw-alias-bg-layer-1, #ffffff) }
.kb-dangerbtn:hover { color: var(--dsw-alias-state-error-primary, #e5484d); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 10%, transparent) }
/* Primary (accent-filled) buttons: DSH's brand-primary inverts between themes
   (near-black in light, near-white in dark) and ships a dedicated hover token,
   so the hover fill follows that token and stays visible in both. */
.kb-primary { transition: background 0.15s ease, filter 0.15s ease }
.kb-primary:hover:not(:disabled) { --kb-primary-bg: var(--dsw-alias-button-primary-hover, #43454a) }
.kb-primary:active:not(:disabled) { filter: brightness(0.94) }
.kb-primary:disabled { opacity: 0.5; cursor: not-allowed }
.kb-danger-primary { transition: background 0.15s ease, filter 0.15s ease }
.kb-danger-primary:hover:not(:disabled) { --kb-danger-bg: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 78%, #000) }
.kb-danger-primary:active:not(:disabled) { filter: brightness(0.94) }
.kb-danger-primary:disabled { opacity: 0.5; cursor: not-allowed }
/* Disabled feedback for every panel button. */
.kb-panel-in button:disabled { opacity: 0.5; cursor: not-allowed }
/* Visible focus indicators (DSH's business-primary is a blue that reads in
   both themes, unlike the inverted brand-primary). */
.kb-panel-in button:focus-visible, .kb-menuitem:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4176e6); outline-offset: 2px }
.kb-panel-in input:focus, .kb-panel-in select:focus, .kb-panel-in textarea:focus { box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 35%, transparent) }
/* Resize sash: an 8px grab strip whose 2px grip lights up on hover so the
   draggable edge is discoverable (a 5px transparent sliver was impossible to
   find/click). z-index keeps it above adjacent scrollbars. */
.kb-sash { position: relative; z-index: 6 }
.kb-sash::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; transform: translateX(-50%); width: 2px; background: transparent; transition: background 0.15s ease }
.kb-sash:hover::before { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 45%, transparent) }
.kb-scroll::-webkit-scrollbar { width: 8px; height: 8px }
.kb-scroll::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2, #c7ccd4); border-radius: 999px }
.kb-scroll::-webkit-scrollbar-track { background: transparent }
.kb-document-table { container: kb-document-table / inline-size }
@container kb-document-table (max-width: 520px) {
  .kb-document-table-row {
    --kb-document-columns: 24px minmax(0, 2fr) minmax(28px, 0.55fr) minmax(46px, 0.8fr) minmax(42px, 0.75fr) 26px;
    --kb-document-column-gap: 5px;
  }
  .kb-document-table-row > span { min-width: 0; overflow-wrap: anywhere }
}

`;
var style = {
  // Animation host for the page. The center column gives its occupant no
  // height, so this wrapper claims it and the panel fills the wrapper; the
  // enter/exit fade lives here so neither animation touches layout.
  panelWrap: {
    position: "relative",
    height: "100%",
    minHeight: 0,
    display: "flex",
    flexDirection: "column"
  },
  // The page fills the center column of the shell's three-column frame, which
  // gives its child no height of its own (`flex-direction: column` plus
  // `overflow: hidden`), so the root must claim `height: 100%` itself.
  // NEVER `position: fixed` here: that escapes the column and covers the whole
  // window, sidebar included — the layout the `main` slot exists to avoid.
  panel: {
    position: "relative",
    height: "100%",
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    background: C.bg,
    color: C.text
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    height: 52,
    padding: "0 16px",
    borderBottom: `1px solid ${C.border}`,
    background: C.surface,
    flexShrink: 0
  },
  headerLeft: { display: "flex", alignItems: "center", gap: 10 },
  headerTitle: { fontSize: 15, fontWeight: 600 },
  headerActions: { display: "flex", alignItems: "center", gap: 6 },
  iconButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "6px 12px",
    background: C.surface,
    color: C.text,
    cursor: "pointer",
    fontSize: 13
  },
  closeButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 30,
    height: 30,
    border: "none",
    borderRadius: 8,
    background: "transparent",
    color: C.muted,
    cursor: "pointer",
    fontSize: 16
  },
  body: { flex: 1, display: "flex", minHeight: 0 },
  sidebar: {
    width: 272,
    flexShrink: 0,
    borderRight: `1px solid ${C.border}`,
    background: C.surface,
    padding: 14,
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 8
  },
  newBaseButton: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    border: `1px dashed ${C.borderStrong}`,
    borderRadius: 10,
    padding: "10px 12px",
    background: "transparent",
    color: C.accent,
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600,
    flexShrink: 0
  },
  baseCard: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 10,
    cursor: "pointer",
    border: "1px solid transparent",
    background: "transparent"
  },
  baseCardActive: { background: accentSoft, border: `1px solid ${C.accent}33` },
  baseAvatar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 9,
    color: "#fff",
    flexShrink: 0,
    fontSize: 15,
    fontWeight: 700
  },
  baseName: { fontSize: 13, fontWeight: 600 },
  baseMeta: { fontSize: 11, color: C.muted, marginTop: 2 },
  baseSourceRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "4px 14px",
    marginTop: 6,
    padding: "5px 10px",
    borderRadius: 8,
    background: "color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 6%, transparent)",
    fontSize: 11,
    color: C.muted
  },
  baseSourceItem: { display: "inline-flex", alignItems: "center", gap: 5, minWidth: 0 },
  baseSourceGlyph: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    color: C.accent
  },
  baseSourceText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: "'JetBrains Mono', ui-monospace, 'SF Mono', Consolas, monospace"
  },
  baseSourceEdit: { flexShrink: 0 },
  main: { flex: 1, minWidth: 0, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 14 },
  card: { border: `1px solid ${C.border}`, borderRadius: 12, background: C.surface, padding: 14, position: "relative" },
  cardTitle: { fontSize: 13, fontWeight: 600, margin: 0, display: "flex", alignItems: "center", justifyContent: "space-between" },
  button: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "6px 12px",
    background: `var(--kb-btn-bg, ${C.surface})`,
    color: C.text,
    cursor: "pointer",
    fontSize: 13
  },
  primary: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    border: "1px solid transparent",
    borderRadius: 8,
    padding: "6px 14px",
    background: `var(--kb-primary-bg, ${C.accent})`,
    // DSH's brand-primary is near-BLACK in light but near-WHITE in dark; the
    // foreground token inverts with the theme so the label stays readable on
    // the accent fill in both modes (white text on white would vanish in dark).
    color: "var(--dsw-alias-label-primary-foreground, #fff)",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600
  },
  primaryDanger: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    border: "1px solid transparent",
    borderRadius: 8,
    padding: "6px 14px",
    background: `var(--kb-danger-bg, ${C.danger})`,
    color: "var(--dsw-alias-label-primary-foreground, #fff)",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600
  },
  danger: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    border: "none",
    borderRadius: 6,
    padding: "3px 8px",
    background: "transparent",
    color: C.muted,
    cursor: "pointer",
    fontSize: 12
  },
  input: {
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: "7px 10px",
    fontSize: 13,
    background: C.surface,
    color: C.text,
    width: "100%",
    boxSizing: "border-box",
    outline: "none"
  },
  textarea: {
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: 9,
    fontSize: 13,
    background: C.surface,
    color: C.text,
    width: "100%",
    minHeight: 84,
    boxSizing: "border-box",
    resize: "vertical",
    outline: "none",
    fontFamily: "inherit"
  },
  actionsRow: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
  statsRow: { display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 },
  statChip: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 2,
    background: C.surface2,
    borderRadius: 10,
    padding: "7px 14px",
    minWidth: 62
  },
  statValue: { fontSize: 15, fontWeight: 700, color: C.text },
  statLabel: { fontSize: 11, color: C.muted },
  docRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "9px 10px",
    borderRadius: 10,
    cursor: "pointer",
    border: "1px solid transparent",
    marginBottom: 2
  },
  docIcon: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 32,
    height: 32,
    borderRadius: 8,
    background: C.surface2,
    flexShrink: 0
  },
  docTitle: { fontSize: 13, fontWeight: 600 },
  docMeta: { display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11, color: C.muted, marginTop: 1 },
  docActions: { display: "flex", marginLeft: "auto" },
  chunk: {
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: 8,
    marginBottom: 6,
    fontSize: 12,
    background: C.surface2
  },
  label: { fontSize: 12, fontWeight: 600, marginBottom: 5, display: "block" },
  field: { marginBottom: 12 },
  hint: { fontSize: 11, color: C.muted, marginTop: 4 },
  empty: { color: C.muted, fontSize: 13, padding: 24, textAlign: "center" },
  error: { color: C.danger, fontSize: 12, background: "color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 8%, transparent)", borderRadius: 8, padding: "8px 12px" },
  modalBackdrop: {
    position: "absolute",
    inset: 0,
    zIndex: 20,
    // Less transparent so dialog content stays clearly behind the modal.
    background: "rgba(0,0,0,0.58)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  modal: {
    width: 520,
    maxWidth: "92vw",
    maxHeight: "86vh",
    overflowY: "auto",
    background: C.overlay,
    borderRadius: 14,
    padding: 18,
    border: `1px solid ${C.border}`,
    boxShadow: "0 18px 50px rgba(0,0,0,0.2)"
  },
  modalHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  toastStack: {
    position: "absolute",
    top: 62,
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: 40,
    display: "flex",
    flexDirection: "column",
    gap: 8,
    alignItems: "center"
  },
  toast: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 600,
    background: C.overlay,
    border: `1px solid ${C.border}`,
    boxShadow: "0 8px 24px rgba(0,0,0,0.14)",
    color: C.text,
    maxWidth: "min(90vw, 560px)"
  },
  toastClose: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: 20,
    height: 20,
    border: "none",
    borderRadius: 999,
    background: "transparent",
    color: C.muted,
    cursor: "pointer",
    padding: 0,
    marginLeft: 2
  },
  spinner: { display: "inline-block", width: 14, height: 14, borderRadius: "50%", border: "2px solid currentColor", borderTopColor: "transparent" },
  menu: {
    position: "absolute",
    zIndex: 30,
    minWidth: 180,
    borderRadius: 10,
    padding: 4,
    // Opaque overlay surface (never translucent) with the stronger border tier
    // so the popover separates from the panel in both themes.
    background: C.overlay,
    border: `1px solid ${C.borderStrong}`,
    boxShadow: "0 10px 32px rgba(0,0,0,0.22)",
    color: C.text
  },
  menuItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    border: "none",
    background: "var(--kb-mibg, transparent)",
    borderRadius: 7,
    padding: "7px 10px",
    fontSize: 13,
    color: C.text,
    cursor: "pointer",
    textAlign: "left"
  },
  menuItemDanger: { color: C.danger },
  menuSeparator: { height: 1, background: C.border, margin: "4px 8px" },
  sectionTitle: { fontSize: 13, fontWeight: 600, margin: "0 0 2px" },
  sectionHint: { fontSize: 11, color: C.muted, margin: "0 0 10px", lineHeight: 1.5 },
  accordionHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    border: "none",
    background: "transparent",
    padding: "8px 0",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600,
    color: C.text
  },
  warningHint: {
    fontSize: 11,
    color: C.warn,
    background: "color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f5a623) 10%, transparent)",
    borderRadius: 8,
    padding: "8px 10px",
    lineHeight: 1.5
  },
  ghostButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    border: "none",
    borderRadius: 8,
    padding: "5px 10px",
    background: "transparent",
    color: C.muted,
    cursor: "pointer",
    fontSize: 13
  },
  iconOnlyButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 26,
    height: 26,
    border: "none",
    borderRadius: 7,
    background: "transparent",
    color: C.muted,
    cursor: "pointer",
    fontSize: 14
  },
  tableHeadRow: {
    display: "grid",
    gridTemplateColumns: "var(--kb-document-columns, 32px minmax(0, 1fr) 92px 120px 96px 32px)",
    alignItems: "center",
    gap: "var(--kb-document-column-gap, 8px)",
    padding: "0 10px 8px",
    borderBottom: `1px solid ${C.border}`,
    fontSize: 11,
    color: C.muted,
    fontWeight: 600
  },
  tableRow: {
    display: "grid",
    gridTemplateColumns: "var(--kb-document-columns, 32px minmax(0, 1fr) 92px 120px 96px 32px)",
    alignItems: "center",
    gap: "var(--kb-document-column-gap, 8px)",
    padding: "7px 10px",
    borderRadius: 8,
    cursor: "pointer"
  },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    border: `1px solid ${C.borderStrong}`,
    background: C.surface,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#fff",
    padding: 0,
    flexShrink: 0,
    fontSize: 11,
    lineHeight: 1
  },
  checkboxOn: {
    background: C.accent,
    borderColor: C.accent,
    color: "var(--dsw-alias-label-primary-foreground, #fff)"
  },
  sidePanelScrim: {
    // Less transparent scrim so the drawer clearly separates from the
    // panel behind it (nothing reads through).
    position: "absolute",
    inset: 0,
    zIndex: 30,
    background: "rgba(0,0,0,0.58)",
    display: "flex",
    justifyContent: "flex-end"
  },
  sidePanel: {
    width: 460,
    maxWidth: "92vw",
    height: "100%",
    background: C.surface,
    borderLeft: `1px solid ${C.border}`,
    boxShadow: "-16px 0 40px rgba(0,0,0,0.16)",
    display: "flex",
    flexDirection: "column",
    animation: "kb-fade-in 0.18s ease-out"
  },
  sidePanelHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexShrink: 0,
    padding: "12px 16px",
    borderBottom: `1px solid ${C.border}`
  },
  sidePanelBody: { flex: 1, minHeight: 0, padding: 16, overflowY: "auto" }
};
function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function formatRelativeTime(timestamp, t, now = Date.now()) {
  const diff = Math.max(0, now - timestamp);
  const minutes = Math.floor(diff / 6e4);
  if (minutes < 1) return t !== void 0 ? t("timeJustNow") : "\u521A\u521A";
  if (minutes < 60) return t !== void 0 ? t("timeMinutes").replace("{n}", String(minutes)) : `${minutes} \u5206\u949F\u524D`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t !== void 0 ? t("timeHours").replace("{n}", String(hours)) : `${hours} \u5C0F\u65F6\u524D`;
  const days = Math.floor(hours / 24);
  if (days < 30) return t !== void 0 ? t("timeDays").replace("{n}", String(days)) : `${days} \u5929\u524D`;
  return new Date(timestamp).toLocaleDateString();
}

// src/ui/client/processing-evidence.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var stageKeys = {
  queued: "stageQueued",
  checking: "stageChecking",
  uploading: "stageUploading",
  parsing: "stageParsing",
  downloading: "stageDownloading",
  normalizing: "stageNormalizing",
  indexing: "stageIndexing",
  completed: "stageCompleted",
  failed: "stageFailed",
  canceled: "stageCanceled"
};
function processingStageLabel(progress, t) {
  return t(stageKeys[progress.stage]);
}
function sourcePageUrl(api, documentId, pageIndex) {
  if (!Number.isSafeInteger(pageIndex) || pageIndex < 0) return void 0;
  return `${api.rawDocumentUrl(documentId)}?inline=1#page=${pageIndex + 1}`;
}
function ProcessingSummary({ processing, t }) {
  if (processing === void 0) return null;
  const completeness = processing.completeness === "complete" ? "processingComplete" : processing.completeness === "partial" ? "processingPartial" : "processingUnknown";
  const provider = processing.provider === "mineru-local" ? t("mineruLocalOption") : processing.provider === "mineru" ? t("mineruOption") : t("processorBuiltin");
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { fontSize: 12, color: C.muted, lineHeight: 1.6, marginBottom: 10 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
      t("processingInfo"),
      ": ",
      provider,
      processing.processorVersion ? ` ${processing.processorVersion}` : "",
      " \xB7 ",
      t(completeness),
      processing.reused ? ` \xB7 ${t("processingReused")}` : ""
    ] }),
    processing.warnings.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { style: { margin: "4px 0", paddingLeft: 18, color: C.warn }, children: processing.warnings.map((warning, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: warning.message }, `${warning.code}-${index}`)) }) : null
  ] });
}
function SourceReferences(props) {
  const { documentId, spans, t } = props;
  if (!spans?.length) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: C.muted, marginTop: 6 }, children: spans.slice(0, 32).map((span, index) => {
    const current = props.revision === void 0 || props.revision === span.revision;
    const pageUrl = current && span.pageIndex !== void 0 ? sourcePageUrl(props.api, documentId, span.pageIndex) : void 0;
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
      pageUrl ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href: pageUrl, target: "_blank", rel: "noreferrer", onClick: props.onPage ? (event) => {
        event.preventDefault();
        props.onPage?.(span.pageIndex);
      } : void 0, style: { color: C.accent }, children: t("sourcePage").replace("{page}", String(span.pageIndex + 1)) }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: t("sourceUnavailable") }),
      " \xB7 ",
      t("sourceBlock"),
      " ",
      span.blockId,
      " \xB7 ",
      span.blockType,
      span.bbox ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
        " \xB7 ",
        t("sourceRegion"),
        ": [",
        [span.bbox.x0, span.bbox.y0, span.bbox.x1, span.bbox.y1].map((value) => value.toFixed(3)).join(", "),
        "]"
      ] }) : null,
      current ? span.assetIds?.map((assetId) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", { href: props.api.artifactUrl(documentId, span.revision, assetId), target: "_blank", rel: "noreferrer", style: { color: C.accent, marginLeft: 8 }, children: [
        t("sourceAsset"),
        " ",
        assetId
      ] }, assetId)) : null
    ] }, `${span.revision}-${span.blockId}-${index}`);
  }) });
}
function EvidenceInspector(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EvidenceInspectorSession, { ...props }, JSON.stringify([props.documentId, props.revision]));
}
function EvidenceInspectorSession(props) {
  const { api, documentId, revision, t, onPage } = props;
  const [history, setHistory] = (0, import_react.useState)([void 0]);
  const cursor = history[history.length - 1];
  const [attempt, setAttempt] = (0, import_react.useState)(0);
  const [result, setResult] = (0, import_react.useState)(null);
  const [error, setError] = (0, import_react.useState)(null);
  (0, import_react.useEffect)(() => {
    let canceled = false;
    setResult(null);
    setError(null);
    void api.readDocumentEvidence(documentId, { ...cursor, revision, maxTokens: 1600 }).then((value) => {
      if (!canceled) setResult(value);
    }).catch((reason) => {
      if (!canceled) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => {
      canceled = true;
    };
  }, [api, documentId, revision, cursor?.blockId, cursor?.blockOffset, attempt]);
  function back() {
    setResult(null);
    setError(null);
    setHistory((previous) => previous.slice(0, -1));
  }
  if (error !== null) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { role: "alert", style: style.warningHint, children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8, marginTop: 8 }, children: [
      history.length > 1 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", style: style.button, onClick: back, children: t("evidenceBack") }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", style: style.button, onClick: () => {
        setError(null);
        setResult(null);
        setAttempt((value) => value + 1);
      }, children: t("evidenceRetry") })
    ] })
  ] });
  if (result === null) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { role: "status", style: style.empty, children: t("processing") });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
    result.blocks.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: style.empty, children: t("evidenceEmpty") }) : result.blocks.map((block) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { border: `1px solid ${C.border}`, borderRadius: 8, marginBottom: 8, padding: 10 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { fontSize: 11, color: C.muted }, children: [
        block.type,
        " \xB7 ",
        block.id
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12, fontFamily: "inherit", lineHeight: 1.6 }, children: block.text }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SourceReferences, { api, documentId, t, onPage, revision, spans: result.processing ? [{
        revision: result.processing.revision,
        blockId: block.id,
        blockType: block.type,
        chunkStart: 0,
        chunkEnd: block.text.length,
        blockStart: 0,
        blockEnd: block.text.length,
        pageIndex: block.pageIndex,
        bbox: block.bbox,
        assetIds: block.assetIds
      }] : void 0 })
    ] }, block.id)),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("nav", { "aria-label": t("evidence"), style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
      history.length > 1 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", style: style.button, onClick: back, children: t("evidenceBack") }) : null,
      result.truncated && result.next ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", style: style.button, onClick: () => {
        const next = result.next;
        setResult(null);
        setHistory((previous) => [...previous, next]);
      }, children: t("evidenceNext") }) : null
    ] })
  ] });
}

// src/ui/client/chunk-expansion.ts
function collapsedChunkExpansion() {
  return { allExpanded: false, expandedChunkIds: /* @__PURE__ */ new Set() };
}
function expandAllChunks() {
  return { allExpanded: true, expandedChunkIds: /* @__PURE__ */ new Set() };
}
function collapseAllChunks() {
  return collapsedChunkExpansion();
}
function isChunkExpanded(state, chunkId) {
  return state.allExpanded || state.expandedChunkIds.has(chunkId);
}
function toggleChunkExpansion(state, loadedChunkIds, chunkId) {
  if (state.allExpanded) {
    const expandedChunkIds2 = new Set(loadedChunkIds);
    expandedChunkIds2.delete(chunkId);
    return { allExpanded: false, expandedChunkIds: expandedChunkIds2 };
  }
  const expandedChunkIds = new Set(state.expandedChunkIds);
  if (expandedChunkIds.has(chunkId)) expandedChunkIds.delete(chunkId);
  else expandedChunkIds.add(chunkId);
  return { allExpanded: false, expandedChunkIds };
}
function chunkPreviewBodyId(documentId, chunkId) {
  const bytes = new TextEncoder().encode(JSON.stringify([documentId, chunkId]));
  const encoded = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `kb-chunk-body-${encoded}`;
}

// src/ui/client/icons.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function svgProps(size, color) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color ?? "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true
  };
}
function IconBook(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 18, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" })
  ] });
}
function IconDoc(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "14 2 14 8 20 8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "8", y1: "13", x2: "16", y2: "13" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "8", y1: "17", x2: "13", y2: "17" })
  ] });
}
function IconPdf(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "14 2 14 8 20 8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M8 13h1.5a1.5 1.5 0 0 1 0 3H8m0-3v3m3.5-3h2a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1h-2" })
  ] });
}
function IconWord(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "14 2 14 8 20 8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7.5 12 10 17l2.5-5M12 17l1.5-5h3" })
  ] });
}
function IconMarkdown(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "14 2 14 8 20 8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M8 17v-6l2.5 3 2.5-3v6M15 13h3" })
  ] });
}
function IconText(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "14 2 14 8 20 8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "8", y1: "13", x2: "16", y2: "13" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "8", y1: "17", x2: "16", y2: "17" })
  ] });
}
function IconGlobe(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "12", r: "9" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "3", y1: "12", x2: "21", y2: "12" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18z" })
  ] });
}
function IconPlus(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), strokeWidth: 2.2, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "12", y1: "5", x2: "12", y2: "19" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "5", y1: "12", x2: "19", y2: "12" })
  ] });
}
function IconLink(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" })
  ] });
}
function IconSearch(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "11", cy: "11", r: "8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" })
  ] });
}
function IconPencil(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { ...svgProps(props.size ?? 12, props.color), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" }) });
}
function IconTrash(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 12, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "3 6 5 6 21 6" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" })
  ] });
}
function IconCheck(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { ...svgProps(props.size ?? 14, props.color), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "20 6 9 17 4 12" }) });
}
function IconX(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 12, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
  ] });
}
function IconRefresh(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "23 4 23 10 17 10" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M20.49 15a9 9 0 1 1-2.12-9.36L23 10" })
  ] });
}
function IconFlask(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M10 2v7.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V2" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "8.5", y1: "2", x2: "15.5", y2: "2" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7 16h10" })
  ] });
}
function IconSliders(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "4", y1: "21", x2: "4", y2: "14" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "4", y1: "10", x2: "4", y2: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "12", y1: "21", x2: "12", y2: "12" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "12", y1: "8", x2: "12", y2: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "20", y1: "21", x2: "20", y2: "16" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "20", y1: "12", x2: "20", y2: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "1", y1: "14", x2: "7", y2: "14" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "9", y1: "8", x2: "15", y2: "8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "17", y1: "16", x2: "23", y2: "16" })
  ] });
}
function IconMore(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 16, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "5", r: "1", fill: "currentColor", stroke: "none" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "12", r: "1", fill: "currentColor", stroke: "none" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "19", r: "1", fill: "currentColor", stroke: "none" })
  ] });
}
function IconEye(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "12", cy: "12", r: "3" })
  ] });
}
function fileVisual(name) {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "pdf") return { color: "#e5484d", icon: IconPdf };
  if (ext === "docx" || ext === "doc") return { color: "#3b6ef6", icon: IconWord };
  if (ext === "md" || ext === "markdown") return { color: "#8b5cf6", icon: IconMarkdown };
  if (ext === "txt" || ext === "text" || ext === "log" || ext === "json" || ext === "csv") {
    return { color: "#8a919c", icon: IconText };
  }
  return { color: "#10b981", icon: IconGlobe };
}
function docIconStyle(color) {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 32,
    height: 32,
    borderRadius: 8,
    flexShrink: 0,
    color,
    background: `color-mix(in srgb, ${color} 12%, transparent)`
  };
}
function IconFolder(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { ...svgProps(props.size ?? 18, props.color), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" }) });
}
function IconFolderOpen(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { ...svgProps(props.size ?? 18, props.color), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" }) });
}
function IconDownload(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 14, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("polyline", { points: "7 10 12 15 17 10" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("line", { x1: "12", y1: "15", x2: "12", y2: "3" })
  ] });
}
function IconScanText(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { ...svgProps(props.size ?? 18, props.color), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M3 7V5a2 2 0 0 1 2-2h2" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M17 3h2a2 2 0 0 1 2 2v2" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M21 17v2a2 2 0 0 1-2 2h-2" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7 21H5a2 2 0 0 1-2-2v-2" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7 8h8" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7 12h10" }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M7 16h6" })
  ] });
}

// src/ui/client/dialogs.tsx
var import_react2 = require("react");
var import_jsx_runtime3 = require("react/jsx-runtime");
function Toasts(props) {
  if (props.toasts.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: style.toastStack, children: props.toasts.map((toast) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.toast, children: [
    toast.kind === "success" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(IconCheck, { size: 14, color: C.success }) : toast.kind === "error" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(IconX, { size: 14, color: C.danger }) : toast.kind === "warning" ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(IconX, { size: 14, color: "#f5a524" }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { userSelect: "text", whiteSpace: "pre-wrap", wordBreak: "break-word" }, children: toast.text }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.toastClose, onClick: () => props.onDismiss?.(toast.id), "aria-label": "close", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(IconX, { size: 12, color: C.muted }) })
  ] }, toast.id)) });
}
function Modal(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: style.modalBackdrop, onClick: props.onClose, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
    "div",
    {
      style: { ...style.modal, ...props.width !== void 0 ? { width: props.width } : {} },
      onClick: (e) => e.stopPropagation(),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.modalHeader, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { style: { fontSize: 14 }, children: props.title }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.closeButton, onClick: props.onClose, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(IconX, { size: 14 }) })
        ] }),
        props.children
      ]
    }
  ) });
}
function ConfirmDialog(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Modal, { title: props.title, onClose: props.onClose, width: 400, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: { fontSize: 13, margin: "0 0 16px", lineHeight: 1.6 }, children: props.message }),
    props.details !== void 0 && props.details.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { style: { margin: "0 0 16px", padding: "8px 12px 8px 28px", fontSize: 12, lineHeight: 1.8, background: C.surface2, borderRadius: 6 }, children: props.details.map((detail) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("li", { children: detail }, detail)) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { ...style.actionsRow, justifyContent: "flex-end" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.button, onClick: props.onClose, children: "\u2715" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { className: "kb-danger-primary", style: style.primaryDanger, onClick: props.onConfirm, disabled: props.busy === true, children: props.confirmLabel })
    ] })
  ] });
}
function PromptDialog(props) {
  const [value, setValue] = (0, import_react2.useState)(props.initial);
  const [submitting, setSubmitting] = (0, import_react2.useState)(false);
  (0, import_react2.useEffect)(() => {
    if (props.busy !== true) setSubmitting(false);
  }, [props.busy]);
  const submit = () => {
    if (submitting || value.trim().length === 0) return;
    setSubmitting(true);
    props.onOk(value.trim());
  };
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Modal, { title: props.title, onClose: props.onClose, width: 400, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.label }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "input",
        {
          autoFocus: true,
          style: style.input,
          value,
          onChange: (e) => setValue(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") submit();
          }
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { ...style.actionsRow, justifyContent: "flex-end" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.button, onClick: props.onClose, children: "\u2715" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { className: "kb-primary", style: style.primary, disabled: submitting || value.trim().length === 0, onClick: submit, children: "OK" })
    ] })
  ] });
}
function TextDocumentDialog(props) {
  const [title, setTitle] = (0, import_react2.useState)("");
  const [content, setContent] = (0, import_react2.useState)("");
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Modal, { title: props.t("tabText"), onClose: props.onClose, width: 460, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("baseName") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "input",
        {
          autoFocus: true,
          style: style.input,
          value: title,
          placeholder: props.t("textTitlePlaceholder"),
          onChange: (e) => setTitle(e.target.value)
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("textContentLabel") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "textarea",
        {
          style: { ...style.textarea, minHeight: 180 },
          value: content,
          placeholder: props.t("textContentPlaceholder"),
          onChange: (e) => setContent(e.target.value)
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { ...style.actionsRow, justifyContent: "flex-end" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.button, onClick: props.onClose, children: props.t("cancel") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "button",
        {
          className: "kb-primary",
          style: style.primary,
          disabled: props.busy === true || title.trim().length === 0 || content.trim().length === 0,
          onClick: () => props.onCreate(title.trim(), content),
          children: props.t("tabText")
        }
      )
    ] })
  ] });
}
function RestoreBaseDialog(props) {
  const [name, setName] = (0, import_react2.useState)(props.defaultName);
  const [provider, setProvider] = (0, import_react2.useState)("none");
  const [model, setModel] = (0, import_react2.useState)("");
  const [baseUrl, setBaseUrl] = (0, import_react2.useState)("");
  const [apiKey, setApiKey] = (0, import_react2.useState)("");
  const modelChanged = provider !== "none";
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Modal, { title: props.t("rebuildBase"), onClose: props.onClose, width: 460, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: { fontSize: 13, margin: "0 0 16px", lineHeight: 1.6 }, children: props.t("restoreHint") }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("baseName") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { autoFocus: true, style: style.input, value: name, onChange: (e) => setName(e.target.value) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("embeddingModel") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { style: style.input, value: provider, onChange: (e) => {
        const next = e.target.value;
        if (next === "ollama" && baseUrl.trim() === "") setBaseUrl("http://127.0.0.1:11434");
        setProvider(next);
      }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "none", children: props.t("restoreKeepModel") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "openai", children: props.t("providerOpenAI") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "ollama", children: "Ollama" })
      ] })
    ] }),
    modelChanged && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("modelId") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: style.input,
            list: "kb-restore-model-list",
            value: model,
            placeholder: "text-embedding-3-small",
            onChange: (e) => setModel(e.target.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("datalist", { id: "kb-restore-model-list", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "text-embedding-3-small" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "text-embedding-3-large" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "bge-m3" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "bge-large-zh-v1.5" })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("baseUrlLabel") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: style.input,
            value: baseUrl,
            placeholder: provider === "ollama" ? "http://127.0.0.1:11434" : "https://api.openai.com/v1",
            onChange: (e) => setBaseUrl(e.target.value)
          }
        )
      ] }),
      provider === "openai" && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("apiKeyLabel") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { style: style.input, type: "password", value: apiKey, onChange: (e) => setApiKey(e.target.value) })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { ...style.actionsRow, justifyContent: "flex-end" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.button, onClick: props.onClose, children: props.t("cancel") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "button",
        {
          className: "kb-primary",
          style: style.primary,
          disabled: props.busy === true || name.trim().length === 0 || modelChanged && model.trim().length === 0,
          onClick: () => props.onRestore(
            name.trim(),
            modelChanged ? { provider, baseUrl: baseUrl.trim(), model: model.trim(), apiKey: apiKey.trim() } : void 0
          ),
          children: props.t("rebuildBase")
        }
      )
    ] })
  ] });
}
function CreateBaseDialog(props) {
  const [name, setName] = (0, import_react2.useState)("");
  const [description, setDescription] = (0, import_react2.useState)("");
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(Modal, { title: props.t("newBase"), onClose: props.onClose, width: 440, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("baseName") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { autoFocus: true, style: style.input, value: name, onChange: (e) => setName(e.target.value) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: style.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("label", { style: style.label, children: props.t("baseDescription") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("textarea", { style: { ...style.textarea, minHeight: 60 }, value: description, onChange: (e) => setDescription(e.target.value) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { ...style.actionsRow, justifyContent: "flex-end" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: style.button, onClick: props.onClose, children: props.t("cancel") }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
        "button",
        {
          className: "kb-primary",
          style: style.primary,
          disabled: props.busy === true || name.trim().length === 0,
          onClick: () => props.onCreate(name.trim(), description.trim()),
          children: props.t("create")
        }
      )
    ] })
  ] });
}
var FILE_ACCEPT = ".txt,.md,.markdown,.mdx,.csv,.html,.htm,.json,.log,.pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.epub";
var MAX_FILES = 20;
var MAX_UPLOAD_BYTES = 22 * 1024 * 1024;
var SUPPORTED_IMPORT_EXTENSIONS = new Set(FILE_ACCEPT.split(",").map((ext) => ext.slice(1)));
function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("failed to read file"));
    reader.readAsDataURL(file);
  });
}

// src/ui/client/popover.tsx
var import_react3 = require("react");
var import_react_dom = require("react-dom");

// src/ui/client/popover-placement.ts
var VIEWPORT_MARGIN = 8;
var MENU_GAP = 4;
function placePopover(trigger, menu, viewport, align = "start") {
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - menu.width - VIEWPORT_MARGIN);
  const preferredLeft = align === "end" ? trigger.right - menu.width : trigger.left;
  const left = clamp(preferredLeft, VIEWPORT_MARGIN, maxLeft);
  const below = trigger.bottom + MENU_GAP;
  const above = trigger.top - menu.height - MENU_GAP;
  const fitsBelow = below + menu.height <= viewport.height - VIEWPORT_MARGIN;
  const fitsAbove = above >= VIEWPORT_MARGIN;
  const preferredTop = fitsBelow || !fitsAbove ? below : above;
  const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - menu.height - VIEWPORT_MARGIN);
  return { top: clamp(preferredTop, VIEWPORT_MARGIN, maxTop), left };
}
function placeSubmenu(parent, menu, viewport) {
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - menu.width - VIEWPORT_MARGIN);
  const right = parent.right + MENU_GAP;
  const left = parent.left - menu.width - MENU_GAP;
  const preferredLeft = right + menu.width <= viewport.width - VIEWPORT_MARGIN ? right : left >= VIEWPORT_MARGIN ? left : right;
  const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - menu.height - VIEWPORT_MARGIN);
  return {
    top: clamp(parent.top, VIEWPORT_MARGIN, maxTop),
    left: clamp(preferredLeft, VIEWPORT_MARGIN, maxLeft)
  };
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// src/ui/client/popover.tsx
var import_jsx_runtime4 = require("react/jsx-runtime");
var MENU_WIDTH = 220;
function PopoverMenu(props) {
  const [open, setOpen] = (0, import_react3.useState)(false);
  const ref = (0, import_react3.useRef)(null);
  const menuRef = (0, import_react3.useRef)(null);
  const [pos, setPos] = (0, import_react3.useState)(null);
  (0, import_react3.useEffect)(() => {
    if (!open) return;
    const onDocumentClick = (event) => {
      const target = event.target;
      if (ref.current !== null && ref.current.contains(target)) return;
      if (menuRef.current !== null && menuRef.current.contains(target)) return;
      setOpen(false);
    };
    const onScroll = () => setOpen(false);
    const onResize = () => setOpen(false);
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector("button")?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDocumentClick);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onDocumentClick);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);
  const entryShape = props.entries.map((entry) => entry.label ?? "#").join("\0");
  (0, import_react3.useLayoutEffect)(() => {
    if (!open || ref.current === null || menuRef.current === null) return;
    const trigger = ref.current.getBoundingClientRect();
    const menu = menuRef.current.getBoundingClientRect();
    const next = placePopover(
      trigger,
      { width: menu.width, height: menu.height },
      { width: window.innerWidth, height: window.innerHeight },
      props.align
    );
    setPos((current) => current?.top === next.top && current.left === next.left ? current : next);
  }, [open, props.align, entryShape]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && ref.current !== null) {
      const rect = ref.current.getBoundingClientRect();
      setPos(placePopover(
        rect,
        { width: MENU_WIDTH, height: estimateMenuHeight(props.entries) },
        { width: window.innerWidth, height: window.innerHeight },
        props.align
      ));
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { ref, style: { position: "relative", display: "inline-flex" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "span",
      {
        style: { display: "inline-flex" },
        onClick: (e) => {
          e.stopPropagation();
          toggle();
        },
        children: typeof props.trigger === "function" ? props.trigger(open) : props.trigger
      }
    ),
    open && pos !== null && (0, import_react_dom.createPortal)(
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
        "div",
        {
          ref: menuRef,
          style: {
            ...style.menu,
            background: props.background ?? style.menu.background,
            position: "fixed",
            top: pos.top,
            left: pos.left,
            width: MENU_WIDTH,
            maxWidth: "calc(100vw - 16px)",
            // Body-level portal: sit above the whole panel (zIndex 300) so the
            // menu can never be buried by list rows or clipped by a scrollable
            // sidebar's overflow.
            zIndex: 1e3
          },
          onClick: (e) => e.stopPropagation(),
          children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(MenuItems, { entries: props.entries, onCloseAll: () => setOpen(false) })
        }
      ),
      document.body
    )
  ] });
}
function RowMoreMenu(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(PopoverMenu, { align: "end", background: C.surface, entries: props.entries, trigger: (open) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
    "button",
    {
      type: "button",
      className: "kb-iconbtn",
      style: style.iconOnlyButton,
      "aria-label": props.label,
      "aria-expanded": open,
      title: props.label,
      children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(IconMore, {})
    }
  ) });
}
function estimateMenuHeight(entries) {
  let h = 8;
  for (const e of entries) h += e.label === void 0 ? 9 : 36;
  return h;
}
function MenuItems(props) {
  const [openSub, setOpenSub] = (0, import_react3.useState)(null);
  const closeTimer = (0, import_react3.useRef)(null);
  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpenSub(null), 150);
  };
  (0, import_react3.useEffect)(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);
  const openChildren = (entry, element) => {
    if (entry.children === void 0) return;
    const rect = element.getBoundingClientRect();
    setOpenSub({
      key: entry.key,
      position: placeSubmenu(
        rect,
        { width: MENU_WIDTH, height: estimateMenuHeight(entry.children) },
        { width: window.innerWidth, height: window.innerHeight }
      )
    });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: props.entries.map(
    (entry) => entry.label === void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: style.menuSeparator }, entry.key) : /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
      "div",
      {
        style: { position: "relative" },
        onMouseEnter: (event) => {
          if (entry.children !== void 0) {
            cancelClose();
            openChildren(entry, event.currentTarget);
          }
        },
        onMouseLeave: () => {
          if (openSub?.key === entry.key) scheduleClose();
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "button",
            {
              className: "kb-row kb-menuitem",
              style: { ...style.menuItem, ...entry.danger === true ? style.menuItemDanger : {} },
              onClick: (event) => {
                if (entry.children !== void 0) {
                  if (openSub?.key === entry.key) setOpenSub(null);
                  else openChildren(entry, event.currentTarget.parentElement ?? event.currentTarget);
                  return;
                }
                props.onCloseAll();
                entry.onSelect?.();
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { flex: 1, display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }, children: [
                  entry.icon ?? null,
                  entry.label
                ] }),
                entry.children !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { color: "inherit", opacity: 0.55, fontSize: 10 }, children: "\u25B8" })
              ]
            }
          ),
          entry.children !== void 0 && openSub?.key === entry.key && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "div",
            {
              style: {
                ...style.menu,
                position: "fixed",
                top: openSub.position.top,
                left: openSub.position.left,
                width: MENU_WIDTH,
                maxWidth: "calc(100vw - 16px)",
                zIndex: 1001
              },
              onMouseEnter: cancelClose,
              onMouseLeave: scheduleClose,
              children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                MenuItems,
                {
                  entries: entry.children,
                  onCloseAll: () => {
                    cancelClose();
                    setOpenSub(null);
                    props.onCloseAll();
                  }
                }
              )
            }
          )
        ]
      },
      entry.key
    )
  ) });
}
function ContextMenu(props) {
  const ref = (0, import_react3.useRef)(null);
  const onCloseRef = (0, import_react3.useRef)(props.onClose);
  onCloseRef.current = props.onClose;
  (0, import_react3.useEffect)(() => {
    const onDown = (event) => {
      if (ref.current !== null && !ref.current.contains(event.target)) onCloseRef.current();
    };
    const onKey = (event) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    const onScroll = () => onCloseRef.current();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, []);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { ref, style: { ...style.menu, position: "fixed", left: props.x, top: props.y, zIndex: 300 }, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(MenuItems, { entries: props.entries, onCloseAll: props.onClose }) });
}

// src/ui/client/rag-config.tsx
var import_react4 = require("react");

// src/ui/client/form-controls.tsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function FieldRow(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { minWidth: 0 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { fontSize: 13, color: C.text }, children: props.label }),
      props.hint !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { fontSize: 11, color: C.muted, lineHeight: 1.5, marginTop: 2 }, children: props.hint })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { flexShrink: 0 }, children: props.children })
  ] });
}
function Switch(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-checked": props.checked,
      onClick: () => props.onChange(!props.checked),
      style: {
        width: 40,
        height: 22,
        borderRadius: 11,
        border: "none",
        cursor: "pointer",
        padding: 0,
        background: props.checked ? C.accent : C.border,
        position: "relative",
        transition: "background 120ms"
      },
      children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { style: {
        position: "absolute",
        top: 2,
        left: props.checked ? 20 : 2,
        width: 18,
        height: 18,
        borderRadius: 9,
        background: "#fff",
        transition: "left 120ms"
      } })
    }
  );
}

// src/ui/client/rag-config.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
var OWNED_KEYS = [
  // 召回与上下文
  "topK",
  "similarityThreshold",
  "siblingChunks",
  // 高级设置 — parsing and chunking rules
  "smartChunk",
  "semanticChunk",
  "semanticChunkThreshold",
  "chunkTokenLimit",
  "conflictStrategy",
  "urlRefreshHours",
  "resumeInterruptedOnStartup",
  "autoRetrieve",
  "autoRetrieveWeight",
  "chunkSeparator",
  "chunkSize",
  "chunkOverlap",
  "rrfVectorWeight"
];
function RagConfigPanel(props) {
  const { base, globalConfig, api, t, busy, onSaved } = props;
  const initial = { ...globalConfig, ...base.config };
  const [draft, setDraft] = (0, import_react4.useState)({});
  const values = { ...initial, ...draft };
  const [advancedOpen, setAdvancedOpen] = (0, import_react4.useState)(true);
  const [saveError, setSaveError] = (0, import_react4.useState)(null);
  const [saving, setSaving] = (0, import_react4.useState)(false);
  const dirty = OWNED_KEYS.some((key) => values[key] !== initial[key]);
  const usesThreshold = (values.rerankModel ?? "").trim() !== "";
  const patch = (p) => setDraft((prev) => ({ ...prev, ...p }));
  const NUMBER_RANGES = {
    topK: { min: 1, int: true },
    siblingChunks: { min: 0, max: 3, int: true },
    similarityThreshold: { min: 0, max: 1 },
    chunkSize: { min: 1, int: true },
    chunkOverlap: { min: 0, int: true },
    chunkTokenLimit: { min: 0, int: true },
    urlRefreshHours: { min: 0, int: true },
    autoRetrieveWeight: { min: 0, max: 5, int: true },
    rrfVectorWeight: { min: 0.1, max: 5 },
    semanticChunkThreshold: { min: 0, max: 1 }
  };
  const patchNumber = (key, raw) => {
    if (raw.trim() === "") return;
    let n = Number(raw);
    if (!Number.isFinite(n)) return;
    const range = NUMBER_RANGES[key];
    if (range !== void 0) {
      if (range.int === true) n = Math.trunc(n);
      if (n < range.min) n = range.min;
      if (range.max !== void 0 && n > range.max) n = range.max;
    }
    patch({ [key]: n });
  };
  const save = async () => {
    setSaveError(null);
    const overrides = { ...base.config ?? {} };
    for (const key of OWNED_KEYS) {
      if (values[key] === initial[key]) continue;
      if (values[key] === globalConfig[key]) {
        delete overrides[key];
      } else {
        ;
        overrides[key] = values[key];
      }
    }
    setSaving(true);
    try {
      await api.updateBase(base.id, { config: overrides, replaceConfig: true });
      await onSaved();
      setDraft((current) => {
        const next = { ...current };
        for (const key of OWNED_KEYS) {
          if (current[key] === draft[key]) delete next[key];
        }
        return next;
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 16, minHeight: 0 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { ...style.card, flex: 1, overflowY: "auto" }, className: "kb-scroll kb-rag-config", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: C.muted, lineHeight: 1.6, marginBottom: 14 }, children: t("perBaseRetrievalHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("section", { "aria-label": t("retrievalTuning"), style: { marginBottom: 20, padding: "18px 18px 4px", border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface2 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { style: { fontSize: 15, fontWeight: 600, margin: "0 0 18px", color: C.text }, children: t("retrievalTuning") }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Section, { title: t("topK"), hint: t("topKHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          Slider,
          {
            value: values.topK,
            min: 1,
            max: 50,
            step: 1,
            onChange: (v) => patch({ topK: v }),
            minLabel: "1",
            maxLabel: "50",
            format: (v) => String(v)
          }
        ) }),
        usesThreshold && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Section, { title: t("threshold"), hint: t("thresholdHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          Slider,
          {
            value: values.similarityThreshold,
            min: 0,
            max: 1,
            step: 0.01,
            onChange: (v) => patch({ similarityThreshold: v }),
            minLabel: "0.00",
            maxLabel: "1.00",
            format: (v) => v.toFixed(2)
          }
        ) }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Section, { title: t("siblingChunks"), hint: t("siblingChunksHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          Slider,
          {
            value: values.siblingChunks,
            min: 0,
            max: 3,
            step: 1,
            onChange: (v) => patch({ siblingChunks: v }),
            minLabel: "0",
            maxLabel: "3",
            format: (v) => String(v)
          }
        ) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { borderTop: `1px solid ${C.border}`, paddingTop: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("button", { style: style.accordionHeader, onClick: () => setAdvancedOpen((v) => !v), children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: t("advancedSettings") }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { color: C.muted, fontSize: 12 }, children: advancedOpen ? "\u25BE" : "\u25B8" })
        ] }),
        advancedOpen && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 12, paddingTop: 10 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("smartChunk"), hint: t("smartChunkHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Switch, { checked: values.smartChunk, onChange: (v) => patch({ smartChunk: v }) }) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("semanticChunk"), hint: t("semanticChunkHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Switch, { checked: values.semanticChunk, onChange: (v) => patch({ semanticChunk: v }) }) }),
          values.semanticChunk && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("semanticChunkThreshold"), hint: t("semanticChunkThresholdHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              min: 0,
              max: 1,
              step: 0.05,
              value: values.semanticChunkThreshold,
              onChange: (e) => patchNumber("semanticChunkThreshold", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("chunkTokenLimit"), hint: t("chunkTokenLimitHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              min: 0,
              value: values.chunkTokenLimit,
              onChange: (e) => patchNumber("chunkTokenLimit", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("conflictStrategy"), hint: t("conflictStrategyHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "select",
            {
              style: { ...style.input, width: 140 },
              value: values.conflictStrategy,
              onChange: (e) => patch({ conflictStrategy: e.target.value }),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("option", { value: "rename", children: t("conflictRename") }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("option", { value: "replace", children: t("conflictReplace") }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("option", { value: "keep", children: t("conflictKeep") })
              ]
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("urlRefreshHours"), hint: t("urlRefreshHoursHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              min: 0,
              value: values.urlRefreshHours,
              onChange: (e) => patchNumber("urlRefreshHours", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("resumeInterrupted"), hint: t("resumeInterruptedHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              type: "checkbox",
              checked: values.resumeInterruptedOnStartup,
              onChange: (e) => patch({ resumeInterruptedOnStartup: e.target.checked })
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("autoRetrieve"), hint: t("autoRetrieveHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              type: "checkbox",
              checked: values.autoRetrieve,
              onChange: (e) => patch({ autoRetrieve: e.target.checked })
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("autoRetrieveWeight"), hint: t("autoRetrieveWeightHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              min: 0,
              max: 5,
              value: values.autoRetrieveWeight,
              onChange: (e) => patchNumber("autoRetrieveWeight", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("chunkSeparator"), hint: t("chunkSeparatorHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 140 },
              value: values.chunkSeparator,
              onChange: (e) => patch({ chunkSeparator: e.target.value })
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("chunkSize"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              value: values.chunkSize,
              onChange: (e) => patchNumber("chunkSize", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("chunkOverlap"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              value: values.chunkOverlap,
              onChange: (e) => patchNumber("chunkOverlap", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(FieldRow, { label: t("rrfVectorWeight"), hint: t("rrfVectorWeightHint"), children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "input",
            {
              style: { ...style.input, width: 100 },
              type: "number",
              step: "0.1",
              min: "0.1",
              max: "5",
              value: values.rrfVectorWeight,
              onChange: (e) => patchNumber("rrfVectorWeight", e.target.value)
            }
          ) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: style.warningHint, children: t("chunkChangeWarning") })
        ] })
      ] })
    ] }),
    saveError !== null && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { ...style.error, marginBottom: 8 }, children: saveError }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1px solid ${C.border}`, paddingTop: 10 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
        "button",
        {
          style: { ...style.ghostButton, opacity: dirty ? 1 : 0.45 },
          disabled: !dirty || busy || saving,
          onClick: () => setDraft({}),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(IconRefresh, { size: 13 }),
            t("reset")
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { className: "kb-primary", style: style.primary, disabled: !dirty || busy || saving, onClick: () => void save(), children: saving ? t("saving") : t("save") })
    ] })
  ] });
}
function Section(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { marginBottom: 18 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 13, fontWeight: 600, color: C.text }, children: props.title }),
    props.hint !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: C.muted, lineHeight: 1.5, marginTop: 2, marginBottom: 8 }, children: props.hint }),
    props.children
  ] });
}
function Slider(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
      "input",
      {
        type: "range",
        min: props.min,
        max: props.max,
        step: props.step,
        value: props.value,
        onChange: (e) => props.onChange(Number(e.target.value)),
        style: { width: "100%" }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", fontSize: 11, color: C.muted }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: props.minLabel }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { color: C.text, fontWeight: 600 }, children: props.format(props.value) }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: props.maxLabel })
    ] })
  ] });
}

// src/ui/client/KnowledgeSection.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
if (typeof document !== "undefined" && document.getElementById("kb-panel-styles") === null) {
  const el = document.createElement("style");
  el.id = "kb-panel-styles";
  el.textContent = PANEL_CSS;
  document.head.appendChild(el);
}
var PREVIEW_RAW_TEXT_LIMIT = 2e5;
var PREVIEW_CHUNK_LIMIT = 500;
var PDF_PREVIEW_MAX_BYTES = 100 * 1024 * 1024;
var EXIT_FALLBACK_MS = 220;
function KnowledgePanel(props) {
  const [closing, setClosing] = (0, import_react5.useState)(false);
  const pending = (0, import_react5.useRef)(false);
  const timer = (0, import_react5.useRef)(void 0);
  const { onClose } = props;
  const finish = (0, import_react5.useCallback)(() => {
    if (timer.current !== void 0) {
      window.clearTimeout(timer.current);
      timer.current = void 0;
    }
    onClose();
  }, [onClose]);
  const close = (0, import_react5.useCallback)(() => {
    if (pending.current) return;
    pending.current = true;
    setClosing(true);
    timer.current = window.setTimeout(finish, EXIT_FALLBACK_MS);
  }, [finish]);
  (0, import_react5.useEffect)(() => () => {
    if (timer.current !== void 0) {
      window.clearTimeout(timer.current);
      timer.current = void 0;
    }
  }, []);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    "div",
    {
      className: closing ? "kb-panel-out" : "kb-panel-in",
      style: style.panelWrap,
      onAnimationEnd: closing ? (event) => {
        if (event.animationName === "kb-slide-out") finish();
      } : void 0,
      children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        PanelBody,
        {
          api: props.api,
          t: props.t,
          onClose: close,
          projectName: props.projectName
        }
      )
    }
  );
}
function PanelBody(props) {
  const { api, t, onClose } = props;
  const projectName = props.projectName ?? "";
  const [bases, setBases] = (0, import_react5.useState)([]);
  const [filter, setFilter] = (0, import_react5.useState)("");
  const [selectedBaseId, setSelectedBaseId] = (0, import_react5.useState)(null);
  const [ragOpen, setRagOpen] = (0, import_react5.useState)(false);
  const [recallOpen, setRecallOpen] = (0, import_react5.useState)(false);
  const [documents, setDocuments] = (0, import_react5.useState)([]);
  const [chunks, setChunks] = (0, import_react5.useState)([]);
  const [rawText, setRawText] = (0, import_react5.useState)(null);
  const [rawTextTruncated, setRawTextTruncated] = (0, import_react5.useState)(false);
  const [selectedDocId, setSelectedDocId] = (0, import_react5.useState)(null);
  const [currentDirectoryId, setCurrentDirectoryId] = (0, import_react5.useState)(null);
  const [detailMode, setDetailMode] = (0, import_react5.useState)("preview");
  const [checkedDocIds, setCheckedDocIds] = (0, import_react5.useState)(/* @__PURE__ */ new Set());
  const [globalConfig, setGlobalConfig] = (0, import_react5.useState)(null);
  const [stats, setStats] = (0, import_react5.useState)(null);
  const [searchQuery, setSearchQuery] = (0, import_react5.useState)("");
  const [hits, setHits] = (0, import_react5.useState)([]);
  const [searchMeta, setSearchMeta] = (0, import_react5.useState)(null);
  const [pendingActions, setPendingActions] = (0, import_react5.useState)(0);
  const busy = pendingActions > 0;
  const [toasts, setToasts] = (0, import_react5.useState)([]);
  const [dialog, setDialog] = (0, import_react5.useState)(null);
  const [recallHistory, setRecallHistory] = (0, import_react5.useState)([]);
  const [contextMenu, setContextMenu] = (0, import_react5.useState)(null);
  const [optimisticProcessing, setOptimisticProcessing] = (0, import_react5.useState)(/* @__PURE__ */ new Set());
  const [docLimit, setDocLimit] = (0, import_react5.useState)(100);
  const [navWidth, setNavWidth] = (0, import_react5.useState)(272);
  const [sidePanelWidth, setSidePanelWidth] = (0, import_react5.useState)(460);
  const [dragOver, setDragOver] = (0, import_react5.useState)(false);
  const dragDepth = (0, import_react5.useRef)(0);
  const fileInputRef = (0, import_react5.useRef)(null);
  const dirInputRef = (0, import_react5.useRef)(null);
  const [, setNowTick] = (0, import_react5.useState)(0);
  (0, import_react5.useEffect)(() => {
    const timer = window.setInterval(() => setNowTick((t2) => t2 + 1), 6e4);
    return () => window.clearInterval(timer);
  }, []);
  const notify = (0, import_react5.useCallback)((kind, text) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, kind, text }]);
    if (kind === "error" || kind === "warning") return;
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 3200);
  }, []);
  const dismissToast = (0, import_react5.useCallback)((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);
  const run = (0, import_react5.useCallback)(async (fn) => {
    setPendingActions((count) => count + 1);
    try {
      await fn();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    } finally {
      setPendingActions((count) => count - 1);
    }
  }, [notify]);
  const refreshBases = (0, import_react5.useCallback)(async () => {
    const [nextBases, nextConfig] = await Promise.all([
      api.listBases(),
      api.getConfig()
    ]);
    setBases(nextBases);
    setGlobalConfig(nextConfig);
  }, [api]);
  (0, import_react5.useEffect)(() => {
    void run(refreshBases);
  }, [run, refreshBases]);
  const onNavResizeStart = (0, import_react5.useCallback)((event) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = navWidth;
    const onMove = (ev) => {
      setNavWidth(Math.min(360, Math.max(220, startWidth + (ev.clientX - startX))));
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [navWidth]);
  const onSideResizeStart = (0, import_react5.useCallback)((event) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidePanelWidth;
    const onMove = (ev) => {
      setSidePanelWidth(Math.min(680, Math.max(360, startWidth - (ev.clientX - startX))));
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [sidePanelWidth]);
  const activeBaseId = (0, import_react5.useRef)(null);
  const baseRowsSeq = (0, import_react5.useRef)(0);
  const navSeq = (0, import_react5.useRef)(0);
  const searchSeq = (0, import_react5.useRef)(0);
  const fetchBaseRows = (0, import_react5.useCallback)(async (id) => {
    if (activeBaseId.current !== id) return void 0;
    const seq = ++baseRowsSeq.current;
    const [docs, stats2] = await Promise.all([api.listDocuments(id), api.stats(id)]);
    if (seq !== baseRowsSeq.current || activeBaseId.current !== id) return void 0;
    setDocuments(docs);
    setStats(stats2);
    return docs;
  }, [api]);
  const selectBase = (0, import_react5.useCallback)(async (id) => {
    navSeq.current += 1;
    searchSeq.current += 1;
    activeBaseId.current = id;
    setSelectedBaseId(id);
    setDocuments([]);
    setStats(null);
    setSelectedDocId(null);
    setCurrentDirectoryId(null);
    setCheckedDocIds(/* @__PURE__ */ new Set());
    setChunks([]);
    setRawText(null);
    setRawTextTruncated(false);
    setHits([]);
    setSearchMeta(null);
    setRagOpen(false);
    setRecallOpen(false);
    setDocLimit(100);
    await run(async () => {
      await fetchBaseRows(id);
    });
  }, [fetchBaseRows, run]);
  (0, import_react5.useEffect)(() => {
    if (selectedBaseId !== null) return;
    const first = bases[0];
    if (first === void 0) return;
    void selectBase(first.id);
  }, [bases, selectedBaseId, selectBase]);
  const openDocument = (0, import_react5.useCallback)(async (id, mode) => {
    const seq = ++navSeq.current;
    setSelectedDocId(id);
    setDetailMode(mode);
    setChunks([]);
    setRawText(null);
    setRawTextTruncated(false);
    const known = documents.find((doc) => doc.id === id);
    const pdfPreview = known?.sourceType === "file" && (known.fileName ?? "").toLowerCase().endsWith(".pdf");
    await run(async () => {
      const [doc, chunkList] = await Promise.all([
        api.getDocument(id, { rawTextLimit: pdfPreview ? 0 : PREVIEW_RAW_TEXT_LIMIT }),
        api.listChunks(id, PREVIEW_CHUNK_LIMIT)
      ]);
      if (seq !== navSeq.current) return;
      setChunks(chunkList);
      setRawText(doc.rawText ?? null);
      setRawTextTruncated(doc.rawTextTruncated === true);
      if (doc.processing !== void 0) setDocuments((current) => current.map((row) => row.id === id ? { ...row, processing: doc.processing } : row));
    });
  }, [api, run, documents]);
  const loadMoreChunks = (0, import_react5.useCallback)(async () => {
    if (selectedDocId === null) return;
    const seq = navSeq.current;
    await run(async () => {
      const more = await api.listChunks(selectedDocId, chunks.length + PREVIEW_CHUNK_LIMIT);
      if (seq !== navSeq.current) return;
      setChunks(more);
    });
  }, [api, run, selectedDocId, chunks.length]);
  const drillIntoDirectory = (0, import_react5.useCallback)((directoryId) => {
    setSelectedDocId(null);
    setCurrentDirectoryId(directoryId);
    setCheckedDocIds(/* @__PURE__ */ new Set());
    setDocLimit(100);
  }, []);
  const navigateUp = (0, import_react5.useCallback)(() => {
    const current = currentDirectoryId !== null ? documents.find((doc) => doc.id === currentDirectoryId) : void 0;
    setCurrentDirectoryId(current?.parentDirectoryId ?? null);
    setCheckedDocIds(/* @__PURE__ */ new Set());
    setDocLimit(100);
  }, [currentDirectoryId, documents]);
  const reloadDocuments = (0, import_react5.useCallback)(async () => {
    if (selectedBaseId === null) return;
    const next = await fetchBaseRows(selectedBaseId);
    await refreshBases();
    if (activeBaseId.current === selectedBaseId && next?.some((doc) => doc.status === "processing" || doc.status === "pending")) {
      setPollKick((kick) => kick + 1);
    }
  }, [fetchBaseRows, refreshBases, selectedBaseId]);
  const [pollKick, setPollKick] = (0, import_react5.useState)(0);
  (0, import_react5.useEffect)(() => {
    if (selectedBaseId === null) return;
    let disposed = false;
    let timer;
    let previousActiveIds = /* @__PURE__ */ new Set();
    let keepPolling = false;
    const handledTerminalIds = /* @__PURE__ */ new Set();
    const poll = async () => {
      try {
        const entries = await api.getIndexingStatus();
        if (disposed || activeBaseId.current !== selectedBaseId) return;
        const scoped = entries.filter((entry) => entry.baseId === selectedBaseId);
        const byId = new Map(scoped.filter((entry) => entry.status === void 0 || entry.status === "running").map((entry) => [entry.docId, entry]));
        const activeIds = new Set(byId.keys());
        for (const id of activeIds) handledTerminalIds.delete(id);
        const terminal = scoped.filter((entry) => !activeIds.has(entry.docId) && !handledTerminalIds.has(entry.docId));
        const finished = terminal.length > 0 || [...previousActiveIds].some((id) => !activeIds.has(id));
        keepPolling = activeIds.size > 0 || finished;
        if (finished || !sameSet(previousActiveIds, activeIds)) {
          const [, nextBases] = await Promise.all([
            fetchBaseRows(selectedBaseId),
            finished ? api.listBases() : void 0
          ]);
          if (disposed || activeBaseId.current !== selectedBaseId) return;
          if (nextBases !== void 0) setBases(nextBases);
          for (const entry of terminal) handledTerminalIds.add(entry.docId);
        }
        previousActiveIds = activeIds;
        keepPolling = activeIds.size > 0;
        setDocuments((current) => {
          let dirty = false;
          const next = current.map((doc) => {
            const entry = byId.get(doc.id);
            const live = entry !== void 0 && (doc.status === "processing" || doc.status === "pending");
            if (!live) {
              if (doc.indexingPhase === void 0) return doc;
              dirty = true;
              return { ...doc, indexingPhase: void 0, indexingProgress: void 0, processingProgress: void 0 };
            }
            if (doc.indexingPhase === entry.phase && doc.indexingProgress === entry.progress && doc.processingProgress === entry.processingProgress) return doc;
            dirty = true;
            return { ...doc, indexingPhase: entry.phase, indexingProgress: entry.progress, processingProgress: entry.processingProgress };
          });
          return dirty ? next : current;
        });
      } catch {
      }
      if (!disposed && keepPolling) {
        timer = window.setTimeout(() => {
          void poll();
        }, 800);
      }
    };
    void poll();
    return () => {
      disposed = true;
      if (timer !== void 0) window.clearTimeout(timer);
    };
  }, [api, selectedBaseId, fetchBaseRows, pollKick]);
  const createBase = (0, import_react5.useCallback)(async (name, description) => {
    await run(async () => {
      const created = await api.createBase(name, description);
      notify("success", `${t("newBase")}: ${name}`);
      setDialog(null);
      await refreshBases();
      await selectBase(created.id);
    });
  }, [api, run, refreshBases, selectBase, notify, t]);
  const renameBase = (0, import_react5.useCallback)(async (base, name) => {
    await run(async () => {
      await api.updateBase(base.id, { name, description: base.description });
      notify("success", t("save"));
      setDialog(null);
      await refreshBases();
    });
  }, [api, run, refreshBases, notify, t]);
  const removeBase = (0, import_react5.useCallback)(async (base) => {
    await run(async () => {
      await api.deleteBase(base.id);
      notify("success", `${t("delete")}: ${base.name}`);
      if (activeBaseId.current === base.id) {
        activeBaseId.current = null;
        navSeq.current += 1;
        searchSeq.current += 1;
        setSelectedBaseId(null);
        setDocuments([]);
        setChunks([]);
        setRawText(null);
        setHits([]);
        setStats(null);
      }
      setDialog(null);
      await refreshBases();
    });
  }, [api, run, refreshBases, notify, t]);
  const saveBaseConfig = (0, import_react5.useCallback)(async () => {
    await reloadDocuments();
    notify("success", t("save"));
  }, [notify, reloadDocuments, t]);
  const onImported = (0, import_react5.useCallback)((label) => {
    notify("success", `${label} ${t("uploaded")}`);
    setDialog(null);
    void run(reloadDocuments);
  }, [notify, run, reloadDocuments, t]);
  const promptForUrl = (0, import_react5.useCallback)(() => {
    if (selectedBaseId === null) return;
    setDialog({ kind: "addUrl" });
  }, [selectedBaseId]);
  const addUrl = (0, import_react5.useCallback)((url) => {
    if (selectedBaseId === null) return;
    const trimmed = url.trim();
    if (trimmed === "") return;
    void run(async () => {
      try {
        await api.addUrlDocument(selectedBaseId, trimmed, currentDirectoryId ?? void 0);
        onImported(trimmed);
      } catch (err) {
        notify("error", err instanceof Error ? err.message : String(err));
      }
    });
  }, [api, run, onImported, notify, selectedBaseId, currentDirectoryId]);
  const promptForPath = (0, import_react5.useCallback)(() => {
    if (selectedBaseId === null) return;
    setDialog({ kind: "addPath" });
  }, [selectedBaseId]);
  const notifySync = (0, import_react5.useCallback)((label, sync) => {
    const parts = [];
    if (sync.created > 0) parts.push(`${t("syncCreated")} ${sync.created}`);
    if (sync.updated > 0) parts.push(`${t("syncUpdated")} ${sync.updated}`);
    if (sync.deleted > 0) parts.push(`${t("syncDeleted")} ${sync.deleted}`);
    if (sync.unchanged > 0) parts.push(`${t("syncUnchanged")} ${sync.unchanged}`);
    if (sync.failed > 0) parts.push(`${t("syncFailed")} ${sync.failed}`);
    const summary = parts.join(" \xB7 ");
    if (sync.failed > 0) {
      const first = sync.items.find((item) => item.action === "failed" && item.error !== void 0);
      notify("warning", `${label} \xB7 ${summary}${first?.error !== void 0 ? ` \u2014 ${first.relativePath}: ${first.error.message}` : ""}`);
      return;
    }
    if (sync.created + sync.updated + sync.deleted === 0) {
      notify("info", `${label} \xB7 ${t("syncNoChanges")}${sync.unchanged > 0 ? ` (${t("syncUnchanged")} ${sync.unchanged})` : ""}`);
      return;
    }
    notify("success", `${label} \xB7 ${summary}`);
  }, [notify, t]);
  const addPath = (0, import_react5.useCallback)((path) => {
    if (selectedBaseId === null) return;
    const trimmed = path.trim();
    if (trimmed === "") return;
    void run(async () => {
      try {
        const result = await api.importFromPath(selectedBaseId, trimmed);
        setDialog(null);
        if (result.sync !== void 0) {
          notifySync(t("tabPath"), result.sync);
        } else if (result.errors.length > 0) {
          notify("warning", t("pathImportPartial").replace("{count}", String(result.imported)).replace("{errors}", String(result.errors.length)));
        } else {
          notify("success", `${t("tabPath")}: ${result.imported}`);
        }
        await refreshBases();
        await reloadDocuments();
      } catch (err) {
        notify("error", err instanceof Error ? err.message : String(err));
      }
    });
  }, [api, run, refreshBases, reloadDocuments, notify, notifySync, selectedBaseId, t]);
  const promptForSourcePath = (0, import_react5.useCallback)((source) => {
    if (selectedBaseId === null) return;
    if (source.sourcePath === void 0) return;
    setDialog({ kind: "editSourcePath", sourceId: source.sourceId, initial: source.sourcePath });
  }, [selectedBaseId]);
  const editSourcePath = (0, import_react5.useCallback)((sourceId, path) => {
    if (selectedBaseId === null) return;
    const trimmed = path.trim();
    if (trimmed === "") return;
    void run(async () => {
      try {
        const result = await api.setBaseSourcePath(selectedBaseId, sourceId, trimmed);
        setDialog(null);
        notify("success", `${t("sourcePathEdit")}: ${result.set}`);
        await refreshBases();
      } catch (err) {
        notify("error", err instanceof Error ? err.message : String(err));
      }
    });
  }, [api, run, refreshBases, notify, selectedBaseId, t]);
  const addText = (0, import_react5.useCallback)((title, content) => {
    if (selectedBaseId === null) return;
    void run(async () => {
      try {
        await api.addTextDocument(selectedBaseId, title, content, currentDirectoryId ?? void 0);
        setDialog(null);
        notify("success", `${t("tabText")}: ${title}`);
        await reloadDocuments();
      } catch (err) {
        notify("error", err instanceof Error ? err.message : String(err));
      }
    });
  }, [api, run, notify, reloadDocuments, selectedBaseId, currentDirectoryId, t]);
  const [pendingConflict, setPendingConflict] = (0, import_react5.useState)(null);
  const [pendingResolution, setPendingResolution] = (0, import_react5.useState)(null);
  const reportImportFailure = (0, import_react5.useCallback)((err) => {
    notify("error", err instanceof Error ? err.message : String(err));
  }, [notify]);
  const runFileImport = (0, import_react5.useCallback)(async (files, conflict, target = { baseId: selectedBaseId, parentDirectoryId: currentDirectoryId ?? void 0 }) => {
    const { baseId, parentDirectoryId } = target;
    if (baseId === null || files.length === 0) return;
    const oversized = files.filter((file) => file.size > MAX_UPLOAD_BYTES);
    const accepted = files.filter((file) => file.size <= MAX_UPLOAD_BYTES);
    for (const file of oversized) notify("warning", t("fileTooLarge").replace("{name}", file.name));
    if (accepted.length === 0) return;
    const nameOf = (file) => file.webkitRelativePath || file.name;
    if (conflict === void 0) {
      const detect = await api.addFiles(baseId, accepted.map((file) => ({ fileName: nameOf(file) })), "detect", parentDirectoryId);
      if (detect.status === "conflicts") {
        setPendingConflict({ files: accepted, conflicts: detect.conflicts, target });
        return;
      }
    }
    const effective = conflict ?? "rename";
    notify("info", `${accepted.length} ${t("uploaded")}\u2026`);
    let failed = 0;
    let skipped = 0;
    let firstError = "";
    for (const file of accepted) {
      try {
        const contentBase64 = await readFileAsBase64(file);
        const result = await api.addFileDocument(baseId, nameOf(file), file.type || "application/octet-stream", contentBase64, effective, parentDirectoryId);
        if (result.skipped === true) skipped += 1;
      } catch (err) {
        failed += 1;
        if (firstError === "") firstError = err instanceof Error ? err.message : String(err);
      }
    }
    await reloadDocuments();
    const imported = accepted.length - failed - skipped;
    if (failed === 0 && skipped === 0) {
      notify("success", `${accepted.length} ${t("uploaded")}`);
    } else {
      if (imported > 0) notify("success", `${imported}/${accepted.length} ${t("uploaded")}`);
      if (skipped > 0) notify("warning", `${skipped} ${t("conflictSkipped")}`);
      if (failed > 0) notify("error", `${failed} ${t("importFailed")}: ${firstError}`);
    }
  }, [api, notify, reloadDocuments, selectedBaseId, currentDirectoryId, t]);
  const resolveConflict = (0, import_react5.useCallback)((resolution) => {
    if (pendingConflict === null || pendingResolution !== null) return;
    const { files, target } = pendingConflict;
    setPendingConflict(null);
    if (resolution !== "cancel") {
      setPendingResolution(resolution);
      void runFileImport(files, resolution, target).finally(() => setPendingResolution(null)).catch(reportImportFailure);
    }
  }, [pendingConflict, pendingResolution, runFileImport]);
  const dragCarriesFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes("Files");
  const handleDragEnter = (0, import_react5.useCallback)((event) => {
    if (!dragCarriesFiles(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragOver(true);
  }, []);
  const handleDragOver = (0, import_react5.useCallback)((event) => {
    if (dragCarriesFiles(event)) event.preventDefault();
  }, []);
  const handleDragLeave = (0, import_react5.useCallback)(() => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  }, []);
  const handleDrop = (0, import_react5.useCallback)((event) => {
    if (!dragCarriesFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    if (files.length > MAX_FILES) {
      notify("warning", t("tooManyFiles").replace("{count}", String(MAX_FILES)));
      return;
    }
    const supported = files.filter((file) => {
      const dot = file.name.lastIndexOf(".");
      const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : "";
      return SUPPORTED_IMPORT_EXTENSIONS.has(ext);
    });
    if (supported.length === 0) {
      notify("warning", t("noSupportedFiles"));
      return;
    }
    if (supported.length < files.length) {
      notify("warning", t("unsupportedFilesSkipped").replace("{count}", String(files.length - supported.length)));
    }
    void runFileImport(supported).catch(reportImportFailure);
  }, [runFileImport, notify, t]);
  const runDirectoryImport = (0, import_react5.useCallback)(async (files) => {
    if (selectedBaseId === null || files.length === 0) return;
    const supported = files.filter((file) => {
      const rel2 = file.webkitRelativePath || file.name;
      if (rel2.split("/").some((segment) => segment.startsWith("."))) return false;
      const dot = file.name.lastIndexOf(".");
      const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : "";
      return SUPPORTED_IMPORT_EXTENSIONS.has(ext);
    });
    const skippedCount = files.length - supported.length;
    if (supported.length === 0) {
      notify("warning", t("noSupportedFiles"));
      return;
    }
    const rel = (file) => file.webkitRelativePath || file.name;
    const segments = (file) => rel(file).split("/");
    const rootName = segments(supported[0])[0] ?? "folder";
    notify("info", `${t("tabDir")}: ${supported.length} ${t("uploaded")}\u2026`);
    let oversizedCount = 0;
    let submitted = 0;
    let failed = 0;
    let firstError = "";
    try {
      const dirPaths = /* @__PURE__ */ new Set();
      for (const file of supported) {
        const parts = segments(file);
        for (let i = 1; i < parts.length - 1; i += 1) dirPaths.add(parts.slice(0, i + 1).join("/"));
      }
      const sortedDirs = [...dirPaths].sort((a, b) => a.split("/").length - b.split("/").length);
      const dirId = /* @__PURE__ */ new Map();
      const root = await api.createDirectory(selectedBaseId, rootName, currentDirectoryId ?? void 0);
      dirId.set(rootName, root.id);
      for (const dirPath of sortedDirs) {
        const parts = dirPath.split("/");
        const parentPath = parts.slice(0, -1).join("/");
        const created = await api.createDirectory(selectedBaseId, parts[parts.length - 1], dirId.get(parentPath));
        dirId.set(dirPath, created.id);
      }
      for (const file of supported) {
        if (file.size > MAX_UPLOAD_BYTES) {
          oversizedCount += 1;
          notify("warning", t("fileTooLarge").replace("{name}", file.name));
          continue;
        }
        const parts = segments(file);
        const dirPath = parts.slice(0, -1).join("/");
        const parentId = dirPath === rootName || dirPath === "" ? root.id : dirId.get(dirPath);
        try {
          const contentBase64 = await readFileAsBase64(file);
          await api.addFileDocument(selectedBaseId, file.name, file.type || "application/octet-stream", contentBase64, void 0, parentId);
          submitted += 1;
        } catch (err) {
          failed += 1;
          if (firstError === "") firstError = err instanceof Error ? err.message : String(err);
        }
      }
      if (oversizedCount > 0) {
        notify("warning", t("fileTooLarge").replace("{name}", `${oversizedCount} files`));
      }
      if (failed > 0) {
        notify("warning", `${submitted}/${supported.length - oversizedCount} ${t("uploaded")}`);
        notify("error", `${failed} ${t("importFailed")}: ${firstError}`);
      }
    } catch (err) {
      notify("error", err instanceof Error ? err.message : String(err));
    }
    await reloadDocuments();
    if (submitted > 0) notify("success", `${submitted} ${t("uploaded")}`);
    if (skippedCount > 0) notify("info", t("skippedFiles").replace("{count}", String(skippedCount)));
  }, [api, notify, reloadDocuments, selectedBaseId, currentDirectoryId, t]);
  const removeDocument = (0, import_react5.useCallback)(async (doc, recursive = false) => {
    await run(async () => {
      if (!recursive) {
        const impact = await api.getDeleteImpact(doc.id);
        if (impact.requiresRecursive) {
          setDialog({ kind: "confirmCascadeDelete", doc, impact });
          return;
        }
      }
      await api.deleteDocument(doc.id, recursive);
      notify("success", `${t("delete")}: ${doc.title}`);
      if (selectedDocId === doc.id) {
        setChunks([]);
        setRawText(null);
        setRawTextTruncated(false);
        setSelectedDocId(null);
      }
      setDialog(null);
      await reloadDocuments();
    });
  }, [api, run, reloadDocuments, notify, selectedDocId, t]);
  const collectSubtreeIds = (0, import_react5.useCallback)((rootId) => {
    const ids = [];
    const walk = (parentId) => {
      for (const doc of documents) {
        if (doc.parentDirectoryId === parentId) {
          ids.push(doc.id);
          walk(doc.id);
        }
      }
    };
    walk(rootId);
    return [rootId, ...ids];
  }, [documents]);
  const outermostSelectedIds = (0, import_react5.useCallback)((ids) => {
    const selected = new Set(ids);
    const byId = new Map(documents.map((doc) => [doc.id, doc]));
    return ids.filter((id) => {
      let parentId = byId.get(id)?.parentDirectoryId;
      while (parentId !== void 0) {
        if (selected.has(parentId)) return false;
        parentId = byId.get(parentId)?.parentDirectoryId;
      }
      return true;
    });
  }, [documents]);
  const cascadeImpactDetails = (0, import_react5.useCallback)((impacts) => {
    const sum = (pick) => impacts.reduce((total, impact) => total + pick(impact), 0);
    return [
      `${t("cascadeImpactDirectories")}: ${sum((impact) => impact.directories)}`,
      `${t("cascadeImpactFiles")}: ${sum((impact) => impact.files)}`,
      `${t("cascadeImpactChunks")}: ${sum((impact) => impact.chunks)}`,
      `${t("cascadeImpactSnapshots")}: ${sum((impact) => impact.rawSnapshots)}`
    ];
  }, [t]);
  const reindexDoc = (0, import_react5.useCallback)(async (doc, mode) => {
    const optimisticIds = collectSubtreeIds(doc.id);
    setOptimisticProcessing((prev) => /* @__PURE__ */ new Set([...prev, ...optimisticIds]));
    setPollKick((kick) => kick + 1);
    await run(async () => {
      const result = await api.reindexDocument(doc.id, mode);
      if (result.sync !== void 0) notifySync(`${t("reindexDone")}: ${doc.title}`, result.sync);
      else notify("success", `${t("reindexDone")}: ${doc.title}`);
      await reloadDocuments();
    });
    setOptimisticProcessing((prev) => {
      const next = new Set(prev);
      for (const id of optimisticIds) next.delete(id);
      return next;
    });
  }, [api, run, reloadDocuments, notify, notifySync, t, collectSubtreeIds]);
  const refreshUrlDoc = (0, import_react5.useCallback)(async (doc) => {
    await run(async () => {
      const result = await api.refreshUrlDocument(doc.id);
      notify("success", result.changed ? `${t("urlRefreshed")}: ${doc.title}` : `${t("urlUnchanged")}: ${doc.title}`);
      if (selectedDocId === doc.id) {
        setChunks([]);
        setRawText(null);
        setRawTextTruncated(false);
        setSelectedDocId(null);
      }
      await reloadDocuments();
    });
  }, [api, run, reloadDocuments, notify, selectedDocId, t]);
  const cancelProcessing = (0, import_react5.useCallback)(async (doc) => {
    try {
      const result = await api.cancelProcessing(doc.id);
      if (result.cancelled) notify("info", `${t("cancel")}: ${doc.title}`);
      await reloadDocuments();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : String(error));
    }
  }, [api, notify, reloadDocuments, t]);
  const visibleDocuments = documents.filter((doc) => (doc.parentDirectoryId ?? null) === currentDirectoryId);
  const renderedDocuments = visibleDocuments.slice(0, docLimit);
  const checkedDocs = renderedDocuments.filter((doc) => checkedDocIds.has(doc.id));
  const allChecked = renderedDocuments.length > 0 && checkedDocs.length === renderedDocuments.length;
  const someChecked = checkedDocs.length > 0 && !allChecked;
  const toggleDoc = (0, import_react5.useCallback)((id, next) => {
    setCheckedDocIds((prev) => {
      const nextSet = new Set(prev);
      if (next) nextSet.add(id);
      else nextSet.delete(id);
      return nextSet;
    });
  }, []);
  const toggleAll = (0, import_react5.useCallback)(() => {
    setCheckedDocIds(allChecked ? /* @__PURE__ */ new Set() : new Set(renderedDocuments.map((doc) => doc.id)));
  }, [allChecked, renderedDocuments]);
  const bulkReindex = (0, import_react5.useCallback)(async () => {
    const reindexable = checkedDocs.filter((doc) => doc.status !== "processing");
    const skipped = checkedDocs.length - reindexable.length;
    if (reindexable.length === 0) {
      notify("warning", t("bulkReindexNone"));
      return;
    }
    const optimisticIds = reindexable.flatMap((doc) => collectSubtreeIds(doc.id));
    setOptimisticProcessing((prev) => /* @__PURE__ */ new Set([...prev, ...optimisticIds]));
    setPollKick((kick) => kick + 1);
    await run(async () => {
      const result = await api.reindexDocuments(reindexable.map((doc) => doc.id));
      const totalSkipped = skipped + (result.skipped ?? 0);
      const failed = result.failed ?? 0;
      const summary = `${t("reindexDone")} ${result.reindexed}${totalSkipped > 0 ? ` \xB7 ${t("bulkReindexSkipped")} ${totalSkipped}` : ""}${failed > 0 ? ` \xB7 ${t("syncFailed")} ${failed}` : ""}`;
      if (failed > 0) {
        const first = result.items.find((item) => item.action === "failed" && item.error !== void 0);
        notify("warning", `${summary}${first?.error !== void 0 ? ` \u2014 ${first.relativePath}: ${first.error.message}` : ""}`);
      } else {
        notify("success", summary);
      }
      setCheckedDocIds(/* @__PURE__ */ new Set());
      await reloadDocuments();
    });
    setOptimisticProcessing((prev) => {
      const next = new Set(prev);
      for (const id of optimisticIds) next.delete(id);
      return next;
    });
  }, [api, run, reloadDocuments, notify, checkedDocs, t, collectSubtreeIds]);
  const bulkDelete = (0, import_react5.useCallback)(async (recursive = false) => {
    await run(async () => {
      const ids = checkedDocs.map((doc) => doc.id);
      if (!recursive) {
        const impacts = (await Promise.all(outermostSelectedIds(ids).map(async (id) => api.getDeleteImpact(id)))).filter((impact) => impact.requiresRecursive);
        if (impacts.length > 0) {
          setDialog({ kind: "confirmCascadeBulkDelete", count: ids.length, impacts });
          return;
        }
      }
      const result = await api.deleteDocuments(ids, recursive);
      notify("success", `${t("delete")}: ${result.deleted}`);
      setCheckedDocIds(/* @__PURE__ */ new Set());
      setDialog(null);
      await reloadDocuments();
    });
  }, [api, run, reloadDocuments, notify, checkedDocs, t, outermostSelectedIds]);
  const restoreBase = (0, import_react5.useCallback)(async (name, config) => {
    if (selectedBaseId === null) return;
    await run(async () => {
      if (config !== void 0) {
        try {
          await api.probeEmbeddingDimensions({
            provider: config.provider,
            baseUrl: config.baseUrl,
            model: config.model,
            apiKey: config.apiKey
          });
        } catch (error) {
          notify("error", `${t("dimensionProbeFailed")}: ${error instanceof Error ? error.message : String(error)}`);
          return;
        }
      }
      const created = await api.restoreBase(selectedBaseId, name, config !== void 0 ? {
        embeddingProvider: config.provider,
        embeddingBaseUrl: config.baseUrl,
        embeddingModel: config.model,
        embeddingApiKey: config.apiKey
      } : void 0);
      notify("success", `${t("rebuildBase")}: ${created.name}`);
      setDialog(null);
      await refreshBases();
      await selectBase(created.id);
    });
  }, [api, run, refreshBases, selectBase, notify, selectedBaseId, t]);
  const docTypeLabel = (0, import_react5.useCallback)((doc) => {
    if (doc.sourceType === "url") return t("tabUrl");
    if (doc.sourceType === "text") return t("tabText");
    if (doc.sourceType === "directory") return t("tabDir");
    const name = doc.fileName ?? "";
    const dot = name.lastIndexOf(".");
    if (dot < 0) return "FILE";
    return name.slice(dot + 1).toUpperCase();
  }, [t]);
  const doSearch = (0, import_react5.useCallback)(async (query) => {
    const trimmed = query.trim();
    if (trimmed === "") return;
    const seq = ++searchSeq.current;
    setSearchQuery(trimmed);
    await run(async () => {
      const result = await api.search({ query: trimmed, baseId: selectedBaseId ?? void 0 });
      if (seq !== searchSeq.current) return;
      setHits(result.hits);
      setSearchMeta({ reranked: result.reranked, elapsedMs: result.elapsedMs, retrieval: result.retrieval, ...result.rerank !== void 0 ? { rerank: result.rerank } : {} });
      setRecallHistory((prev) => [{ id: Date.now(), query: trimmed, time: Date.now() }, ...prev].slice(0, 20));
    });
  }, [api, run, selectedBaseId]);
  const removeRecallHistory = (0, import_react5.useCallback)((id) => {
    setRecallHistory((prev) => prev.filter((entry) => entry.id !== id));
  }, []);
  const clearRecallHistory = (0, import_react5.useCallback)(() => {
    setRecallHistory([]);
  }, []);
  const selectedBase = bases.find((b) => b.id === selectedBaseId) ?? null;
  const selectedDoc = documents.find((doc) => doc.id === selectedDocId) ?? null;
  const hasMoreDocuments = visibleDocuments.length > docLimit;
  const parentOf = /* @__PURE__ */ new Map();
  for (const doc of documents) parentOf.set(doc.id, doc.parentDirectoryId ?? null);
  const processingDocIds = /* @__PURE__ */ new Set();
  for (const doc of documents) if (doc.status === "processing") processingDocIds.add(doc.id);
  const importingFolderIds = /* @__PURE__ */ new Set();
  for (const id of processingDocIds) {
    let parent = parentOf.get(id) ?? null;
    while (parent !== null) {
      importingFolderIds.add(parent);
      parent = parentOf.get(parent) ?? null;
    }
  }
  const currentDirectoryTitle = currentDirectoryId !== null ? documents.find((doc) => doc.id === currentDirectoryId)?.title ?? "" : "";
  const filterText = filter.trim().toLowerCase();
  const filteredBases = filterText === "" ? bases : bases.filter((base) => base.name.toLowerCase().includes(filterText));
  const baseRowMenu = (base) => [
    { key: "rename", label: t("rename"), onSelect: () => setDialog({ kind: "renameBase", base }) },
    { key: "sep" },
    { key: "delete", label: t("delete"), danger: true, onSelect: () => setDialog({ kind: "confirmDeleteBase", base }) }
  ];
  const baseSourceGlyph = (kind) => {
    switch (kind) {
      case "directory":
        return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconFolderOpen, { size: 12 });
      case "url":
        return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconLink, { size: 12 });
      case "file":
        return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconDoc, { size: 12 });
      default:
        return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconPencil, { size: 12 });
    }
  };
  const renderBaseRow = (base) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
    "div",
    {
      className: "kb-row kb-card",
      style: { ...style.baseCard, ...base.id === selectedBaseId ? style.baseCardActive : {} },
      onClick: () => void selectBase(base.id),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { ...style.baseAvatar, background: avatarColor(base.name) }, children: base.name.trim().charAt(0).toUpperCase() || "?" }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { minWidth: 0, flex: 1 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { ...style.baseName, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: base.name }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: style.baseMeta, children: [
            base.documentCount,
            t("docCount"),
            " \xB7 ",
            base.charCount.toLocaleString(),
            " ",
            t("statsChars")
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(RowMoreMenu, { label: t("more"), entries: baseRowMenu(base) })
      ]
    },
    base.id
  );
  const addSourceMenu = [
    { key: "file", label: t("tabFile"), onSelect: () => fileInputRef.current?.click() },
    { key: "dir", label: t("tabDir"), onSelect: () => dirInputRef.current?.click() },
    { key: "path", label: t("tabPath"), onSelect: () => promptForPath() },
    { key: "url", label: t("tabUrl"), onSelect: () => promptForUrl() },
    { key: "text", label: t("tabText"), onSelect: () => setDialog({ kind: "addText" }) }
  ];
  const docRowMenu = (doc) => {
    if (doc.sourceType === "directory") {
      return [
        { key: "open", label: t("openFolder"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconFolderOpen, { size: 14 }), onSelect: () => drillIntoDirectory(doc.id) },
        { key: "reindex", label: t("reindexButton"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconRefresh, { size: 14 }), onSelect: () => void reindexDoc(doc) },
        { key: "sep" },
        { key: "delete", label: t("delete"), danger: true, onSelect: () => setDialog({ kind: "confirmDeleteDoc", doc }) }
      ];
    }
    return [
      { key: "preview", label: t("viewSource"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconEye, { size: 14 }), onSelect: () => void openDocument(doc.id, "preview") },
      { key: "chunks", label: t("viewChunks"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconEye, { size: 14 }), onSelect: () => void openDocument(doc.id, "chunks") },
      ...doc.status === "processing" || doc.status === "pending" || optimisticProcessing.has(doc.id) ? [{ key: "cancel-processing", label: t("cancel"), onSelect: () => void cancelProcessing(doc) }] : [],
      { key: "reindex", label: t("reindexButton"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconRefresh, { size: 14 }), onSelect: () => void reindexDoc(doc) },
      { key: "reparse", label: t("reparseDocument"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconRefresh, { size: 14 }), onSelect: () => void reindexDoc(doc, "reparse") },
      ...doc.processing ? [{ key: "rechunk", label: t("rechunkDocument"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconRefresh, { size: 14 }), onSelect: () => void reindexDoc(doc, "rechunk") }] : [],
      ...doc.sourceType === "url" ? [{ key: "refresh-url", label: t("refreshUrl"), icon: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconRefresh, { size: 14 }), onSelect: () => void refreshUrlDoc(doc) }] : [],
      { key: "sep" },
      { key: "delete", label: t("delete"), danger: true, onSelect: () => setDialog({ kind: "confirmDeleteDoc", doc }) }
    ];
  };
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.panel, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.header, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.headerLeft, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconBook, { size: 20, color: C.accent }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.headerTitle, children: t("nav") }),
        projectName !== "" && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
          "span",
          {
            title: projectName,
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "3px 10px",
              borderRadius: 10,
              background: C.surface2,
              border: `1px solid ${C.border}`,
              fontSize: 12,
              color: C.muted,
              maxWidth: 260,
              overflow: "hidden",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
              marginLeft: 4
            },
            children: [
              t("belongsToProject"),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { color: C.text, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }, children: projectName })
            ]
          }
        ),
        busy && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: C.muted }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: style.spinner }),
          t("processing")
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { style: style.closeButton, onClick: onClose, title: t("close"), "aria-label": t("close"), children: "\u2715" }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Toasts, { toasts, onDismiss: dismissToast }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.body, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("aside", { style: { ...style.sidebar, width: navWidth }, className: "kb-scroll", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "input",
          {
            style: style.input,
            placeholder: t("searchBases"),
            value: filter,
            onChange: (e) => setFilter(e.target.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { style: style.newBaseButton, onClick: () => setDialog({ kind: "createBase" }), disabled: busy, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconPlus, {}),
          t("newBase")
        ] }),
        filteredBases.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.empty, children: t("noBases") }) : filteredBases.map(renderBaseRow)
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        "div",
        {
          className: "kb-sash",
          onMouseDown: onNavResizeStart,
          style: { width: 8, cursor: "col-resize", flexShrink: 0, background: "transparent", borderRight: `1px solid ${C.border}` },
          title: t("dragResize"),
          "aria-label": t("dragResize")
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("main", { style: style.main, className: "kb-scroll", children: selectedBaseId === null || selectedBase === null ? (
        // No base selected. This used to show the fork's change log, which now
        // lives on the plugin's own page; an empty pane is the honest answer, and
        // the auto-select effect above makes it a rare one.
        null
      ) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { ...style.baseAvatar, background: avatarColor(selectedBase.name), width: 26, height: 26, fontSize: 12 }, children: selectedBase.name.trim().charAt(0).toUpperCase() || "?" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: selectedBase.name })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.actionsRow, children: stats?.staleEmbeddings === true ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "button",
            {
              className: "kb-row",
              style: {
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 12,
                fontWeight: 600,
                color: C.danger,
                border: `1px solid ${C.danger}`,
                borderRadius: 999,
                padding: "2px 10px",
                background: "transparent",
                cursor: "pointer"
              },
              onClick: () => setDialog({ kind: "restoreBase" }),
              title: t("rebuildHint"),
              children: [
                "\u2715 ",
                t("rebuildBase")
              ]
            }
          ) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                className: "kb-row",
                style: { ...style.ghostButton, ...recallOpen ? { color: C.accent, background: accentSoftText() } : {} },
                onClick: () => setRecallOpen((v) => !v),
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconFlask, { size: 14 }),
                  t("recallTest")
                ]
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
              "button",
              {
                className: "kb-iconbtn",
                style: { ...style.iconOnlyButton, ...ragOpen ? { color: C.accent, background: accentSoftText() } : {} },
                title: t("settings"),
                "aria-label": t("settings"),
                onClick: () => setRagOpen((v) => !v),
                children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconSliders, { size: 14 })
              }
            )
          ] }) })
        ] }),
        (selectedBase.sourceInfo ?? []).length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.baseSourceRow, children: selectedBase.sourceInfo.map((source) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: style.baseSourceItem, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.baseSourceGlyph, children: baseSourceGlyph(source.kind) }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.baseSourceText, title: source.text, children: source.text }),
          source.sourcePath !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              className: "kb-iconbtn",
              style: { ...style.baseSourceEdit, ...style.iconOnlyButton },
              title: t("sourcePathEdit"),
              "aria-label": `${t("sourcePathEdit")}: ${source.text}`,
              onClick: () => promptForSourcePath(source),
              children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconPencil, { size: 11 })
            }
          )
        ] }, source.sourceId)) }),
        selectedDocId !== null && selectedDoc !== null ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          DocumentDetailPanel,
          {
            doc: selectedDoc,
            api,
            rawText,
            rawTextTruncated,
            chunks,
            t,
            initialMode: detailMode,
            onBack: () => {
              setSelectedDocId(null);
              setChunks([]);
              setRawText(null);
              setRawTextTruncated(false);
            },
            onLoadMoreChunks: () => void loadMoreChunks()
          },
          selectedDoc.id
        ) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
          stats !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.statsRow, children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: stats.documentCount, label: t("statsSourceDocs"), title: t("statsSourceDocsTitle") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: stats.storedDocCount, label: t("statsStoredDocs"), title: t("statsStoredDocsTitle") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: stats.chunkCount, label: t("statsChunks") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: stats.tokenCount, label: t("statsTokens") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: stats.charCount.toLocaleString(), label: t("statsChars") }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: stats.embedded ? "\u2713" : "\u2014", label: stats.embedded ? t("embedded") : t("notEmbedded") }),
            stats.embeddingDimensions !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(StatChip, { value: `${stats.embeddingDimensions}d`, label: t("statsDims") })
          ] }),
          stats !== null && stats.documentCount > 0 && !stats.embedded && globalConfig !== null && (selectedBase.config?.embeddingProvider ?? globalConfig.embeddingProvider) === "none" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.warningHint, children: t("embeddingNotConfigured") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "div",
            {
              style: { ...style.card, ...dragOver ? { outline: `2px dashed ${C.accent}`, outlineOffset: -4 } : {} },
              onDragEnter: handleDragEnter,
              onDragOver: handleDragOver,
              onDragLeave: handleDragLeave,
              onDrop: handleDrop,
              children: [
                dragOver && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: {
                  position: "absolute",
                  inset: 0,
                  zIndex: 30,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 8%, transparent)",
                  borderRadius: 10,
                  pointerEvents: "none"
                }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 14, fontWeight: 600, color: C.accent, background: C.bg, padding: "8px 16px", borderRadius: 999, boxShadow: "0 2px 10px rgba(0,0,0,0.12)" }, children: t("dragToUpload") }) }),
                currentDirectoryId !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-row", style: style.button, onClick: navigateUp, children: [
                    "\u2190 ",
                    t("backToParent")
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 12, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: currentDirectoryTitle })
                ] }),
                someChecked || allChecked ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { fontSize: 13, fontWeight: 600 }, children: [
                    t("selected"),
                    " ",
                    checkedDocs.length
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: style.actionsRow, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { style: style.button, disabled: busy, onClick: () => void bulkReindex(), children: [
                      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconRefresh, { size: 13 }),
                      t("bulkReindex")
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                      "button",
                      {
                        className: "kb-danger-primary",
                        style: style.primaryDanger,
                        disabled: busy,
                        onClick: () => setDialog({ kind: "confirmBulkDelete", count: checkedDocs.length }),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconTrash, { size: 13 }),
                          t("bulkDelete")
                        ]
                      }
                    )
                  ] })
                ] }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between" }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { fontSize: 11, color: C.muted }, children: [
                    t("updatedAtText"),
                    " ",
                    formatRelativeTime(selectedBase.updatedAt, t)
                  ] }) }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                    PopoverMenu,
                    {
                      align: "end",
                      trigger: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-primary", style: style.primary, disabled: busy, children: [
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconPlus, {}),
                        t("addSource")
                      ] }),
                      entries: addSourceMenu
                    }
                  )
                ] }),
                visibleDocuments.length === 0 ? currentDirectoryId !== null ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.empty, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", justifyContent: "center", marginBottom: 6 }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconFolder, { size: 26, color: C.muted }) }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 13, fontWeight: 600, color: C.text }, children: t("emptyFolder") })
                ] }) : documents.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { ...style.empty, padding: "28px 12px" }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 14 }, children: t("firstUploadTitle") }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", justifyContent: "center" }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                    PopoverMenu,
                    {
                      align: "start",
                      trigger: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-primary", style: style.primary, disabled: busy, children: [
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconPlus, {}),
                        t("addSource")
                      ] }),
                      entries: addSourceMenu
                    }
                  ) })
                ] }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.empty, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 26, marginBottom: 6 }, children: "\u{1F4C4}" }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }, children: t("noDocuments") }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 12 }, children: t("noDocsHint") })
                ] }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "kb-document-table", style: { marginTop: 8 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "kb-document-table-row", style: style.tableHeadRow, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(Checkbox, { checked: allChecked, indeterminate: someChecked, onChange: () => toggleAll(), ariaLabel: t("selectAll") }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("baseName") }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("type") }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("status") }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("updatedAtColumn") }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", {})
                  ] }),
                  renderedDocuments.map((doc) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                    "div",
                    {
                      className: "kb-row kb-document-table-row",
                      style: style.tableRow,
                      onClick: () => doc.sourceType === "directory" ? drillIntoDirectory(doc.id) : void openDocument(doc.id, "preview"),
                      onContextMenu: (e) => {
                        e.preventDefault();
                        setContextMenu({ x: e.clientX, y: e.clientY, doc });
                      },
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                          Checkbox,
                          {
                            checked: checkedDocIds.has(doc.id),
                            onChange: (next) => toggleDoc(doc.id, next),
                            ariaLabel: doc.title
                          }
                        ),
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { minWidth: 0 }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 }, children: [
                          doc.sourceType === "directory" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: docIconStyle("#f5a623"), children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconFolder, { size: 16 }) }) : (() => {
                            const visual = doc.sourceType === "url" ? { color: "#10b981", icon: fileVisual("page").icon } : fileVisual(doc.fileName ?? "text.txt");
                            const DocIcon = visual.icon;
                            return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: docIconStyle(visual.color), children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(DocIcon, { size: 15, color: visual.color }) });
                          })(),
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { minWidth: 0 }, children: [
                            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { ...style.docTitle, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: doc.title }),
                            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.docMeta, children: doc.sourceType === "directory" ? `${doc.childCount ?? 0} ${t("docCount")}` : [`${doc.chunkCount}${t("chunkCount")}`, documentMeasure(doc, t("statsChars"))].filter(Boolean).join(" \xB7 ") })
                          ] })
                        ] }) }),
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 12, color: C.muted }, children: docTypeLabel(doc) }),
                        doc.sourceType === "directory" ? importingFolderIds.has(doc.id) ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: C.accent }, children: [
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: { ...style.spinner, width: 10, height: 10, borderWidth: 2 } }),
                          t("statusImporting")
                        ] }) : doc.indexingPhase !== void 0 || optimisticProcessing.has(doc.id) ? (
                          // The container itself is being rescanned (reindex of a
                          // source-backed folder) — Cherry's directory preparing.
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: C.accent }, children: [
                            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: { ...style.spinner, width: 10, height: 10, borderWidth: 2 } }),
                            doc.indexingPhase === "parsing" || optimisticProcessing.has(doc.id) ? t("statusParsing") : t("statusProcessing")
                          ] })
                        ) : (
                          // Cherry's directory completed → ready badge (dsh used a
                          // bare '—' here, which read as 'no model running').
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: C.success }, children: [
                            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconCheck, { size: 12 }),
                            t("ready")
                          ] })
                        ) : (() => {
                          const phase = doc.indexingPhase;
                          const progress = doc.indexingProgress ?? 0;
                          if (phase !== void 0) {
                            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: C.accent }, children: [
                              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: { ...style.spinner, width: 10, height: 10, borderWidth: 2 } }),
                              doc.processingProgress ? processingStageLabel(doc.processingProgress, t) : phase === "parsing" ? t("statusParsing") : `${t("statusProcessing")} ${progress}%`
                            ] });
                          }
                          if (optimisticProcessing.has(doc.id)) {
                            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: C.accent }, children: [
                              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: { ...style.spinner, width: 10, height: 10, borderWidth: 2 } }),
                              t("statusParsing")
                            ] });
                          }
                          if (doc.status === "completed") {
                            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { title: doc.processing?.warnings.map((warning) => warning.message).join("\n"), style: { display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: doc.processing?.completeness === "partial" ? C.warn : C.success }, children: [
                              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconCheck, { size: 12 }),
                              doc.processing?.completeness === "partial" ? t("processingPartial") : t("ready")
                            ] });
                          }
                          if (doc.status === "pending") {
                            return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: C.muted }, children: t("statusPending") });
                          }
                          if (doc.status === "failed") {
                            const reason = failureReasonLabel(doc, t);
                            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                              "span",
                              {
                                style: { display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: C.danger },
                                tabIndex: 0,
                                role: "img",
                                "aria-label": `${t("embeddingFailed")}: ${reason}`,
                                title: reason,
                                children: [
                                  "\u2715 ",
                                  t("embeddingFailed")
                                ]
                              }
                            );
                          }
                          return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                            "span",
                            {
                              style: { display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: C.muted },
                              title: t("lexicalOnlyHint"),
                              children: t("lexicalOnly")
                            }
                          );
                        })(),
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 11, color: C.muted }, children: doc.updatedAt !== void 0 ? formatRelativeTime(doc.updatedAt, t) : "" }),
                        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                          PopoverMenu,
                          {
                            align: "end",
                            trigger: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-iconbtn", style: style.iconOnlyButton, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconMore, {}) }),
                            entries: docRowMenu(doc)
                          }
                        )
                      ]
                    },
                    doc.id
                  )),
                  hasMoreDocuments && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", justifyContent: "center", padding: "10px 0 4px" }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-row", style: style.button, onClick: () => setDocLimit((v) => v + 100), children: [
                    t("loadMore"),
                    " (",
                    renderedDocuments.length,
                    "/",
                    visibleDocuments.length,
                    ")"
                  ] }) }),
                  !hasMoreDocuments && visibleDocuments.length > 100 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", justifyContent: "center", padding: "6px 0", fontSize: 12, color: C.muted }, children: t("listEndReached") })
                ] })
              ]
            }
          )
        ] })
      ] }) }),
      ragOpen && globalConfig !== null && selectedBase !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SidePanel, { title: t("baseSettings"), onClose: () => setRagOpen(false), width: sidePanelWidth, onResizeWidth: onSideResizeStart, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        RagConfigPanel,
        {
          base: selectedBase,
          globalConfig,
          api,
          t,
          busy,
          onSaved: saveBaseConfig
        },
        selectedBase.id
      ) }),
      recallOpen && selectedBase !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SidePanel, { title: t("recallTest"), onClose: () => setRecallOpen(false), width: sidePanelWidth, onResizeWidth: onSideResizeStart, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        RecallPanel,
        {
          api,
          t,
          busy,
          searchQuery,
          hits,
          searchMeta,
          history: recallHistory,
          onQueryChange: setSearchQuery,
          onSearch: (query) => void doSearch(query),
          onReplay: (query) => void doSearch(query),
          onRemoveHistory: removeRecallHistory,
          onClearHistory: clearRecallHistory
        }
      ) })
    ] }),
    dialog?.kind === "createBase" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      CreateBaseDialog,
      {
        t,
        busy,
        onCreate: (name, description) => void createBase(name, description),
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "renameBase" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      PromptDialog,
      {
        title: t("rename"),
        label: t("baseName"),
        initial: dialog.base.name,
        onOk: (value) => void renameBase(dialog.base, value),
        busy,
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "restoreBase" && selectedBase !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      RestoreBaseDialog,
      {
        defaultName: `${selectedBase.name} (${t("rebuildBase")})`,
        t,
        busy,
        onRestore: (name, config) => void restoreBase(name, config),
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "confirmDeleteBase" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConfirmDialog,
      {
        title: t("delete"),
        message: t("confirmDeleteBase"),
        confirmLabel: t("delete"),
        busy,
        onConfirm: () => void removeBase(dialog.base),
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "confirmDeleteDoc" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConfirmDialog,
      {
        title: t("delete"),
        message: t("confirmDeleteDoc"),
        confirmLabel: t("delete"),
        busy,
        onConfirm: () => void removeDocument(dialog.doc),
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "confirmCascadeDelete" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConfirmDialog,
      {
        title: t("confirmCascadeDeleteTitle"),
        message: t("confirmCascadeDelete"),
        details: cascadeImpactDetails([dialog.impact]),
        confirmLabel: t("cascadeDeleteConfirm"),
        busy,
        onConfirm: () => void removeDocument(dialog.doc, true),
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "confirmCascadeBulkDelete" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConfirmDialog,
      {
        title: t("confirmCascadeBulkDeleteTitle"),
        message: t("confirmCascadeBulkDelete"),
        details: cascadeImpactDetails(dialog.impacts),
        confirmLabel: `${t("cascadeDeleteConfirm")} (${dialog.count})`,
        busy,
        onConfirm: () => void bulkDelete(true),
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "confirmBulkDelete" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ConfirmDialog,
      {
        title: t("delete"),
        message: t("confirmBulkDelete").replace("{count}", String(dialog.count)),
        confirmLabel: t("bulkDelete"),
        busy,
        onConfirm: () => {
          setDialog(null);
          void bulkDelete();
        },
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "addUrl" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      PromptDialog,
      {
        title: t("tabUrl"),
        label: t("urlDesc"),
        initial: "",
        onOk: (value) => {
          setDialog(null);
          addUrl(value);
        },
        busy,
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "addPath" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      PromptDialog,
      {
        title: t("tabPath"),
        label: t("pathDesc"),
        initial: "",
        onOk: (value) => {
          setDialog(null);
          addPath(value);
        },
        busy,
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "editSourcePath" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      PromptDialog,
      {
        title: t("sourcePathEdit"),
        label: t("sourcePathPrompt"),
        initial: dialog.initial,
        onOk: (value) => {
          setDialog(null);
          editSourcePath(dialog.sourceId, value);
        },
        busy,
        onClose: () => setDialog(null)
      }
    ),
    dialog?.kind === "addText" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      TextDocumentDialog,
      {
        t,
        busy,
        onCreate: (title, content) => addText(title, content),
        onClose: () => setDialog(null)
      }
    ),
    pendingConflict !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.modalBackdrop, onClick: () => pendingResolution === null && resolveConflict("cancel"), children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.modal, onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.modalHeader, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { style: { fontSize: 14 }, children: t("conflictDialogTitle") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { style: { fontSize: 13, margin: "0 0 12px", lineHeight: 1.6 }, children: t("conflictDialogMessage").replace("{count}", String(pendingConflict.files.length)) }),
      pendingConflict.conflicts !== void 0 && pendingConflict.conflicts.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("ul", { style: { maxHeight: 200, overflowY: "auto", margin: "0 0 12px", padding: 0, listStyle: "none" }, children: pendingConflict.conflicts.map((name, index) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
        "li",
        {
          style: {
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            color: C.text,
            background: C.surface2,
            borderRadius: 6,
            padding: "4px 8px",
            marginBottom: 4,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap"
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { width: 14, height: 14, borderRadius: 3, background: "color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f5a623) 25%, transparent)", flexShrink: 0 } }),
            name
          ]
        },
        `${name}-${index}`
      )) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { ...style.actionsRow, justifyContent: "flex-end" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { className: "kb-primary", style: style.primary, disabled: pendingResolution !== null, onClick: () => resolveConflict("rename"), children: pendingResolution === "rename" ? t("resolvingConflict") : t("conflictKeepAll") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { className: "kb-danger-primary", style: style.primaryDanger, disabled: pendingResolution !== null, onClick: () => resolveConflict("replace"), children: pendingResolution === "replace" ? t("resolvingConflict") : t("conflictReplaceAll") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { style: style.button, disabled: pendingResolution !== null, onClick: () => resolveConflict("cancel"), children: t("cancel") })
      ] })
    ] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "input",
      {
        ref: fileInputRef,
        type: "file",
        multiple: true,
        accept: FILE_ACCEPT,
        style: { display: "none" },
        onChange: (e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length > MAX_FILES) {
            notify("warning", t("tooManyFiles").replace("{count}", String(MAX_FILES)));
            return;
          }
          void runFileImport(picked).catch(reportImportFailure);
        }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "input",
      {
        ref: dirInputRef,
        type: "file",
        multiple: true,
        webkitdirectory: "",
        style: { display: "none" },
        onChange: (e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          void runDirectoryImport(picked);
        }
      }
    ),
    contextMenu !== null && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      ContextMenu,
      {
        x: contextMenu.x,
        y: contextMenu.y,
        entries: docRowMenu(contextMenu.doc),
        onClose: () => setContextMenu(null)
      }
    )
  ] });
}
function accentSoftText() {
  return "color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 10%, transparent)";
}
function failureReasonLabel(doc, t) {
  switch (doc.errorCode) {
    case "interrupted":
      return t("errorInterrupted");
    case "dimension_mismatch":
      return `${t("errorDimensionMismatch")}: ${doc.embeddingError ?? ""}`;
    case "parse_failed":
      return `${t("errorParseFailed")}: ${doc.embeddingError ?? ""}`;
    case "embedding_provider":
      return `${t("errorEmbeddingProvider")}: ${doc.embeddingError ?? ""}`;
    default:
      return doc.embeddingError ?? t("embeddingFailed");
  }
}
function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}
function RecallPanel(props) {
  const { t } = props;
  const [historyOpen, setHistoryOpen] = (0, import_react5.useState)(false);
  const hasHistory = props.history.length > 0;
  const canSearch = props.searchQuery.trim().length > 0 && !props.busy;
  const topScore = props.hits.length > 0 ? Math.max(...props.hits.map((hit) => hit.score)) : 0;
  const retrieval = props.searchMeta?.retrieval;
  const failedLanes = ["lexical", "vector"].filter((lane) => retrieval && !retrieval[lane].succeeded && (retrieval[lane].attempted || retrieval[lane].errorCode !== void 0));
  const retrievalFailed = failedLanes.length > 0 && !retrieval?.lexical.succeeded && !retrieval?.vector.succeeded;
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 12, minHeight: 0, flex: 1 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", gap: 8, alignItems: "center", position: "relative" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { flex: 1, display: "flex", alignItems: "center", gap: 6, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px", background: C.surface }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconSearch, { size: 14, color: C.muted }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "input",
          {
            style: { flex: 1, border: "none", background: "transparent", outline: "none", fontSize: 13, color: C.text, minWidth: 0 },
            placeholder: t("searchPlaceholder"),
            value: props.searchQuery,
            onChange: (e) => props.onQueryChange(e.target.value),
            onFocus: () => setHistoryOpen(hasHistory),
            onKeyDown: (e) => {
              if (e.key === "Enter" && canSearch) props.onSearch(props.searchQuery);
            }
          }
        ),
        hasHistory && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            style: { ...style.iconOnlyButton, width: 22, height: 22 },
            onClick: () => setHistoryOpen((v) => !v),
            "aria-label": t("recallHistory"),
            children: "\u{1F558}"
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-primary", style: style.primary, disabled: !canSearch, onClick: () => props.onSearch(props.searchQuery), children: [
        "\u26A1",
        t("searchButton")
      ] }),
      hasHistory && historyOpen && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 40, maxHeight: 220, overflowY: "auto", background: C.overlay, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: "0 10px 32px rgba(0,0,0,0.18)", padding: 4 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "2px 8px" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 11, color: C.muted }, children: t("recallHistory") }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { style: { border: "none", background: "transparent", color: C.danger, cursor: "pointer", fontSize: 11 }, onClick: props.onClearHistory, children: t("recallHistoryClear") })
        ] }),
        props.history.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "kb-row", style: { display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderRadius: 7, cursor: "pointer" }, onClick: () => {
          props.onReplay(entry.query);
          setHistoryOpen(false);
        }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { flex: 1, minWidth: 0, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
            "\u{1F558} ",
            entry.query
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              style: { border: "none", background: "transparent", color: C.muted, cursor: "pointer", fontSize: 12 },
              "aria-label": t("recallHistoryRemove"),
              onClick: (e) => {
                e.stopPropagation();
                props.onRemoveHistory(entry.id);
              },
              children: "\u2715"
            }
          )
        ] }, entry.id))
      ] })
    ] }),
    props.busy ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { ...style.empty, flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: style.spinner }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: t("recallSearching") })
    ] }) : props.searchMeta === null ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { ...style.empty, flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 14, fontWeight: 600, color: C.text }, children: t("recallEmptyTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 12 }, children: t("recallEmptyDesc") })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { flex: 1, minHeight: 0, overflowY: "auto" }, className: "kb-scroll", children: [
      failedLanes.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { role: retrievalFailed ? "alert" : "status", style: { marginBottom: 10, color: C.danger, fontSize: 12 }, children: [
        t(retrievalFailed ? "recallRetrievalFailed" : "recallRetrievalPartial"),
        " \xB7 ",
        failedLanes.map((lane) => t(lane === "lexical" ? "recallLexical" : "recallVector")).join(" / ")
      ] }),
      props.searchMeta.rerank?.status === "degraded" && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { marginBottom: 10, padding: "8px 10px", borderRadius: 8, border: "1px solid #d9a441", background: "color-mix(in srgb, #d9a441 12%, transparent)", color: C.text, fontSize: 12, lineHeight: 1.5 }, children: [
        "\u26A0 ",
        props.searchMeta.rerank.error?.message ?? "Rerank unavailable; using the original retrieval order."
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", gap: 12, fontSize: 12, color: C.muted, paddingBottom: 8, borderBottom: `1px solid ${C.border}`, marginBottom: 8 }, children: [
        !retrievalFailed && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
          "\u2728 ",
          props.hits.length,
          " ",
          t("recallResultsSuffix")
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
          "\u23F1 ",
          props.searchMeta.elapsedMs,
          "ms"
        ] }),
        props.searchMeta.rerank?.status === "applied" && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
          t("reranked"),
          " \xB7 ",
          props.searchMeta.rerank.elapsedMs ?? 0,
          "ms"
        ] }),
        !retrievalFailed && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
          t("recallTopScore"),
          ": ",
          Math.round(topScore * 100),
          "%"
        ] })
      ] }),
      props.hits.map((hit, index) => /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(RecallResultCard, { api: props.api, hit, index, t }, hit.chunkId))
    ] })
  ] });
}
function RecallResultCard(props) {
  const { hit, index, t } = props;
  const [expanded, setExpanded] = (0, import_react5.useState)(false);
  const [copied, setCopied] = (0, import_react5.useState)(false);
  const displayText = expanded && hit.contextWindow !== void 0 ? serializeContextWindow(hit.contextWindow) : hit.text;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(citationMarkdown(hit, t));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2e3);
    } catch {
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { border: `1px solid ${C.border}`, borderRadius: 8, background: C.surface, marginBottom: 8 }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, padding: "6px 10px" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 20, height: 20, borderRadius: 6, background: C.surface2, color: C.muted, fontSize: 12, flexShrink: 0 }, children: index + 1 }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "flex", alignItems: "center", gap: 4, flex: 1, minWidth: 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconBook, { size: 13, color: C.muted }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 12, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: hit.documentTitle }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { fontSize: 12, color: C.muted, flexShrink: 0 }, children: [
          "#",
          hit.index + 1
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { fontSize: 12, color: C.muted, width: 96, textAlign: "right", flexShrink: 0, fontVariantNumeric: "tabular-nums" }, children: [
        t("recallRelevance"),
        " ",
        Math.round(hit.score * 100),
        "%"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { style: { ...style.iconOnlyButton, width: 20, height: 20 }, "aria-label": t("recallCopy"), onClick: () => void copy(), children: copied ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconCheck, { size: 12, color: C.success }) : "\u29C9" }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { style: { ...style.iconOnlyButton, width: 20, height: 20 }, "aria-label": t(expanded ? "recallCollapse" : "recallExpand"), onClick: () => setExpanded((v) => !v), children: expanded ? "\u25B4" : "\u25BE" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { padding: "0 10px 10px" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { style: {
        margin: 0,
        fontSize: 13,
        color: C.muted,
        lineHeight: 1.6,
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        ...expanded ? {} : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }
      }, children: displayText }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SourceReferences, { api: props.api, documentId: hit.docId, spans: hit.sourceSpans, t })
    ] })
  ] });
}
function SidePanel(props) {
  const resizable = props.onResizeWidth !== void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.sidePanelScrim, onClick: props.onClose, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
    "div",
    {
      style: { ...style.sidePanel, width: props.width ?? 460, flexDirection: "row" },
      onClick: (e) => e.stopPropagation(),
      children: [
        resizable && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "div",
          {
            className: "kb-sash",
            onMouseDown: props.onResizeWidth,
            style: {
              width: 8,
              cursor: "col-resize",
              flexShrink: 0,
              alignSelf: "stretch",
              position: "relative",
              zIndex: 6,
              borderRight: `1px solid ${C.border}`
            },
            title: "Drag to resize",
            "aria-label": "Drag to resize"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.sidePanelHeader, children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 14, fontWeight: 600 }, children: props.title }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { className: "kb-row", style: style.closeButton, onClick: props.onClose, "aria-label": "close", children: "\u2715" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.sidePanelBody, className: "kb-scroll", children: props.children })
        ] })
      ]
    }
  ) });
}
function StatChip(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: style.statChip, title: props.title, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.statValue, children: props.value }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.statLabel, children: props.label })
  ] });
}
function Checkbox(props) {
  const active = props.checked || props.indeterminate === true;
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    "button",
    {
      type: "button",
      role: "checkbox",
      "aria-checked": props.indeterminate === true ? "mixed" : props.checked,
      "aria-label": props.ariaLabel,
      style: { ...style.checkbox, ...active ? style.checkboxOn : {} },
      onClick: (e) => {
        e.stopPropagation();
        props.onChange(!props.checked);
      },
      children: props.indeterminate === true ? "\u2013" : props.checked ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(IconCheck, { size: 10 }) : null
    }
  );
}
function DocumentDetailPanel(props) {
  const { doc, t } = props;
  const [mode, setMode] = (0, import_react5.useState)(props.initialMode);
  const [pageIndex, setPageIndex] = (0, import_react5.useState)(0);
  const showPage = (index) => {
    setPageIndex(index);
    setMode("preview");
  };
  const [chunkExpansion, setChunkExpansion] = (0, import_react5.useState)(collapsedChunkExpansion);
  const chunkIds = (0, import_react5.useMemo)(() => props.chunks.map((chunk) => chunk.id), [props.chunks]);
  const anyChunkExpanded = chunkExpansion.allExpanded || chunkExpansion.expandedChunkIds.size > 0;
  const visual = doc.sourceType === "url" ? { color: "#10b981", icon: fileVisual("page").icon } : fileVisual(doc.fileName ?? "text.txt");
  const DocIcon = visual.icon;
  const chunksTruncated = props.chunks.length < doc.chunkCount;
  const isPdfPreview = doc.sourceType === "file" && (doc.fileName ?? "").toLowerCase().endsWith(".pdf");
  const [pdfUrl, setPdfUrl] = (0, import_react5.useState)(null);
  const [pdfPreviewError, setPdfPreviewError] = (0, import_react5.useState)(null);
  (0, import_react5.useEffect)(() => {
    if (!isPdfPreview || mode !== "preview") return;
    let disposed = false;
    let objectUrl = null;
    setPdfUrl(null);
    setPdfPreviewError(null);
    void fetch(props.api.rawDocumentUrl(doc.id), { signal: AbortSignal.timeout(3e4) }).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (blob.size > PDF_PREVIEW_MAX_BYTES) {
        setPdfPreviewError(t("pdfTooLarge"));
        return;
      }
      if (disposed) return;
      objectUrl = URL.createObjectURL(blob);
      setPdfUrl(objectUrl);
    }).catch((error) => {
      if (!disposed) setPdfPreviewError(error instanceof Error ? error.message : String(error));
    });
    return () => {
      disposed = true;
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, isPdfPreview, mode, props.api, t]);
  const tabStyle = (active) => ({
    border: "none",
    background: active ? accentSoftText() : "transparent",
    color: active ? C.accent : C.muted,
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
    padding: "4px 10px",
    borderRadius: 6
  });
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.card, children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-row", style: style.button, onClick: props.onBack, children: [
        "\u2190 ",
        t("back")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: docIconStyle(visual.color), children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(DocIcon, { size: 16, color: visual.color }) }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { ...style.docTitle, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: doc.title }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: style.docMeta, children: [`${doc.chunkCount}${t("chunkCount")}`, documentMeasure(doc, t("statsChars"))].filter(Boolean).join(" \xB7 ") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "flex", gap: 2, background: C.surface2, borderRadius: 8, padding: 2, flexShrink: 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { className: "kb-row", style: tabStyle(mode === "preview"), onClick: () => setMode("preview"), children: t("preview") }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("button", { className: "kb-row", style: tabStyle(mode === "chunks"), onClick: () => setMode("chunks"), children: [
          t("chunks"),
          " (",
          doc.chunkCount,
          ")"
        ] }),
        doc.processing ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { className: "kb-row", style: tabStyle(mode === "evidence"), onClick: () => setMode("evidence"), children: t("evidence") }) : null
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ProcessingSummary, { processing: doc.processing, t }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "kb-scroll", style: { maxHeight: "calc(100vh - 250px)", overflowY: "auto" }, children: mode === "evidence" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(EvidenceInspector, { api: props.api, documentId: doc.id, revision: doc.processing?.revision, t, onPage: showPage }, `${doc.id}-${doc.processing?.revision}`) : mode === "preview" ? isPdfPreview ? pdfPreviewError !== null ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: style.empty, children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 13, fontWeight: 600, color: C.danger, marginBottom: 6 }, children: t("pdfPreviewFailed") }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 12, color: C.muted, wordBreak: "break-all" }, children: pdfPreviewError })
    ] }) : pdfUrl === null ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", alignItems: "center", justifyContent: "center", minHeight: 320 }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "kb-spinner", style: { ...style.spinner, width: 22, height: 22, borderWidth: 3 } }) }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      "iframe",
      {
        src: `${pdfUrl}#page=${pageIndex + 1}`,
        title: doc.title,
        style: {
          width: "100%",
          height: "calc(100vh - 320px)",
          minHeight: 420,
          border: `1px solid ${C.border}`,
          borderRadius: 8,
          background: "#fff"
        }
      }
    ) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
      props.rawTextTruncated && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { ...style.warningHint, marginBottom: 8 }, children: t("previewTruncated").replace("{count}", String(PREVIEW_RAW_TEXT_LIMIT)) }),
      props.rawText === null || props.rawText === "" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.empty, children: t("noDocsHint") }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("pre", { style: { whiteSpace: "pre-wrap", fontSize: 12, margin: 0, color: C.text, lineHeight: 1.6, wordBreak: "break-word", fontFamily: "inherit" }, children: props.rawText })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
      chunksTruncated && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { ...style.warningHint, marginBottom: 8 }, children: t("chunksTruncated").replace("{loaded}", String(props.chunks.length)).replace("{total}", String(doc.chunkCount)) }),
      props.chunks.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", justifyContent: "flex-end", gap: 6, marginBottom: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            className: "kb-row",
            style: { ...style.button, padding: "4px 8px", fontSize: 11, ...chunkExpansion.allExpanded ? { opacity: 0.5, cursor: "default" } : {} },
            disabled: chunkExpansion.allExpanded,
            onClick: () => setChunkExpansion(expandAllChunks()),
            children: t("chunksExpandAll")
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            className: "kb-row",
            style: { ...style.button, padding: "4px 8px", fontSize: 11, ...!anyChunkExpanded ? { opacity: 0.5, cursor: "default" } : {} },
            disabled: !anyChunkExpanded,
            onClick: () => setChunkExpansion(collapseAllChunks()),
            children: t("chunksCollapseAll")
          }
        )
      ] }),
      props.chunks.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: style.empty, children: t("lexicalOnly") }) : props.chunks.map((chunk) => {
        const expanded = isChunkExpanded(chunkExpansion, chunk.id);
        const bodyId = chunkPreviewBodyId(doc.id, chunk.id);
        const toggleLabel = t(expanded ? "chunkCollapse" : "chunkExpand");
        return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { border: `1px solid ${C.border}`, borderRadius: 8, marginBottom: 8, background: C.surface }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderBottom: `1px solid ${C.border}` }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 20, height: 20, padding: "0 6px", borderRadius: 5, background: C.accent, color: "var(--dsw-alias-label-primary-foreground, #fff)", fontSize: 11, fontWeight: 600 }, children: chunk.index + 1 }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { flex: 1, minWidth: 0, fontSize: 11, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: chunk.heading !== void 0 ? chunk.heading : "" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { fontSize: 11, color: C.muted, flexShrink: 0 }, children: [
              estimateTokens(chunk.text),
              " tokens"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
              "button",
              {
                type: "button",
                className: "kb-iconbtn",
                style: { ...style.iconOnlyButton, width: 22, height: 22, flexShrink: 0 },
                "aria-label": toggleLabel,
                title: toggleLabel,
                "aria-expanded": expanded,
                "aria-controls": bodyId,
                onClick: () => setChunkExpansion((current) => toggleChunkExpansion(current, chunkIds, chunk.id)),
                children: expanded ? "\u25B4" : "\u25BE"
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("p", { id: bodyId, style: {
            margin: 0,
            padding: "8px 10px",
            fontSize: 13,
            color: C.muted,
            lineHeight: 1.6,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            ...expanded ? {} : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }
          }, children: chunk.text }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { padding: "0 10px 8px" }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(SourceReferences, { api: props.api, documentId: doc.id, spans: chunk.sourceSpans, t, revision: doc.processing?.revision, onPage: isPdfPreview ? showPage : void 0 }) })
        ] }, chunk.id);
      }),
      chunksTruncated && props.chunks.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", justifyContent: "center", padding: "4px 0 10px" }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("button", { className: "kb-row", style: style.button, onClick: props.onLoadMoreChunks, children: t("loadMoreChunks") }) })
    ] }) })
  ] });
}
function citationMarkdown(hit, t) {
  const quote = hit.text.split("\n").map((line) => `> ${line}`).join("\n");
  const source = hit.heading !== void 0 && hit.heading.length > 0 ? `${hit.documentTitle} / ${hit.heading}` : hit.documentTitle;
  return `${quote}
>
> \u2014 ${source}${t("citationSource").replace("{id}", hit.baseId)}`;
}
function documentMeasure(doc, charLabel) {
  if (doc.sourceType === "file") return doc.fileBytes === void 0 ? void 0 : formatSize(doc.fileBytes);
  return `${doc.charCount.toLocaleString()} ${charLabel}`;
}
function estimateTokens(text) {
  const cjk = (text.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g) ?? []).length;
  const latin = text.length - cjk;
  return Math.max(1, Math.ceil(cjk / 1.5 + latin / 4));
}

// src/ui/client/global-config.tsx
var import_react8 = require("react");

// src/ui/client/DocumentToolsSection.tsx
var import_react7 = require("react");

// src/ui/client/MineruDeploymentSection.tsx
var import_react6 = require("react");
var import_jsx_runtime8 = require("react/jsx-runtime");
var DRAFT_KEY = "dsh-knowledge:mineru-deployment-draft:v1";
var DEFAULT_PYTHON_INDEX = "https://pypi.org/simple";
function readDraft() {
  if (typeof window === "undefined") return {};
  try {
    const value = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "{}");
    return value && typeof value === "object" ? {
      root: typeof value.root === "string" ? value.root.slice(0, 4096) : void 0,
      existing: typeof value.existing === "string" ? value.existing.slice(0, 4096) : void 0,
      python: typeof value.python === "string" ? value.python.slice(0, 4096) : void 0,
      manualPython: typeof value.manualPython === "string" ? value.manualPython.slice(0, 4096) : void 0
    } : {};
  } catch {
    return {};
  }
}
function saveDraft(draft) {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
  }
}
function capacity(bytes) {
  return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
}
var phases = { absent: "mineruPhaseAbsent", preparing_environment: "mineruPhaseEnvironment", downloading: "stageDownloading", probing: "mineruPhaseProbe", ready: "mineruPhaseReady", failed: "stageFailed", canceled: "stageCanceled", interrupted: "mineruPhaseInterrupted" };
var pythonReasons = {
  probe_failed: "pythonReasonProbe",
  version_unsupported: "pythonReasonVersion",
  implementation_unsupported: "pythonReasonImplementation",
  architecture_unsupported: "pythonReasonArchitecture",
  prerelease: "pythonReasonPrerelease",
  free_threaded: "pythonReasonThreaded",
  venv_missing: "pythonReasonVenv",
  ensurepip_missing: "pythonReasonPip"
};
function MineruDeploymentSection({ api, t, pickDirectory }) {
  const id = (0, import_react6.useId)();
  const initial = (0, import_react6.useRef)(readDraft()).current;
  const [root, setRoot] = (0, import_react6.useState)(initial.root ?? "");
  const [existing, setExisting] = (0, import_react6.useState)(initial.existing ?? "");
  const [python, setPython] = (0, import_react6.useState)(initial.python ?? "");
  const [pythonIndexUrl, setPythonIndexUrl] = (0, import_react6.useState)(DEFAULT_PYTHON_INDEX);
  const [pythonIndexSaved, setPythonIndexSaved] = (0, import_react6.useState)(false);
  const [manualPython, setManualPython] = (0, import_react6.useState)(initial.manualPython ?? initial.python ?? "");
  const [pythonVerified, setPythonVerified] = (0, import_react6.useState)(false);
  const [discovery, setDiscovery] = (0, import_react6.useState)(null);
  const [busy, setBusy] = (0, import_react6.useState)(false);
  const [plan, setPlan] = (0, import_react6.useState)(null);
  const [error, setError] = (0, import_react6.useState)(null);
  const [statusError, setStatusError] = (0, import_react6.useState)(null);
  const [status, setStatus] = (0, import_react6.useState)(null);
  const [confirming, setConfirming] = (0, import_react6.useState)(false);
  const [applied, setApplied] = (0, import_react6.useState)(false);
  const dialog = (0, import_react6.useRef)(null);
  const pending = (0, import_react6.useRef)(false);
  const mounted = (0, import_react6.useRef)(true);
  const statusRevision = (0, import_react6.useRef)(0);
  (0, import_react6.useEffect)(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  (0, import_react6.useEffect)(() => {
    saveDraft({ root, existing, python, manualPython });
  }, [root, existing, python, manualPython]);
  (0, import_react6.useEffect)(() => {
    let canceled = false;
    let timer;
    async function poll() {
      let fastPoll = false;
      const revision = statusRevision.current;
      try {
        const next = await api.mineruDeploymentStatus();
        fastPoll = next.active || next.service === "starting" || next.service === "stopping";
        if (!canceled && revision === statusRevision.current) {
          setStatus(next);
          setStatusError(null);
        }
      } catch (reason) {
        if (!canceled && revision === statusRevision.current) setStatusError(reason instanceof Error ? reason.message : String(reason));
      }
      if (!canceled) timer = setTimeout(() => void poll(), fastPoll ? 1200 : 8e3);
    }
    void poll();
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [api]);
  (0, import_react6.useEffect)(() => {
    let canceled = false;
    void api.getConfig().then((config) => {
      if (!canceled) {
        setPythonIndexUrl(config.mineruPythonIndexUrl || DEFAULT_PYTHON_INDEX);
        setPythonIndexSaved(true);
      }
    }).catch(() => {
      if (!canceled) setPythonIndexSaved(false);
    });
    return () => {
      canceled = true;
    };
  }, [api]);
  (0, import_react6.useEffect)(() => {
    if (confirming) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirming]);
  const locked = busy || status?.active === true || status?.service === "running";
  function invalidatePlan() {
    setPlan(null);
    setError(null);
  }
  async function action(operation) {
    if (pending.current) return;
    statusRevision.current++;
    pending.current = true;
    setBusy(true);
    setError(null);
    setConfirming(false);
    try {
      if (operation === "use") {
        await api.useManagedMineru();
        if (mounted.current) setApplied(true);
      } else {
        const next = operation === "prepare" ? await api.prepareMineruDeployment(plan.id) : await api.mineruDeploymentAction(operation);
        if (mounted.current) {
          statusRevision.current++;
          setStatus(next);
          if (operation === "prepare") setPlan(null);
        }
      }
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      statusRevision.current++;
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function check() {
    if (pending.current || !python || !pythonVerified || !pythonIndexSaved) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    setPlan(null);
    try {
      const next = await api.planMineruDeployment(root, existing.trim() || void 0, python);
      if (mounted.current) setPlan(next);
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function savePythonSource() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    invalidatePlan();
    try {
      const config = await api.setConfig({ mineruPythonIndexUrl: pythonIndexUrl.trim() || DEFAULT_PYTHON_INDEX });
      if (mounted.current) {
        setPythonIndexUrl(config.mineruPythonIndexUrl || DEFAULT_PYTHON_INDEX);
        setPythonIndexSaved(true);
      }
    } catch (reason) {
      if (mounted.current) {
        setPythonIndexSaved(false);
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function browse(set) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const path = await pickDirectory?.();
      if (path && mounted.current) {
        set(path);
        invalidatePlan();
      }
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function detect(executable) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    invalidatePlan();
    try {
      const next = await api.detectMineruPython(executable);
      if (mounted.current) {
        setDiscovery(next);
        const chosen = executable ? next.environments[0] : next.environments.find((item) => item.executable === python) ?? (!python ? next.environments.find((item) => item.eligible) : void 0);
        if (executable && chosen) {
          setPython(chosen.executable);
          setManualPython(executable);
          setPythonVerified(chosen.eligible);
        } else if (chosen?.eligible) {
          setPython(chosen.executable);
          setManualPython(chosen.executable);
          setPythonVerified(true);
        } else setPythonVerified(false);
      }
    } catch (reason) {
      if (mounted.current) {
        setPythonVerified(false);
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const selectPython = (path) => {
    setPython(path);
    setManualPython(path);
    setPythonVerified(discovery?.environments.some((item) => item.executable === path && item.eligible) ?? false);
    invalidatePlan();
  };
  const setDraftPath = (setter) => (value) => {
    setter(value);
    invalidatePlan();
  };
  const validationLabels = [
    ["interpreter", "pythonStepInterpreter"],
    ["environment", "pythonStepEnvironment"],
    ["dependencies", "pythonStepDependencies"],
    ["inference", "pythonStepInference"]
  ];
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("section", { "aria-labelledby": `${id}-title`, style: { padding: 18, marginBottom: 16, border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h3", { id: `${id}-title`, style: { fontSize: 16, margin: "0 0 6px", color: C.text }, children: t("mineruDeployTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { fontSize: 13, color: C.muted, lineHeight: 1.6, margin: 0, maxWidth: 720 }, children: t("mineruDeployDescription") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { style: { fontSize: 12, fontWeight: 600, color: C.accent, border: `1px solid ${C.border}`, borderRadius: 999, padding: "5px 10px", whiteSpace: "nowrap", background: C.surface2 }, children: "Basic \xB7 ONNX" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 16 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { padding: 14, border: `1px solid ${C.border}`, borderRadius: 12, minWidth: 0, background: C.surface2 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { fontSize: 14, fontWeight: 600, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { "aria-hidden": "true", style: { display: "inline-grid", placeItems: "center", width: 24, height: 24, borderRadius: 999, background: accentSoft, color: C.accent }, children: "1" }),
          t("pythonChoose")
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("select", { "aria-label": t("pythonChoose"), style: { ...style.input, width: "100%", marginBottom: 8 }, value: python, disabled: locked, onChange: (event) => selectPython(event.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("option", { value: "", children: t("pythonChoose") }),
          python && !discovery?.environments.some((item) => item.executable === python) ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("option", { value: python, children: [
            t("pythonRemembered"),
            " \xB7 ",
            python
          ] }) : null,
          discovery?.environments.map((env) => /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("option", { value: env.executable, disabled: !env.eligible, children: [
            env.version ?? "?",
            " \xB7 ",
            env.bits ?? "?",
            " bit \xB7 ",
            env.executable
          ] }, env.executable))
        ] }),
        python ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { fontSize: 12, overflowWrap: "anywhere", color: C.muted, marginBottom: 8, lineHeight: 1.55 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("code", { children: python }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
          pythonVerified ? t("pythonEligible") : t("pythonRefreshHint")
        ] }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "kb-btn", style: style.button, disabled: locked, onClick: () => void detect(), children: t("pythonDetect") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: locked || !python, onClick: () => void detect(python), children: t("pythonVerify") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("details", { style: { marginTop: 10 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("summary", { style: { cursor: "pointer", fontSize: 13, padding: "5px 0" }, children: t("pythonPath") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { color: C.muted, fontSize: 12, lineHeight: 1.55 }, children: t("pythonManualHint") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("input", { "aria-label": t("pythonPath"), style: { ...style.input, width: "100%", boxSizing: "border-box", marginBottom: 8 }, value: manualPython, disabled: locked, onChange: (event) => {
            const value = event.target.value;
            setManualPython(value);
            setPython(value);
            setPythonVerified(false);
            invalidatePlan();
          } }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: locked || !manualPython.trim(), onClick: () => void detect(manualPython.trim()), children: t("pythonVerify") })
        ] }),
        discovery?.environments.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { role: "status", style: { fontSize: 12, color: C.muted }, children: t("pythonMissing") }) : null,
        discovery?.truncated ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { role: "status", style: { fontSize: 12, color: C.muted }, children: t("pythonLimited") }) : null,
        discovery?.environments.some((item) => !item.eligible) ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("details", { style: { marginTop: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("summary", { style: { cursor: "pointer", fontSize: 12, color: C.muted, padding: "5px 0" }, children: t("pythonOtherDetected") }),
          discovery.environments.filter((item) => !item.eligible).map((env) => /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { fontSize: 11, overflowWrap: "anywhere", paddingTop: 6 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("code", { children: env.executable }),
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
            env.version ?? "?",
            " \xB7 ",
            t(pythonReasons[env.reason])
          ] }, env.executable))
        ] }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { padding: 14, border: `1px solid ${C.border}`, borderRadius: 12, minWidth: 0, background: C.surface2 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { fontSize: 14, fontWeight: 600, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { "aria-hidden": "true", style: { display: "inline-grid", placeItems: "center", width: 24, height: 24, borderRadius: 999, background: accentSoft, color: C.accent }, children: "2" }),
          t("mineruDeployRoot")
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("label", { htmlFor: `${id}-root`, style: { display: "block", fontSize: 12, color: C.muted, marginBottom: 5 }, children: t("mineruDeployRoot") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("input", { id: `${id}-root`, value: root, disabled: locked, style: { ...style.input, flex: 1, minWidth: 0 }, onChange: (event) => setDraftPath(setRoot)(event.target.value) }),
          pickDirectory ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "kb-btn", style: style.button, disabled: locked, onClick: () => void browse(setDraftPath(setRoot)), children: t("mineruDeployBrowse") }) : null
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("details", { style: { marginTop: 12 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("summary", { style: { cursor: "pointer", fontSize: 13, padding: "8px 0 5px" }, children: t("mineruDeployExisting") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { fontSize: 12, color: C.muted, lineHeight: 1.55 }, children: t("mineruExternalCopy") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", gap: 8 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("input", { "aria-label": t("mineruDeployExisting"), value: existing, disabled: locked, style: { ...style.input, flex: 1, minWidth: 0 }, onChange: (event) => {
              setExisting(event.target.value);
              invalidatePlan();
            } }),
            pickDirectory ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "kb-btn", style: style.button, disabled: locked, onClick: () => void browse(setDraftPath(setExisting)), children: t("mineruDeployBrowse") }) : null
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("label", { htmlFor: `${id}-python-index`, style: { display: "block", fontSize: 12, color: C.muted, marginBottom: 5 }, children: t("mineruPythonSource") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { fontSize: 12, lineHeight: 1.55, color: C.muted, margin: "0 0 8px" }, children: t("mineruPythonSourceHint") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("input", { id: `${id}-python-index`, value: pythonIndexUrl, disabled: locked || busy, style: { ...style.input, flex: "1 1 220px", minWidth: 0 }, onChange: (event) => {
              setPythonIndexUrl(event.target.value);
              setPythonIndexSaved(false);
              invalidatePlan();
            } }),
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: locked || busy || pythonIndexSaved, onClick: () => void savePythonSource(), children: t("mineruSaveSource") })
          ] })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.border}` }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "kb-btn", style: style.button, disabled: locked || !root.trim() || !python || !pythonVerified || !pythonIndexSaved, onClick: () => void check(), children: t("mineruDeployCheck") }),
      busy ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { role: "status", style: { color: C.muted, fontSize: 12 }, children: t("mineruDeployChecking") }) : null
    ] }),
    error ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { role: "alert", style: style.warningHint, children: error }) : null,
    statusError ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { role: "status", style: style.warningHint, children: statusError }) : null,
    discovery?.environments.some((item) => item.eligible) ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("details", { style: { marginTop: 10 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("summary", { style: { cursor: "pointer", fontSize: 12, color: C.muted, padding: "5px 0" }, children: t("pythonDetectedDetails") }),
      discovery.environments.filter((item) => item.eligible).map((env) => /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { fontSize: 11, overflowWrap: "anywhere", paddingTop: 6 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("code", { children: env.executable }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
        t("pythonVersion"),
        " ",
        env.version,
        " \xB7 ",
        t("pythonArchitecture"),
        " ",
        env.architecture,
        " \xB7 ",
        t("pythonSource"),
        " ",
        env.source
      ] }, env.executable))
    ] }) : null,
    status ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { "aria-live": "polite", style: { fontSize: 12, lineHeight: 1.7, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { fontWeight: 600 }, children: [
        t(phases[status.phase]),
        " \xB7 ",
        t(status.service === "running" ? "mineruServiceRunning" : status.service === "starting" ? "mineruServiceStarting" : status.service === "stopping" ? "mineruServiceStopping" : status.service === "error" ? "mineruServiceError" : "mineruServiceStopped")
      ] }),
      status.root ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { color: C.muted, overflowWrap: "anywhere" }, children: [
        t("mineruCurrentInstall"),
        ": ",
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("code", { children: status.root })
      ] }) : null,
      status.totalBytes && status.completedBytes !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("progress", { max: status.totalBytes, value: status.completedBytes, style: { width: "100%" } }),
        capacity(status.completedBytes),
        " / ",
        capacity(status.totalBytes)
      ] }) : null,
      status.validation ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 6, marginTop: 8 }, children: validationLabels.map(([key, label]) => /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("span", { style: { color: status.validation?.[key] ? C.success : C.muted }, children: [
        status.validation?.[key] ? "\u2713" : "\u25CB",
        " ",
        t(label)
      ] }, key)) }) : null,
      status.error ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("p", { role: "alert", style: style.warningHint, children: [
        status.error.code,
        ": ",
        status.error.message
      ] }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }, children: [
        status.active ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: busy, onClick: () => void action("cancel"), children: t("mineruCancelTask") }) : null,
        !status.active && status.phase === "ready" && status.service !== "running" ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: busy, onClick: () => void action("start"), children: t("mineruStart") }) : null,
        status.service === "running" ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(import_jsx_runtime8.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: busy, onClick: () => void action("stop"), children: t("mineruStop") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", style: style.button, disabled: busy, onClick: () => void action("use"), children: t("mineruUse") })
        ] }) : null
      ] }),
      applied ? /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { role: "status", children: t("mineruApplied") }) : null
    ] }) : null,
    plan ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { "aria-live": "polite", style: { marginTop: 14, padding: 12, border: `1px solid ${C.border}`, borderRadius: 10 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h4", { style: { fontSize: 13, margin: "0 0 10px" }, children: t("mineruDeployCheck") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dl", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, fontSize: 12, margin: 0 }, children: [["mineruDeployTotal", plan.capacity.totalBytes], ["mineruDeployReuse", plan.capacity.verifiedReusableBytes], ["mineruDeployRemaining", plan.capacity.downloadBytes]].map(([label, bytes]) => /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dt", { style: { color: C.muted }, children: t(label) }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("dd", { style: { margin: "4px 0", fontWeight: 600 }, children: capacity(bytes) })
      ] }, label)) }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("p", { style: { color: C.muted, fontSize: 11, overflowWrap: "anywhere" }, children: [
        plan.modelRepo,
        " \xB7 ",
        plan.modelRevision.slice(0, 12),
        " \xB7 ",
        plan.metadataDate,
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
        t("mineruDownloadSource"),
        ": ",
        plan.modelEndpoint
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: style.warningHint, children: t("mineruDeployUnknownRuntime") }),
      plan.blockers.map((code) => /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { role: "alert", style: style.warningHint, children: code === "external_models_incomplete" ? t("mineruDeployIncomplete") : code === "insufficient_model_space" ? t("mineruDeploySpace") : code }, code)),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "kb-btn", style: style.button, disabled: locked || plan.blockers.length > 0, onClick: () => setConfirming(true), children: t("mineruPrepare") })
    ] }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { fontSize: 11, lineHeight: 1.55, color: C.muted, margin: "12px 0 0" }, children: t("mineruManagedPreview") }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("dialog", { ref: dialog, onCancel: () => setConfirming(false), onClose: () => setConfirming(false), "aria-labelledby": `${id}-confirmation`, style: { maxWidth: 520, width: "calc(100% - 48px)", border: `1px solid ${C.border}`, borderRadius: 12, color: C.text, background: C.surface }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h3", { id: `${id}-confirmation`, children: t("mineruPrepare") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { fontSize: 12, lineHeight: 1.7 }, children: t("mineruConfirmPreparation") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("p", { style: { overflowWrap: "anywhere", fontSize: 12 }, children: [
        plan?.root,
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
        "MinerU ",
        plan?.runtimeVersion,
        " \xB7 Basic / ONNX",
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
        plan?.pythonIndexUrl,
        " \xB7 ",
        plan?.modelEndpoint,
        " \xB7 ",
        capacity(plan?.capacity.downloadBytes ?? 0)
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { style: { fontSize: 12 }, children: t("mineruDeployUnknownRuntime") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("p", { style: { overflowWrap: "anywhere", fontSize: 12 }, children: [
        "Python ",
        plan?.python?.version,
        " \xB7 ",
        plan?.python?.bits,
        " bit",
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("br", {}),
        plan?.python?.executable
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { style: { display: "flex", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", autoFocus: true, style: style.button, onClick: () => setConfirming(false), children: t("mineruNotNow") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "kb-btn", style: style.button, disabled: busy || !plan, onClick: () => void action("prepare"), children: t("mineruConfirm") })
      ] })
    ] })
  ] });
}

// src/ui/client/DocumentToolsSection.tsx
var import_jsx_runtime9 = require("react/jsx-runtime");
function DocumentToolsSection({ api, t, directoryActions }) {
  const [error, setError] = (0, import_react7.useState)(null);
  const [ocrStatus, setOcrStatus] = (0, import_react7.useState)({ status: "idle", progress: 0, message: "" });
  const [ocrBusy, setOcrBusy] = (0, import_react7.useState)(false);
  const refresh = (0, import_react7.useCallback)(async () => {
    try {
      setOcrStatus(await api.getOcrStatus());
    } catch (error2) {
      setError(error2 instanceof Error ? error2.message : String(error2));
    }
  }, [api]);
  (0, import_react7.useEffect)(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 1e3);
    return () => window.clearInterval(timer);
  }, [refresh]);
  const downloadOcr = (0, import_react7.useCallback)(async () => {
    setOcrBusy(true);
    setError(null);
    try {
      await api.downloadOcr();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcrBusy(false);
    }
  }, [api, refresh]);
  const removeOcr = (0, import_react7.useCallback)(async () => {
    setOcrBusy(true);
    setError(null);
    try {
      await api.removeOcr();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcrBusy(false);
    }
  }, [api, refresh]);
  const ocrReady = ocrStatus.status === "ready";
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(MineruDeploymentSection, { api, t, pickDirectory: directoryActions?.pickDirectory }),
    error !== null && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { style: style.error, children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { ...cardStyle, marginTop: 16 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { display: "flex", alignItems: "flex-start", gap: 12 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 40,
              height: 40,
              borderRadius: 12,
              flexShrink: 0,
              background: ocrReady ? accentSoft2 : C.surface2,
              color: ocrReady ? C.accent : C.muted
            },
            children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(IconScanText, { size: 18 })
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { flex: 1, minWidth: 0 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { style: { fontSize: 13, fontWeight: 600 }, children: t("ocrTitle") }),
            ocrReady && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { style: readyBadge, children: t("ready") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("p", { style: { marginTop: 2, fontSize: 12, color: C.muted, lineHeight: 1.5 }, children: t("ocrDesc") })
        ] }),
        ocrReady && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
          "button",
          {
            className: "kb-dangerbtn",
            style: style.iconOnlyButton,
            title: t("ocrRemove"),
            "aria-label": t("ocrRemove"),
            disabled: ocrBusy,
            onClick: () => void removeOcr(),
            children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(IconTrash, { size: 14 })
          }
        )
      ] }),
      ocrStatus.status === "error" && ocrStatus.message !== "" && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("p", { style: { marginTop: 8, fontSize: 12, color: C.danger, lineHeight: 1.5 }, children: ocrStatus.message }),
      ocrStatus.status === "downloading" && /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { marginTop: 12 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { style: { height: 6, width: "100%", borderRadius: 999, background: C.surface2, overflow: "hidden" }, children: /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { style: { height: "100%", width: `${ocrStatus.progress}%`, borderRadius: 999, background: C.accent, transition: "width 0.2s" } }) }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 12, color: C.muted }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("span", { children: t("localModelDownloading") }),
          /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("span", { children: [
            Math.floor(ocrStatus.progress),
            "%"
          ] })
        ] })
      ] }),
      !ocrReady && ocrStatus.status !== "downloading" && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("div", { style: { marginTop: 12, borderTop: `1px solid ${C.border}`, paddingTop: 12 }, children: /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)(
        "button",
        {
          className: "kb-btn",
          style: { ...style.button, width: "100%", justifyContent: "center" },
          disabled: ocrBusy,
          onClick: () => void downloadOcr(),
          children: [
            ocrStatus.status === "error" ? /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(IconRefresh, { size: 13 }) : /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(IconDownload, { size: 13 }),
            ocrStatus.status === "error" ? t("localModelRetry") : t("ocrDownload")
          ]
        }
      ) })
    ] })
  ] });
}
var cardStyle = {
  border: `1px solid ${C.border}`,
  borderRadius: 12,
  padding: 16,
  background: C.surface
};
var accentSoft2 = "color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 10%, transparent)";
var readyBadge = {
  fontSize: 12,
  lineHeight: 1.5,
  padding: "0 6px",
  borderRadius: 999,
  background: C.surface2,
  color: C.muted,
  flexShrink: 0
};

// src/ui/client/global-config.tsx
var import_jsx_runtime10 = require("react/jsx-runtime");
function GlobalConfigPanel(props) {
  const { api, t, onSaved, directoryActions } = props;
  const [values, setValues] = (0, import_react8.useState)(null);
  const [initial, setInitial] = (0, import_react8.useState)(null);
  const [saving, setSaving] = (0, import_react8.useState)(false);
  const [saveError, setSaveError] = (0, import_react8.useState)(null);
  const [savedFlash, setSavedFlash] = (0, import_react8.useState)(false);
  const [ollamaCaptionModels, setOllamaCaptionModels] = (0, import_react8.useState)([]);
  const [ollamaCaptionUnreachable, setOllamaCaptionUnreachable] = (0, import_react8.useState)(false);
  const [processorChecking, setProcessorChecking] = (0, import_react8.useState)(false);
  const [processorCheckResult, setProcessorCheckResult] = (0, import_react8.useState)(null);
  const [processorCheckError, setProcessorCheckError] = (0, import_react8.useState)(false);
  const [open, setOpen] = (0, import_react8.useState)(false);
  const [advancedOpen, setAdvancedOpen] = (0, import_react8.useState)(false);
  (0, import_react8.useEffect)(() => {
    let cancelled = false;
    void api.getConfig().then((config) => {
      if (cancelled) return;
      setValues(config);
      setInitial(config);
    }).catch((error) => {
      if (cancelled) return;
      setSaveError(error instanceof Error ? error.message : String(error));
    });
    return () => {
      cancelled = true;
    };
  }, [api]);
  const ollamaBaseFor = (url) => url.trim() === "" ? "http://127.0.0.1:11434" : url.trim();
  (0, import_react8.useEffect)(() => {
    if (values === null) return;
    let cancelled = false;
    void api.listOllamaModels(ollamaBaseFor(values.imageCaptionBaseUrl)).then(({ models }) => {
      if (cancelled) return;
      setOllamaCaptionModels(models.map((m) => m.name));
      setOllamaCaptionUnreachable(false);
    }).catch(() => {
      if (cancelled) return;
      setOllamaCaptionModels([]);
      setOllamaCaptionUnreachable(true);
    });
    return () => {
      cancelled = true;
    };
  }, [api, values?.imageCaptionBaseUrl]);
  const dirty = (0, import_react8.useMemo)(() => {
    if (values === null || initial === null) return false;
    return JSON.stringify(values) !== JSON.stringify(initial);
  }, [values, initial]);
  if (values === null || initial === null) {
    return /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { padding: 18, fontSize: 13, color: C.muted }, children: saveError ?? t("loading") });
  }
  const patch = (p) => setValues((prev) => prev === null ? prev : { ...prev, ...p });
  const NUMBER_RANGES = {
    documentProcessingTimeoutMs: { min: 1e4, max: 72e5, int: true }
  };
  const patchNumber = (key, raw) => {
    if (raw.trim() === "") return;
    let n = Number(raw);
    if (!Number.isFinite(n)) return;
    const range = NUMBER_RANGES[key];
    if (range !== void 0) {
      if (range.int === true) n = Math.trunc(n);
      if (n < range.min) n = range.min;
      if (range.max !== void 0 && n > range.max) n = range.max;
    }
    patch({ [key]: n });
  };
  const save = async () => {
    setSaveError(null);
    setSavedFlash(false);
    const overrides = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== initial[key]));
    setSaving(true);
    try {
      const stored = await api.setConfig(overrides);
      setValues(stored);
      setInitial(stored);
      setSavedFlash(true);
      onSaved?.();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };
  const checkProcessor = async () => {
    setProcessorChecking(true);
    setProcessorCheckResult(null);
    try {
      const result = await api.checkProcessor();
      setProcessorCheckError(false);
      setProcessorCheckResult(
        `${t("processorCheckSuccess")} \xB7 ${result.version} \xB7 ${result.tiers.join(", ")}`
      );
    } catch (error) {
      setProcessorCheckError(true);
      setProcessorCheckResult(error instanceof Error ? error.message : String(error));
    } finally {
      setProcessorChecking(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("section", { style: { border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface2, overflow: "hidden" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
      "button",
      {
        type: "button",
        onClick: () => setOpen((v) => !v),
        "aria-expanded": open,
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          padding: "14px 16px",
          border: "none",
          background: "transparent",
          cursor: "pointer",
          font: "inherit",
          textAlign: "left",
          color: C.text
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { style: { fontSize: 15, fontWeight: 600 }, children: t("knowledgeSettings") }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { style: { color: C.muted, fontSize: 12 }, children: open ? "\u25BE" : "\u25B8" })
        ]
      }
    ),
    open && /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 14, padding: "0 16px 16px" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { fontSize: 12, color: C.muted, lineHeight: 1.6 }, children: t("globalConfigHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(Section2, { title: t("docProcessing"), hint: t("docProcessingHint"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
          "select",
          {
            style: style.input,
            value: values.documentProcessorProvider,
            "aria-label": t("docProcessing"),
            onChange: (e) => patch({ documentProcessorProvider: e.target.value }),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "builtin", children: t("processorBuiltin") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "mineru-local", children: t("mineruLocalOption") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "mineru", children: t("mineruOption") })
            ]
          }
        ),
        values.documentProcessorProvider === "mineru" && /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
            "input",
            {
              style: style.input,
              type: "password",
              placeholder: "MinerU API Key",
              value: values.mineruApiKey,
              onChange: (e) => patch({ mineruApiKey: e.target.value })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
            "input",
            {
              style: style.input,
              placeholder: t("mineruHostPlaceholder"),
              value: values.mineruApiHost,
              onChange: (e) => patch({ mineruApiHost: e.target.value })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { fontSize: 12, color: C.muted, lineHeight: 1.6 }, children: t("processorMineruDesc") })
        ] }),
        values.documentProcessorProvider === "mineru-local" && /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("label", { style: { display: "block", fontSize: 13, lineHeight: 1.5 }, children: [
            t("mineruLocalUrl"),
            /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("input", { style: { ...style.input, marginTop: 6 }, value: values.mineruLocalUrl ?? "http://127.0.0.1:8000", onChange: (e) => patch({ mineruLocalUrl: e.target.value }), spellCheck: false })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("label", { style: { display: "block", fontSize: 13, lineHeight: 1.5 }, children: [
            t("mineruLocalKey"),
            /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("input", { style: { ...style.input, marginTop: 6 }, type: "password", autoComplete: "new-password", value: values.mineruLocalApiKey ?? "", onChange: (e) => patch({ mineruLocalApiKey: e.target.value }) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("label", { style: { display: "block", fontSize: 13, lineHeight: 1.5 }, children: [
            t("mineruTier"),
            /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("select", { style: { ...style.input, marginTop: 6 }, value: values.mineruTier ?? "basic", onChange: (e) => patch({ mineruTier: e.target.value }), children: [
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "flash", children: t("mineruFlash") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "basic", children: t("mineruBasic") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "standard", children: t("mineruStandard") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "advanced", children: t("mineruAdvanced") })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { fontSize: 12, color: C.muted, lineHeight: 1.6 }, children: t("mineruLocalDesc") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(FieldRow, { label: t("processingTimeout"), children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("input", { type: "number", style: { ...style.input, width: 140 }, min: 1e4, max: 72e5, step: 1e3, value: values.documentProcessingTimeoutMs ?? 18e5, onChange: (e) => patchNumber("documentProcessingTimeoutMs", e.target.value) }) }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(FieldRow, { label: t("structuredChunking"), hint: t("structuredChunkingHint"), children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(Switch, { checked: values.structuredChunking ?? true, onChange: (v) => patch({ structuredChunking: v }) }) }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 12, marginTop: 14, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
            "button",
            {
              type: "button",
              style: { ...style.button, opacity: dirty || processorChecking ? 0.6 : 1 },
              disabled: dirty || processorChecking,
              onClick: () => void checkProcessor(),
              children: t(processorChecking ? "processorChecking" : "processorCheck")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { fontSize: 12, color: C.muted }, children: t("processorCheckSaved") })
        ] }),
        !dirty && processorCheckResult !== null && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
          "div",
          {
            role: "status",
            style: { fontSize: 12, marginTop: 6, color: processorCheckError ? C.danger : C.success },
            children: processorCheckResult
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { fontSize: 13, color: C.muted, lineHeight: 1.6, marginTop: 14 }, children: t("imageCaptionHint") }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
          "select",
          {
            style: { ...style.input, marginTop: 8 },
            value: values.imageCaptionProvider,
            onChange: (e) => {
              const provider = e.target.value;
              if (provider === "ollama") {
                const next = ollamaCaptionModels.includes(values.imageCaptionModel) ? values.imageCaptionModel : ollamaCaptionModels[0] ?? "";
                patch({ imageCaptionProvider: provider, imageCaptionModel: next });
              } else {
                patch({ imageCaptionProvider: provider });
              }
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "off", children: t("imageCaptionOff") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "openai", children: t("imageCaptionOpenAI") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "ollama", children: t("imageCaptionOllama") })
            ]
          }
        ),
        values.imageCaptionProvider !== "off" && /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }, children: [
          values.imageCaptionProvider === "ollama" ? /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
            "select",
            {
              style: style.input,
              value: ollamaCaptionModels.includes(values.imageCaptionModel) ? values.imageCaptionModel : "",
              onChange: (e) => {
                if (e.target.value !== "") patch({ imageCaptionModel: e.target.value });
              },
              children: [
                ollamaCaptionModels.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "", children: ollamaCaptionUnreachable ? t("ollamaUnreachable") : t("noOllamaModels") }),
                !ollamaCaptionModels.includes(values.imageCaptionModel) && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: "", children: values.imageCaptionModel.trim() !== "" ? `${values.imageCaptionModel}${t("staleModelSuffix")}` : t("selectModelPlaceholder") }),
                ollamaCaptionModels.map((name) => /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("option", { value: name, children: name }, name))
              ]
            }
          ) : /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
            "input",
            {
              style: style.input,
              placeholder: t("visionModelPlaceholder"),
              value: values.imageCaptionModel,
              onChange: (e) => patch({ imageCaptionModel: e.target.value })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
            "input",
            {
              style: style.input,
              placeholder: values.imageCaptionProvider === "ollama" ? t("captionBaseUrlOllamaPlaceholder") : t("captionBaseUrlPlaceholder"),
              value: values.imageCaptionBaseUrl,
              onChange: (e) => patch({ imageCaptionBaseUrl: e.target.value })
            }
          ),
          values.imageCaptionProvider === "openai" && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
            "input",
            {
              style: style.input,
              type: "password",
              placeholder: "API Key",
              value: values.imageCaptionApiKey,
              onChange: (e) => patch({ imageCaptionApiKey: e.target.value })
            }
          )
        ] })
      ] }),
      saveError !== null && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: style.error, children: saveError }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1px solid ${C.border}`, paddingTop: 10 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
          "button",
          {
            style: { ...style.ghostButton, opacity: dirty ? 1 : 0.45 },
            disabled: !dirty || saving,
            onClick: () => setValues(initial),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(IconRefresh, { size: 13 }),
              t("reset")
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { style: { fontSize: 12, color: C.success }, children: savedFlash && !dirty ? t("saved") : "" }),
        /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("button", { className: "kb-primary", style: style.primary, disabled: !dirty || saving, onClick: () => void save(), children: saving ? t("saving") : t("save") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("section", { style: { borderTop: `1px solid ${C.border}`, paddingTop: 4 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
          "button",
          {
            type: "button",
            onClick: () => setAdvancedOpen((v) => !v),
            "aria-expanded": advancedOpen,
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              padding: "7px 0",
              border: "none",
              background: "transparent",
              cursor: "pointer",
              font: "inherit",
              textAlign: "left",
              color: C.text
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { style: { fontSize: 15, fontWeight: 600 }, children: t("documentTools") }),
              /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { style: { color: C.muted, fontSize: 12 }, children: advancedOpen ? "\u25BE" : "\u25B8" })
            ]
          }
        ),
        advancedOpen && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { marginTop: 8 }, children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(DocumentToolsSection, { api, t, directoryActions }) })
      ] })
    ] })
  ] });
}
function Section2(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("section", { style: { border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface2, padding: "16px 16px 12px" }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("h3", { style: { fontSize: 15, fontWeight: 600, margin: "0 0 4px", color: C.text }, children: props.title }),
    props.hint !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { fontSize: 12, color: C.muted, lineHeight: 1.6, marginBottom: 12 }, children: props.hint }),
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 10 }, children: props.children })
  ] });
}

// ../dsh-project-core/src/models/client/directory-actions.js
function record(value) {
  return value !== null && (typeof value === "object" || typeof value === "function") ? value : void 0;
}
function method(owner, name) {
  const value = record(owner)?.[name];
  return typeof value === "function" ? value.bind(owner) : void 0;
}
function sessionOf(remote) {
  try {
    return record(remote)?.session;
  } catch {
    return void 0;
  }
}
function remoteValue(response) {
  const result = record(response);
  if (result?.ok === true) return result.value;
  if (result?.ok === false) {
    const message = record(result.error)?.message;
    throw new Error(typeof message === "string" ? message : typeof result.error === "string" ? result.error : "DSH directory operation failed");
  }
  throw new Error("DSH returned an invalid directory operation response");
}
function liveDirectoryActions(resolve) {
  const current = () => createDirectoryActions(resolve());
  const pickDirectory = async () => {
    const pick = current().pickDirectory;
    if (pick === void 0) throw new Error("DSH directory picker is unavailable");
    return pick();
  };
  const openPath = async (path) => {
    const open = current().openPath;
    if (open === void 0) throw new Error("DSH directory opener is unavailable");
    await open(path);
  };
  const canOpenPath = async () => {
    const canOpen = current().canOpenPath;
    return canOpen === void 0 ? false : canOpen();
  };
  const actions = {};
  Object.defineProperties(actions, {
    pickDirectory: {
      enumerable: true,
      get: () => current().pickDirectory === void 0 ? void 0 : pickDirectory
    },
    openPath: {
      enumerable: true,
      get: () => current().openPath === void 0 ? void 0 : openPath
    },
    canOpenPath: {
      enumerable: true,
      get: () => current().canOpenPath === void 0 ? void 0 : canOpenPath
    }
  });
  return actions;
}
function createDirectoryActions(services) {
  if (typeof services === "function") return liveDirectoryActions(services);
  const actions = {};
  const pick = method(services.nativePicker, "pick") ?? method(services.uiWorkspace, "pickDirectory") ?? method(services.workspaces, "pickDirectory");
  if (pick !== void 0) {
    actions.pickDirectory = async () => {
      const path = await pick();
      if (path === null || path === "") return null;
      if (typeof path === "string") return path;
      throw new Error("DSH directory picker returned an invalid path");
    };
  }
  const session = sessionOf(services.remote);
  const open = method(session, "openWorkspacePath");
  if (open !== void 0) {
    const canOpen = method(session, "canOpenWorkspacePath");
    actions.canOpenPath = async () => {
      if (canOpen === void 0) return true;
      const available = remoteValue(await canOpen());
      if (typeof available !== "boolean") throw new Error("DSH returned an invalid directory capability response");
      return available;
    };
    actions.openPath = async (path) => {
      const result = record(remoteValue(await open({ path })));
      if (result?.opened !== true) throw new Error("DSH did not open the directory");
    };
  } else {
    const legacyOpen = method(services.workspaces, "openPath");
    if (legacyOpen !== void 0) {
      actions.canOpenPath = async () => true;
      actions.openPath = async (path) => {
        await legacyOpen(path);
      };
    }
  }
  return actions;
}

// src/ui/client/locales.ts
var zh = {
  mineruLocalOption: "MinerU\uFF08\u672C\u5730 / \u81EA\u90E8\u7F72 V1\uFF09",
  mineruLocalDesc: "\u6587\u4EF6\u53EA\u53D1\u9001\u5230\u6B64\u81EA\u90E8\u7F72\u5730\u5740\u3002\u670D\u52A1\u9700\u72EC\u7ACB\u5B89\u88C5\uFF1B\u6B64\u63D2\u4EF6\u4E0D\u4E0B\u8F7D\u6A21\u578B\uFF0C\u4E5F\u4E0D\u4F1A\u81EA\u52A8\u8F6C\u5230\u4E91\u7AEF\u3002\u7531 MinerU \u63D0\u4F9B\u89E3\u6790\u3002",
  mineruLocalUrl: "\u670D\u52A1\u5730\u5740",
  mineruLocalKey: "\u670D\u52A1\u5BC6\u94A5\uFF08\u53EF\u9009\uFF09",
  mineruTier: "\u89E3\u6790\u6863\u4F4D",
  mineruFlash: "\u6781\u901F flash \xB7 \u539F\u751F\u6587\u6863 / \u9884\u89C8",
  mineruBasic: "\u57FA\u7840 basic \xB7 CPU OCR\u3001\u8868\u683C\u3001\u516C\u5F0F",
  mineruStandard: "\u6807\u51C6 standard \xB7 \u5C0F\u6A21\u578B + VLM",
  mineruAdvanced: "\u9AD8\u7EA7 advanced \xB7 \u66F4\u591A\u63A8\u7406\u8BA1\u7B97",
  processingTimeout: "\u6587\u6863\u5904\u7406\u603B\u8D85\u65F6\uFF08\u6BEB\u79D2\uFF09",
  structuredChunking: "\u6309\u6587\u6863\u7ED3\u6784\u5207\u5757",
  structuredChunkingHint: "\u4EC5\u5BF9\u542B\u7ED3\u6784\u4FE1\u606F\u7684\u6587\u6863\u4FDD\u7559\u8868\u683C\u3001\u516C\u5F0F\u548C\u56FE\u6CE8\u5355\u5143\uFF1B\u666E\u901A\u6587\u672C\u6CBF\u7528\u539F\u5207\u5757\u65B9\u5F0F\u3002",
  processingInfo: "\u89E3\u6790\u6765\u6E90",
  processingComplete: "\u5B8C\u6574",
  processingPartial: "\u90E8\u5206\u89E3\u6790",
  processingUnknown: "\u5B8C\u6574\u6027\u672A\u77E5",
  processorCheck: "\u6D4B\u8BD5\u5DF2\u4FDD\u5B58\u914D\u7F6E",
  processorChecking: "\u6B63\u5728\u8FDE\u63A5\u2026",
  processorCheckSuccess: "\u8FDE\u63A5\u6210\u529F",
  processorCheckSaved: "\u5148\u4FDD\u5B58\u5904\u7406\u5668\u914D\u7F6E\uFF0C\u518D\u6D4B\u8BD5\u8FDE\u63A5\u3002\u6D4B\u8BD5\u53EA\u68C0\u67E5\u670D\u52A1\u80FD\u529B\uFF0C\u4E0D\u4E0A\u4F20\u6587\u4EF6\u3002",
  loading: "\u52A0\u8F7D\u4E2D\u2026",
  cacheDirBrowse: "\u9009\u62E9\u6587\u4EF6\u5939",
  cacheDirHint: "\u5D4C\u5165 / \u91CD\u6392 / OCR \u6A21\u578B\u6587\u4EF6\u4E0B\u8F7D\u5230\u8FD9\u91CC\uFF08\u652F\u6301 ~ \u4E0E DSH_HOME \u53D8\u91CF\uFF09\u3002\u6CE8\u610F\uFF1A\u300C\u4FDD\u5B58\u300D\u53EA\u5207\u6362\u914D\u7F6E\u6307\u5411\u3001\u4E0D\u79FB\u52A8\u6587\u4EF6\uFF1B\u8981\u642C\u52A8\u5DF2\u6709\u6A21\u578B\u8BF7\u70B9\u300C\u8FC1\u79FB\u6A21\u578B\u5230\u6B64\u5904\u300D\u3002",
  cacheDirMigrate: "\u8FC1\u79FB\u6A21\u578B\u5230\u6B64\u5904",
  cacheDirMigrated: "\u6A21\u578B\u7F13\u5B58\u5DF2\u8FC1\u79FB\u5230 {to}\uFF08\u79FB\u52A8\u6761\u76EE\uFF1A{count}\uFF09",
  cacheDirMigrateNone: "\u6CA1\u6709\u53EF\u8FC1\u79FB\u7684\u6A21\u578B\u76EE\u5F55\uFF08\u6E90\u4E0E\u76EE\u6807\u76F8\u540C\uFF0C\u6216\u76EE\u6807\u76EE\u5F55\u5DF2\u5B58\u5728\u540C\u540D\u6761\u76EE\uFF09",
  cacheDirOpen: "\u6253\u5F00\u76EE\u5F55",
  cacheDirOpenUnavailable: "\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u6253\u5F00\u76EE\u5F55\uFF1B\u53EF\u624B\u52A8\u590D\u5236\u76EE\u5F55\u8DEF\u5F84\u5230\u6587\u4EF6\u7BA1\u7406\u5668",
  cacheDirPickUnavailable: "\u6587\u4EF6\u5939\u9009\u62E9\u4E0D\u53EF\u7528\uFF08\u5F53\u524D\u73AF\u5883\u65E0\u76EE\u5F55\u9009\u62E9\u80FD\u529B\uFF09",
  cacheDirSaved: "\u5DF2\u4FDD\u5B58\u7F13\u5B58\u76EE\u5F55\uFF08\u4EC5\u5207\u6362\u914D\u7F6E\uFF0C\u6587\u4EF6\u672A\u79FB\u52A8\uFF1B\u5982\u9700\u79FB\u52A8\u5DF2\u6709\u6A21\u578B\u8BF7\u70B9\u300C\u8FC1\u79FB\u6A21\u578B\u5230\u6B64\u5904\u300D\uFF09",
  cacheDirTitle: "\u672C\u5730\u6A21\u578B\u7F13\u5B58\u76EE\u5F55",
  customRerankAccept: "\u6211\u4E86\u89E3\u81EA\u5B9A\u4E49\u6A21\u578B\u5C5E\u4E8E\u5B9E\u9A8C\u6027\u652F\u6301\uFF0C\u5E76\u540C\u610F\u4E0B\u8F7D\u540E\u6267\u884C\u672C\u5730\u517C\u5BB9\u6027\u81EA\u68C0",
  customRerankAdd: "\u6DFB\u52A0\u5E76\u9A8C\u8BC1",
  customRerankHint: "\u5B9E\u9A8C\u6027\u529F\u80FD\uFF1A\u4EC5\u652F\u6301\u65E0\u9700\u8FDC\u7A0B\u81EA\u5B9A\u4E49\u4EE3\u7801\u3001\u5E76\u80FD\u8FD4\u56DE\u5355 logit \u7684 Hugging Face ONNX sequence-classification \u6A21\u578B\u3002",
  customRerankTitle: "\u9AD8\u7EA7\uFF1A\u6DFB\u52A0\u81EA\u5B9A\u4E49\u672C\u5730 reranker",
  hfMirror: "Hugging Face \u955C\u50CF\u7AD9",
  hfMirrorHint: "\u65E0\u6CD5\u76F4\u8FDE huggingface.co \u65F6\u586B\u955C\u50CF\u5730\u5740\uFF08\u5982 https://hf-mirror.com\uFF09\uFF0C\u7ACB\u5373\u751F\u6548\uFF1B\u7559\u7A7A\u4F7F\u7528\u5B98\u65B9\u6E90\u6216 HF_ENDPOINT \u73AF\u5883\u53D8\u91CF\u3002",
  hfMirrorSave: "\u4FDD\u5B58",
  localModelRetry: "\u91CD\u8BD5",
  localWorkerIdleTimeoutMs: "\u672C\u5730\u6A21\u578B worker \u7A7A\u95F2\u8D85\u65F6\uFF08\u6BEB\u79D2\uFF0C0 = \u6A21\u578B\u5E38\u9A7B\uFF09",
  localWorkerIdleTimeoutMsHint: "\u672C\u5730\u5D4C\u5165\u6A21\u578B\u7A7A\u95F2\u8BE5\u65F6\u957F\u540E\u4F1A\u88AB\u5378\u8F7D\u4EE5\u91CA\u653E\u5185\u5B58\uFF08\u7EA6 600MB\uFF09\uFF0C\u4F46 worker \u8FDB\u7A0B\u4FDD\u7559\u2014\u2014onnxruntime \u7ED1\u5B9A\u53EA\u5728\u8FDB\u7A0B\u5185\u52A0\u8F7D\u4E00\u6B21\uFF0C\u4E0D\u4F1A\u51FA\u73B0 Linux \u4E0A\u7684\u91CD\u8F7D\u5931\u8D25\uFF08Module did not self-register\uFF09\uFF1B\u4E0B\u6B21\u8BF7\u6C42\u4ECE\u78C1\u76D8\u91CD\u8F7D\u6A21\u578B\uFF08\u7EA6 1 \u79D2\uFF09\u30020 = \u6A21\u578B\u5E38\u9A7B\uFF08\u6700\u5FEB\uFF0C\u5360\u7528\u5185\u5B58\uFF09",
  mineruApplied: "\u5DF2\u8BBE\u4E3A\u5168\u5C40\u9ED8\u8BA4\uFF1B\u77E5\u8BC6\u5E93\u5DF2\u6709\u7684\u5355\u72EC\u914D\u7F6E\u4ECD\u4F18\u5148\u751F\u6548\u3002",
  mineruCancelTask: "\u53D6\u6D88\u5F53\u524D\u4EFB\u52A1",
  mineruConfirm: "\u786E\u8BA4\u5B89\u88C5\u4E0E\u4E0B\u8F7D",
  mineruConfirmPreparation: "\u5C06\u5728\u6240\u9009\u76EE\u5F55\u521B\u5EFA\u72EC\u7ACB Python \u73AF\u5883\uFF0C\u4ECE PyPI \u5B89\u88C5 MinerU 4.0.6 \u53CA\u4F9D\u8D56\uFF0C\u4ECE Hugging Face \u4E0B\u8F7D\u56FA\u5B9A\u7248\u672C\u6A21\u578B\uFF0C\u5E76\u7528\u516C\u5F00\u6D4B\u8BD5 PDF \u81EA\u68C0\u3002\u8FD0\u884C\u73AF\u5883\u603B\u5360\u7528\u5C1A\u4E0D\u786E\u5B9A\uFF0C\u8BF7\u9884\u7559\u989D\u5916\u7A7A\u95F4\u3002\u8BF7\u786E\u8BA4\u63A5\u53D7\u4E0A\u6E38\u8F6F\u4EF6\u4E0E\u6A21\u578B\u5404\u81EA\u7684\u8BB8\u53EF\u8BC1\uFF1B\u4E0D\u4F1A\u81EA\u52A8\u5207\u6362\u73B0\u6709\u89E3\u6790\u914D\u7F6E\u3002",
  mineruCurrentInstall: "\u5F53\u524D\u5DF2\u9A8C\u8BC1\u5B89\u88C5\u76EE\u5F55",
  mineruDeployBrowse: "\u9009\u62E9\u76EE\u5F55",
  mineruDeployCheck: "\u68C0\u67E5\u8DEF\u5F84\u4E0E\u5BB9\u91CF",
  mineruDeployChecking: "\u6B63\u5728\u6838\u9A8C\u6587\u4EF6\uFF0C\u8BF7\u7A0D\u5019\u2026",
  mineruDeployDescription: "\u53EF\u9009\u72EC\u7ACB\u90E8\u7F72\uFF0C\u4E0D\u590D\u7528\u5411\u91CF\u6216\u91CD\u6392\u6A21\u578B\uFF0C\u4E5F\u4E0D\u6539\u53D8\u73B0\u6709\u4E91 API \u914D\u7F6E\u3002Basic \u4F7F\u7528 ONNX \u89E3\u6790\u6A21\u578B\u3002",
  mineruDeployExisting: "\u5DF2\u6709 MinerU \u6A21\u578B\u76EE\u5F55\uFF08\u53EF\u9009\uFF0C\u53EA\u8BFB\u6838\u9A8C\uFF09",
  mineruDeployIncomplete: "\u5DF2\u6709\u6A21\u578B\u7F3A\u5931\u6216\u6458\u8981\u4E0D\u5339\u914D\u3002\u4E0D\u4F1A\u4FEE\u6539\u8BE5\u76EE\u5F55\uFF0C\u8BF7\u9009\u62E9\u5B8C\u6574\u6A21\u578B\u76EE\u5F55\u6216\u6E05\u7A7A\u6B64\u9009\u9879\u3002",
  mineruDeployRoot: "\u72EC\u7ACB\u5B89\u88C5\u76EE\u5F55",
  mineruDeploySpace: "\u53EF\u7528\u7A7A\u95F4\u4E0D\u8DB3\u4EE5\u5B8C\u6210\u6A21\u578B\u4E0B\u8F7D\u4E0E\u6682\u5B58\u3002",
  mineruDeployTitle: "MinerU \u672C\u5730\u89E3\u6790 \xB7 \u90E8\u7F72\u9884\u68C0",
  mineruDeployUnknownRuntime: "\u4EE5\u4E0A\u4EC5\u4E3A\u6A21\u578B\u5BB9\u91CF\u3002Python\u3001\u8FD0\u884C\u73AF\u5883\u4E0E\u4F9D\u8D56\u5360\u7528\u5C1A\u672A\u786E\u5B9A\uFF0C\u4E0D\u5305\u542B\u5728\u6B64\u6570\u503C\u4E2D\u3002",
  mineruDownloadSource: "\u6A21\u578B\u4E0B\u8F7D\u6E90",
  mineruExternalCopy: "\u5916\u90E8\u6A21\u578B\u5C06\u590D\u5236\u5230\u72EC\u7ACB\u5B89\u88C5\u76EE\u5F55\uFF0C\u539F\u76EE\u5F55\u4FDD\u6301\u53EA\u8BFB\uFF1B\u514D\u4E0B\u8F7D\u4E0D\u4EE3\u8868\u514D\u78C1\u76D8\u5360\u7528\u3002",
  mineruManagedPreview: "\u5B9E\u9A8C\u6027\u6258\u7BA1\u90E8\u7F72\uFF1A\u76EE\u524D\u4EC5 Basic / ONNX\uFF0C\u4F7F\u7528\u9009\u5B9A Python \u521B\u5EFA\u72EC\u7ACB\u73AF\u5883\uFF0C\u4E0D\u4FEE\u6539\u539F\u6709\u73AF\u5883\u3002\u5C1A\u672A\u901A\u8FC7\u771F\u5B9E\u6A21\u578B\u548C\u8DE8\u5E73\u53F0\u5B9E\u673A\u9A8C\u6536\u3002Standard/Advanced \u6682\u8BF7\u4F7F\u7528\u5916\u90E8\u670D\u52A1\u3002",
  mineruNotNow: "\u6682\u4E0D\u5B89\u88C5",
  mineruPrepare: "\u51C6\u5907\u672C\u5730 MinerU",
  mineruPythonSource: "Python \u5305\u4E0B\u8F7D\u6E90",
  mineruPythonSourceHint: "\u7528\u4E8E\u72EC\u7ACB MinerU \u73AF\u5883\uFF0C\u9ED8\u8BA4\u4F7F\u7528\u5B98\u65B9 PyPI\u3002\u53EA\u63A5\u53D7 HTTPS \u5730\u5740\uFF1B\u4FEE\u6539\u540E\u8BF7\u4FDD\u5B58\u5E76\u91CD\u65B0\u9884\u68C0\u3002",
  mineruSaveSource: "\u4FDD\u5B58\u4E0B\u8F7D\u6E90",
  mineruStart: "\u542F\u52A8\u670D\u52A1",
  mineruStop: "\u505C\u6B62\u670D\u52A1",
  mineruUse: "\u8BBE\u4E3A\u5168\u5C40\u9ED8\u8BA4\u89E3\u6790\u5668",
  localModelDownload: "\u4E0B\u8F7D",
  localModelRemove: "\u5220\u9664",
  rerankLastValidated: "\u6700\u8FD1\u9A8C\u8BC1\uFF1A",
  rerankRevalidate: "\u91CD\u65B0\u9A8C\u8BC1",
  noLocalModels: "\u6682\u65E0\u672C\u5730\u6A21\u578B",
  ocrDesc: "\u4E0B\u8F7D PaddleOCR \u6A21\u578B\uFF08\u7EA6 25MB\uFF0C\u5B8C\u6574\u4E2D\u6587\u8BC6\u522B\uFF09\u540E\uFF0C\u626B\u63CF\u7248 PDF\uFF08\u65E0\u6587\u672C\u5C42\uFF09\u81EA\u52A8\u8BC6\u522B\u51FA\u6587\u5B57\u5E76\u8FDB\u7D22\u5F15",
  ocrDownload: "\u4E0B\u8F7D OCR \u6A21\u578B",
  ocrRemove: "\u5220\u9664 OCR \u6A21\u578B",
  ocrTitle: "\u672C\u5730 OCR\uFF08\u626B\u63CF\u4EF6\u8BC6\u522B\uFF09",
  pythonArchitecture: "\u67B6\u6784",
  pythonChoose: "\u9009\u62E9\u5DF2\u68C0\u6D4B\u5230\u7684\u89E3\u91CA\u5668",
  pythonDetect: "\u91CD\u65B0\u68C0\u6D4B\u73AF\u5883",
  pythonDetectedDetails: "\u5DF2\u68C0\u6D4B\u5230\u7684 Python \u8BE6\u60C5",
  pythonEligible: "\u53EF\u7528\u4E8E\u5C1D\u8BD5\u90E8\u7F72",
  pythonLimited: "\u68C0\u6D4B\u5230\u7684\u73AF\u5883\u8F83\u591A\uFF1B\u672A\u663E\u793A\u7684\u73AF\u5883\u53EF\u624B\u52A8\u6307\u5B9A\u3002",
  pythonManualHint: "\u4F8B\u5982 Windows\uFF1AC:\\Python313\\python.exe\uFF1BmacOS/Linux\uFF1A/usr/bin/python3\u3002",
  pythonMissing: "\u6CA1\u6709\u53D1\u73B0\u53EF\u7528\u73AF\u5883\u3002\u53EF\u586B\u5199 Python \u53EF\u6267\u884C\u6587\u4EF6\u8DEF\u5F84\u540E\u9A8C\u8BC1\u3002",
  pythonOtherDetected: "\u5176\u4ED6\u68C0\u6D4B\u5230\u7684\u73AF\u5883",
  pythonPath: "Python \u53EF\u6267\u884C\u6587\u4EF6\u8DEF\u5F84",
  pythonRefreshHint: "\u8DEF\u5F84\u5DF2\u4ECE\u6D4F\u89C8\u5668\u8BBE\u7F6E\u6062\u590D\u3002\u90E8\u7F72\u524D\u8BF7\u91CD\u65B0\u68C0\u6D4B\uFF0C\u786E\u8BA4\u89E3\u91CA\u5668\u4ECD\u53EF\u7528\u3002",
  pythonRemembered: "\u5DF2\u8BB0\u4F4F\u7684\u8DEF\u5F84",
  pythonSource: "\u53D1\u73B0\u6765\u6E90",
  pythonVerify: "\u9A8C\u8BC1\u5E76\u8BB0\u4F4F",
  pythonVersion: "\u7248\u672C",
  statusPollFailed: "\u72B6\u6001\u5237\u65B0\u5931\u8D25",
  processingReused: "\u590D\u7528\u4E86\u5DF2\u6709\u8BC1\u636E",
  reparseDocument: "\u91CD\u65B0\u89E3\u6790\u6E90\u6587\u4EF6",
  rechunkDocument: "\u590D\u7528\u89E3\u6790\u7ED3\u679C\u91CD\u65B0\u5207\u5757",
  evidence: "\u7ED3\u6784\u8BC1\u636E",
  evidenceEmpty: "\u6B64\u6587\u6863\u6CA1\u6709\u53EF\u7528\u7684\u7ED3\u6784\u8BC1\u636E\u3002",
  evidenceNext: "\u7EE7\u7EED\u8BFB\u53D6",
  evidenceBack: "\u4E0A\u4E00\u6BB5",
  evidenceRetry: "\u91CD\u65B0\u52A0\u8F7D",
  sourcePage: "\u539F\u6587\u7B2C {page} \u9875",
  sourceBlock: "\u5757",
  sourceRegion: "\u5757\u533A\u57DF\uFF08\u5F52\u4E00\u5316\u5750\u6807\uFF09",
  sourceAsset: "\u67E5\u770B\u9644\u4EF6",
  sourceUnavailable: "\u539F\u6587\u4F4D\u7F6E\u672A\u77E5",
  stageQueued: "\u6392\u961F\u4E2D",
  stageChecking: "\u68C0\u67E5\u670D\u52A1",
  stageUploading: "\u4E0A\u4F20\u81F3\u914D\u7F6E\u670D\u52A1",
  stageParsing: "\u89E3\u6790\u4E2D",
  stageDownloading: "\u4E0B\u8F7D\u89E3\u6790\u7ED3\u679C",
  stageNormalizing: "\u6574\u7406\u7ED3\u6784\u8BC1\u636E",
  stageIndexing: "\u5EFA\u7ACB\u7D22\u5F15",
  stageCompleted: "\u5904\u7406\u5B8C\u6210",
  stageFailed: "\u5904\u7406\u5931\u8D25",
  stageCanceled: "\u5DF2\u53D6\u6D88",
  nav: "\u77E5\u8BC6\u5E93",
  newBase: "\u65B0\u5EFA\u77E5\u8BC6\u5E93",
  baseName: "\u540D\u79F0",
  baseDescription: "\u63CF\u8FF0",
  create: "\u521B\u5EFA",
  cancel: "\u53D6\u6D88",
  save: "\u4FDD\u5B58",
  delete: "\u5220\u9664",
  rename: "\u91CD\u547D\u540D",
  confirmDeleteBase: "\u5220\u9664\u540E\u5C06\u65E0\u6CD5\u6062\u590D\u8BE5\u77E5\u8BC6\u5E93\u3002",
  documents: "\u6587\u6863",
  addText: "\u6DFB\u52A0\u6587\u672C",
  textTitlePlaceholder: "\u4E3A\u8FD9\u7BC7\u7B14\u8BB0\u53D6\u4E2A\u540D\u5B57",
  textContentPlaceholder: "\u5728\u6B64\u8F93\u5165\u7B14\u8BB0\u5185\u5BB9\u2026",
  textContentLabel: "\u5185\u5BB9",
  addTextButton: "\u6DFB\u52A0",
  addDocument: "\u6DFB\u52A0\u6570\u636E\u6E90",
  tabText: "\u7B14\u8BB0",
  tabFile: "\u6587\u4EF6",
  tabUrl: "\u94FE\u63A5",
  uploadAll: "\u4E0A\u4F20\u5168\u90E8",
  queuedFiles: "\u4E2A\u6587\u4EF6\u5F85\u4E0A\u4F20",
  processing: "\u5904\u7406\u4E2D\u2026",
  searchBases: "\u641C\u7D22\u77E5\u8BC6\u5E93\u2026",
  noDocsHint: "\u7C98\u8D34\u6587\u672C\u3001\u4E0A\u4F20\u6587\u4EF6\u6216\u5BFC\u5165\u7F51\u9875\uFF0C\u5F00\u59CB\u79EF\u7D2F\u77E5\u8BC6",
  baseSettings: "\u77E5\u8BC6\u5E93\u8BBE\u7F6E",
  editBase: "\u7F16\u8F91\u77E5\u8BC6\u5E93",
  confirmDeleteDoc: "\u5220\u9664\u8BE5\u6587\u6863\u53CA\u5176\u5168\u90E8\u5206\u5757\uFF1F",
  uploaded: "\u5DF2\u5BFC\u5165",
  importFailed: "\u5BFC\u5165\u5931\u8D25",
  tooManyFiles: "\u5355\u6B21\u6700\u591A\u9009\u62E9 {count} \u4E2A\u6587\u4EF6\uFF0C\u8BF7\u5206\u6279\u5BFC\u5165",
  listEndReached: "\u5DF2\u5230\u5E95",
  unsupportedFilesSkipped: "\u5DF2\u8DF3\u8FC7 {count} \u4E2A\u4E0D\u652F\u6301\u7684\u6587\u4EF6",
  resolvingConflict: "\u5904\u7406\u4E2D\u2026",
  fileTooLarge: "\u300C{name}\u300D\u8D85\u8FC7 22MB\uFF0C\u65E0\u6CD5\u4E0A\u4F20\uFF08\u4E0A\u4F20\u63A5\u53E3\u4E0A\u9650\u7EA6 24MB\uFF09\uFF0C\u5DF2\u8DF3\u8FC7",
  noSupportedFiles: "\u6240\u9009\u5185\u5BB9\u4E2D\u6CA1\u6709\u652F\u6301\u7684\u6587\u4EF6\uFF08\u9690\u85CF\u6587\u4EF6\u4E0E\u4E0D\u652F\u6301\u7684\u683C\u5F0F\u5DF2\u8DF3\u8FC7\uFF09",
  skippedFiles: "\u5DF2\u8DF3\u8FC7 {count} \u4E2A\u4E0D\u652F\u6301\u7684\u6587\u4EF6",
  bulkReindexSkipped: "\u8DF3\u8FC7\u5904\u7406\u4E2D {count}",
  bulkReindexNone: "\u6240\u9009\u6587\u6863\u90FD\u8FD8\u5728\u5904\u7406\u4E2D\uFF0C\u7A0D\u540E\u518D\u8BD5",
  dragToUpload: "\u677E\u5F00\u4E0A\u4F20\u6587\u4EF6",
  pdfTooLarge: "\u6587\u4EF6\u8D85\u8FC7 100MB\uFF0C\u65E0\u6CD5\u5185\u5D4C\u9884\u89C8\uFF0C\u8BF7\u53F3\u952E\u4E0B\u8F7D\u67E5\u770B",
  pdfPreviewFailed: "PDF \u9884\u89C8\u52A0\u8F7D\u5931\u8D25",
  processorBuiltinDesc: "\u5185\u7F6E\u5904\u7406\u5668\uFF1A\u672C\u5730\u89E3\u6790\u5168\u90E8\u652F\u6301\u683C\u5F0F\uFF1B\u626B\u63CF\u4EF6 PDF \u5728\u4E0B\u8F7D OCR \u6A21\u578B\u540E\u81EA\u52A8\u8BC6\u522B\uFF08\u8BBE\u7F6E \u2192 \u672C\u5730\u6A21\u578B\uFF09",
  processorMineruDesc: "PDF \u4F1A\u4E0A\u4F20\u5230\u914D\u7F6E\u7684 MinerU \u4E91\u670D\u52A1\uFF0C\u5931\u8D25\u53EF\u56DE\u9000\u672C\u5730\u89E3\u6790\u5E76\u8BB0\u5F55\u8B66\u544A\u3002\u5728 mineru.net \u83B7\u53D6 API Key\u3002",
  perBaseHint: "\u7559\u7A7A\u5219\u4F7F\u7528\u5168\u5C40\u8BBE\u7F6E",
  uploadFile: "\u4E0A\u4F20\u6587\u4EF6",
  uploadButton: "\u70B9\u51FB\u9009\u62E9\u6587\u4EF6\u6216\u62D6\u62FD\u5230\u6B64\u5904",
  dragHint: "\u652F\u6301 PDF, DOCX, MD, XLSX, TXT, CSV",
  importUrl: "\u5BFC\u5165\u5355\u4E2A\u7F51\u9875",
  urlPlaceholder: "https://example.com",
  urlDesc: "\u8F93\u5165\u7F51\u9875\u94FE\u63A5\uFF1A",
  urlHelp: "\u5C06\u81EA\u52A8\u6293\u53D6\u9875\u9762\u6587\u672C\u5E76\u5206\u5757\u7D22\u5F15",
  importUrlButton: "\u5BFC\u5165",
  reindex: "\u91CD\u5EFA\u7D22\u5F15",
  reindexButton: "\u91CD\u65B0\u7D22\u5F15",
  reindexDone: "\u5DF2\u91CD\u5EFA",
  refreshUrl: "\u5237\u65B0\u5FEB\u7167",
  urlRefreshed: "\u5DF2\u5237\u65B0",
  urlUnchanged: "\u9875\u9762\u65E0\u53D8\u5316",
  chunks: "\u5206\u5757",
  preview: "\u9884\u89C8",
  rawText: "\u539F\u6587",
  close: "\u5173\u95ED",
  search: "\u68C0\u7D22\u6D4B\u8BD5",
  searchPlaceholder: "\u8F93\u5165\u6D4B\u8BD5 Query...",
  searchButton: "\u68C0\u7D22",
  searchMode: "\u68C0\u7D22\u65B9\u5F0F",
  modeAuto: "\u81EA\u52A8",
  modeHybrid: "\u6DF7\u5408\uFF08BM25 + \u5411\u91CF\uFF09",
  modeVector: "\u5411\u91CF",
  modeLexical: "\u5173\u952E\u8BCD",
  threshold: "\u76F8\u4F3C\u5EA6\u9608\u503C",
  settings: "\u8BBE\u7F6E",
  advancedSettings: "\u9AD8\u7EA7\u8BBE\u7F6E",
  belongsToProject: "\u5F52\u5C5E\uFF1A",
  knowledgeSettings: "\u77E5\u8BC6\u5E93\u8BBE\u7F6E",
  ollamaTitle: "Ollama \u6A21\u578B",
  ollamaHint: "\u672C\u5730\u5D4C\u5165\u6A21\u578B\u7531 Ollama \u63D0\u4F9B\u3002\u9700\u5148\u5B89\u88C5\u5E76\u542F\u52A8 Ollama\uFF0C\u9ED8\u8BA4\u5730\u5740 http://127.0.0.1:11434\u3002",
  ollamaRefresh: "\u5237\u65B0\u5DF2\u88C5\u6A21\u578B",
  ollamaRefreshing: "\u5237\u65B0\u4E2D\u2026",
  ollamaNoneInstalled: "\u672A\u68C0\u6D4B\u5230\u5DF2\u5B89\u88C5\u6A21\u578B",
  ollamaSuggested: "\u63A8\u8350\u6A21\u578B\uFF08\u70B9\u51FB\u586B\u5165\uFF09",
  ollamaPullFailed: "\u62C9\u53D6\u5931\u8D25",
  ollamaPull: "\u4E0B\u8F7D\u6A21\u578B",
  ollamaPullPlaceholder: "\u4F8B\u5982 llama3 / qwen2.5vl / nomic-embed-text",
  globalConfigHint: "\u8FD9\u53F0\u673A\u5668\u5982\u4F55\u5904\u7406\u4E0E\u68C0\u7D22\u6587\u6863\u3002\u6240\u6709\u77E5\u8BC6\u5E93\u5171\u7528\u8FD9\u4E00\u5957\u914D\u7F6E\uFF1B\u5355\u4E2A\u77E5\u8BC6\u5E93\u53EA\u5728\u81EA\u5DF1\u7684\u8BBE\u7F6E\u91CC\u5FAE\u8C03\u68C0\u7D22\u6761\u6570\u3002",
  globalEmbeddingHint: "\u6574\u4E2A\u77E5\u8BC6\u5E93\u5171\u7528\u4E00\u4E2A\u5D4C\u5165\u6A21\u578B\uFF1A\u5411\u91CF\u7EF4\u5EA6\u5FC5\u987B\u4E00\u81F4\uFF0C\u5426\u5219\u8DE8\u5E93\u68C0\u7D22\u65E0\u6CD5\u6BD4\u8F83\u3002",
  perBaseRetrievalHint: "\u53EA\u5F71\u54CD\u8FD9\u4E2A\u77E5\u8BC6\u5E93\u7684\u68C0\u7D22\u884C\u4E3A\u3002\u6587\u6863\u89E3\u6790\u3001\u5D4C\u5165\u6A21\u578B\u7B49\u673A\u5668\u7EA7\u914D\u7F6E\u5728\u300C\u63D2\u4EF6 \u2192 \u8BBE\u7F6E\u300D\u91CC\u3002",
  saving: "\u4FDD\u5B58\u4E2D\u2026",
  saved: "\u5DF2\u4FDD\u5B58",
  embeddingProvider: "\u5D4C\u5165\u6A21\u578B",
  providerOpenAI: "OpenAI \u517C\u5BB9\u63A5\u53E3",
  providerOllama: "Ollama\uFF08\u672C\u5730\uFF09",
  providerNone: "\u4E0D\u4F7F\u7528",
  embeddingBaseUrl: "\u63A5\u53E3\u5730\u5740",
  embeddingModel: "\u6A21\u578B",
  embeddingApiKey: "API Key\uFF08\u53EF\u9009\uFF09",
  chunkSize: "\u5206\u6BB5\u5927\u5C0F",
  chunkOverlap: "\u91CD\u53E0\u5927\u5C0F",
  topK: "Top K",
  retrievalTuning: "\u53EC\u56DE\u4E0E\u4E0A\u4E0B\u6587",
  mmrDiversity: "\u7ED3\u679C\u591A\u6837\u6027\uFF08MMR\uFF0C0=\u5173\uFF09",
  rrfVectorWeight: "\u5411\u91CF\u878D\u5408\u6743\u91CD",
  rrfVectorWeightHint: "\u6DF7\u5408\u68C0\u7D22\u4E2D\u5411\u91CF lane \u7684\u76F8\u5BF9\u6743\u91CD\uFF080.1\u20135\uFF0C1=\u5747\u8861\uFF1B\u8BED\u4E49\u95EE\u9898\u53EF\u8C03\u5927\uFF09",
  siblingChunks: "\u4E0A\u4E0B\u6587\u62FC\u63A5",
  siblingChunksHint: "\u6BCF\u4E2A\u547D\u4E2D\u7ED3\u679C\u9644\u5E26\u76F8\u90BB\u5206\u5757\u7684\u6570\u91CF\uFF080\u20133\uFF0C0=\u5173\uFF1B\u8BA9\u56DE\u7B54\u83B7\u5F97\u5B8C\u6574\u6BB5\u843D\u4E0A\u4E0B\u6587\uFF09",
  documentTools: "\u9AD8\u7EA7 \xB7 \u6587\u6863\u5904\u7406",
  stats: "\u7EDF\u8BA1",
  statsDocs: "\u6587\u6863",
  statsSourceDocs: "\u6765\u6E90\u9879",
  statsStoredDocs: "\u5DF2\u89E3\u6790\u6587\u6863",
  statsSourceDocsTitle: "\u6765\u6E90\u4E2D\u8DDF\u8E2A\u7684\u9879\u76EE\uFF08\u6587\u4EF6\u5939 + \u6587\u4EF6\uFF09",
  statsStoredDocsTitle: "\u5B9E\u9645\u89E3\u6790\u5E76\u4F5C\u4E3A\u539F\u59CB\u526F\u672C\u5B58\u50A8\u5728\u7F13\u5B58\u4E2D\u7684\u6587\u6863",
  statsChunks: "\u5206\u5757",
  statsChars: "\u5B57\u7B26",
  statsTokens: "\u2248 Token",
  statsDims: "\u5411\u91CF\u7EF4\u5EA6",
  dimensionProbeFailed: "\u5D4C\u5165\u6A21\u578B\u63A2\u6D4B\u5931\u8D25",
  dimensionProbing: "\u63A2\u6D4B\u4E2D\u2026",
  embedded: "\u5DF2\u5411\u91CF\u5316",
  notEmbedded: "\u672A\u5411\u91CF\u5316",
  noBases: "\u6682\u65E0\u77E5\u8BC6\u5E93",
  selectBase: "\u9009\u62E9\u4E00\u4E2A\u77E5\u8BC6\u5E93",
  noDocuments: "\u6682\u65E0\u6570\u636E\u6E90",
  docCount: "\u4E2A\u6587\u6863",
  chunkCount: "\u4E2A\u5206\u5757",
  tabDir: "\u76EE\u5F55",
  tabPath: "\u8DEF\u5F84",
  pathDesc: "\u8F93\u5165\u76EE\u5F55\u6216\u6587\u4EF6\u7684\u7EDD\u5BF9\u8DEF\u5F84",
  sourcePathEdit: "\u4FEE\u6539\u6765\u6E90\u8DEF\u5F84",
  sourcePathPrompt: "\u6765\u6E90\u8DEF\u5F84",
  pathImportPartial: "\u5BFC\u5165\u5B8C\u6210\uFF1A\u6210\u529F {count}\uFF0C\u5931\u8D25 {errors}",
  dirPlaceholder: "\u8F93\u5165\u672C\u673A\u76EE\u5F55\u8DEF\u5F84\uFF0C\u5982 D:\\docs\\policy",
  importDirButton: "\u5BFC\u5165",
  conflictTitle: "\u5B58\u5728\u540C\u540D\u6570\u636E\u6E90",
  conflictMessage: "\u6709\u540C\u540D\u6570\u636E\u6E90\u4E0E\u77E5\u8BC6\u5E93\u4E2D\u5DF2\u5B58\u5728\u7684\u9879\u76EE\u540C\u540D\uFF0C\u8BF7\u9009\u62E9\u5904\u7406\u65B9\u5F0F\u3002",
  keepAll: "\u5168\u90E8\u4FDD\u7559",
  replace: "\u66FF\u6362",
  rerankModel: "\u91CD\u6392\u6A21\u578B",
  rerankBaseUrl: "\u91CD\u6392\u63A5\u53E3\u5730\u5740",
  rerankApiKey: "\u91CD\u6392 API Key\uFF08\u53EF\u9009\uFF09",
  rerankHint: "\u5BF9\u521D\u6B65\u53EC\u56DE\u7ED3\u679C\u91CD\u65B0\u6392\u5E8F\u7684\u6A21\u578B\uFF0C\u53EF\u63D0\u5347\u6700\u7EC8\u7247\u6BB5\u76F8\u5173\u6027\u3002",
  modelLabel: "\u6A21\u578B",
  elapsed: "\u8017\u65F6",
  reranked: "\u5DF2\u91CD\u6392",
  recallTest: "\u53EC\u56DE\u6D4B\u8BD5",
  addSource: "\u6DFB\u52A0\u6570\u636E\u6E90",
  docProcessing: "\u6587\u6863\u5904\u7406",
  docProcessingHint: "\u6587\u6863\u9884\u5904\u7406\u5C06\u5728\u6587\u6863\u5BFC\u5165\u65F6\u81EA\u52A8\u6267\u884C\uFF0C\u9009\u62E9\u5408\u9002\u7684\u5904\u7406\u670D\u52A1\u5546\u53EF\u63D0\u5347\u6587\u6863\u89E3\u6790\u8D28\u91CF",
  processorBuiltin: "\u5185\u7F6E\u89E3\u6790\u5668\uFF08PDF / DOCX / PPTX / XLSX / EPUB / HTML / \u6587\u672C\uFF09",
  smartChunk: "\u667A\u80FD\u5206\u6BB5",
  smartChunkHint: "\u81EA\u52A8\u6CBF Markdown \u7ED3\u6784\uFF08\u6807\u9898\u3001\u4EE3\u7801\u5757\u3001\u6BB5\u843D\uFF09\u5206\u6BB5\uFF0C\u4E14\u4E0D\u4ECE\u4EE3\u7801\u5757\u5185\u90E8\u5207\u5F00\u3002\u5173\u95ED\u540E\u4EC5\u6309\u5206\u9694\u7B26\u5207\u5206\u3002",
  semanticChunk: "\u8BED\u4E49\u5206\u5757",
  semanticChunkHint: "\u5BF9\u6BB5\u843D\u505A\u5D4C\u5165\u5E76\u5408\u5E76\u8BED\u4E49\u76F8\u8FD1\u7684\u76F8\u90BB\u6BB5\uFF08\u9700\u8981\u5DF2\u914D\u7F6E\u5D4C\u5165\u6A21\u578B\uFF1B\u5173\u95ED\u5219\u6309\u6807\u9898/\u6BB5\u843D\u5206\u5757\uFF09",
  semanticChunkThreshold: "\u5408\u5E76\u9608\u503C",
  semanticChunkThresholdHint: "\u76F8\u90BB\u6BB5\u843D\u4F59\u5F26\u76F8\u4F3C\u5EA6\u4F4E\u4E8E\u8BE5\u503C\uFF08\u9ED8\u8BA4 0.75\uFF09\u65F6\u53E6\u8D77\u4E00\u5757\uFF1B\u8C03\u9AD8 \u2192 \u5757\u66F4\u788E\u3001\u66F4\u805A\u7126",
  chunkTokenLimit: "\u5206\u5757 Token \u4E0A\u9650",
  chunkTokenLimitHint: "\u8D85\u8FC7\u8BE5 token \u6570\u7684\u5757\u4F1A\u5728\u53E5\u53F7/\u9017\u53F7/\u7A7A\u683C\u7B49\u8FB9\u754C\u5904\u7EE7\u7EED\u5207\u5206\uFF080 = \u4E0D\u9650\u5236\uFF09\uFF1B\u672C\u5730\u6A21\u578B\u5EFA\u8BAE\u8BBE\u4E3A\u6A21\u578B\u4E0A\u4E0B\u6587\u7A97\u53E3\u4EE5\u5185",
  conflictStrategy: "\u540C\u540D\u6587\u4EF6\u7B56\u7565",
  conflictStrategyHint: "\u5BFC\u5165\u6587\u4EF6\u4E0E\u5E93\u5185\u540C\u540D\u65F6\uFF1A\u91CD\u547D\u540D\uFF08\u81EA\u52A8\u52A0 _1 \u540E\u7F00\uFF09/ \u66FF\u6362 / \u4FDD\u7559\u5DF2\u6709\u6587\u4EF6",
  conflictRename: "\u91CD\u547D\u540D\uFF08\u81EA\u52A8 _1 \u540E\u7F00\uFF09",
  conflictReplace: "\u66FF\u6362\u65E7\u6587\u4EF6",
  conflictKeep: "\u4FDD\u7559\u5DF2\u6709\u6587\u4EF6",
  urlRefreshHours: "URL \u81EA\u52A8\u5237\u65B0\uFF08\u5C0F\u65F6\uFF09",
  urlRefreshHoursHint: "\u8D85\u8FC7\u8BE5\u65F6\u957F\u7684 URL \u6587\u6863\u6BCF\u5C0F\u65F6\u81EA\u52A8\u91CD\u65B0\u6293\u53D6\u5E76\u66F4\u65B0\u7D22\u5F15\uFF080 = \u5173\u95ED\uFF09",
  resumeInterrupted: "\u91CD\u542F\u540E\u81EA\u52A8\u6062\u590D\u4E2D\u65AD\u7684\u5BFC\u5165",
  resumeInterruptedHint: "\u5173\u95ED\u540E\uFF0C\u91CD\u542F\u65F6\u4E2D\u65AD\u7684\u5BFC\u5165\u6807\u8BB0\u4E3A\u5931\u8D25\uFF08\u9700\u624B\u52A8\u91CD\u5EFA\uFF09\uFF0C\u4E0D\u518D\u81EA\u52A8\u91CD\u8DD1\u5D4C\u5165\uFF08Cherry Studio \u884C\u4E3A\uFF09",
  autoRetrieve: "\u81EA\u52A8\u68C0\u7D22\uFF08\u7528\u6237\u6D88\u606F\u8FDB\u6765\u65F6\u9884\u68C0\u7D22\u5E76\u6CE8\u5165\u76F8\u5173\u80CC\u666F\uFF09",
  autoRetrieveHint: "\u5F00\u542F\u540E\uFF0C\u6A21\u578B\u56DE\u7B54\u4E8B\u5B9E\u6027\u95EE\u9898\u65F6\u81EA\u52A8\u4F7F\u7528\u77E5\u8BC6\u5E93\u5185\u5BB9\uFF0C\u65E0\u9700\u663E\u5F0F\u63D0\u5230\u201C\u77E5\u8BC6\u5E93\u201D\uFF1B\u5173\u95ED\u540E\u4EC5\u6309\u9700\u8C03\u7528\uFF08projectKnowledge_search \u5DE5\u5177 + \u663E\u5F0F\u8BF7\u6C42\uFF09",
  autoRetrieveWeight: "\u81EA\u52A8\u68C0\u7D22\u6743\u91CD\uFF08\u6BCF\u5E93\u53EF\u6CE8\u5165\u7684\u5206\u5757\u6570\uFF0C0 = \u4E0D\u53C2\u4E0E\uFF09",
  autoRetrieveWeightHint: "\u6BCF\u4E2A\u5E93\u5728\u4E00\u6B21\u81EA\u52A8\u68C0\u7D22\u6CE8\u5165\u4E2D\u6700\u591A\u8D21\u732E\u8BE5\u6570\u91CF\u7684\u5206\u5757\uFF080\u20135\uFF0C\u9ED8\u8BA4 3\uFF09\uFF1B\u6743\u91CD\u9AD8\u53EF\u8BA9\u8BE5\u5E93\u5185\u5BB9\u5360\u66F4\u591A\u4E0A\u4E0B\u6587\uFF0C0 \u5219\u5B8C\u5168\u6392\u9664\u8BE5\u5E93",
  imageCaptionHint: "\u56FE\u8868\u63CF\u8FF0\uFF08\u53EF\u9009\uFF09\uFF1A\u7528\u89C6\u89C9\u6A21\u578B\u63CF\u8FF0 PDF \u4E2D\u7684\u56FE\u7247/\u56FE\u8868\uFF0C\u63CF\u8FF0\u6587\u672C\u53EF\u88AB\u68C0\u7D22",
  imageCaptionOff: "\u5173\u95ED",
  imageCaptionOpenAI: "OpenAI \u517C\u5BB9\u89C6\u89C9\u6A21\u578B",
  imageCaptionOllama: "Ollama \u672C\u5730\u89C6\u89C9\u6A21\u578B",
  ollamaDesc: "\u901A\u8FC7 Ollama API \u4E0B\u8F7D\u6A21\u578B\uFF08\u5D4C\u5165\u3001\u89C6\u89C9\u7B49\uFF09\uFF0C\u4E0B\u8F7D\u540E\u53EF\u5728\u77E5\u8BC6\u5E93\u8BBE\u7F6E\u4E2D\u9009\u7528\uFF08\u5D4C\u5165\u63D0\u4F9B\u65B9\u9009 Ollama\uFF09\u3002\u9700\u5148\u5B89\u88C5\u5E76\u542F\u52A8 Ollama\uFF1Ahttps://ollama.com/download",
  ollamaInstalledTitle: "\u5DF2\u5B89\u88C5\u6A21\u578B\uFF08\u70B9\u51FB\u540D\u79F0\u586B\u5165\u8F93\u5165\u6846\uFF09",
  ollamaNeedInstall: "\uFF08\u63D0\u793A\uFF1A\u82E5\u6301\u7EED\u8FDE\u63A5\u5931\u8D25\uFF0C\u8BF7\u786E\u8BA4\u5DF2\u5B89\u88C5\u5E76\u542F\u52A8 Ollama\uFF0C\u6216\u68C0\u67E5\u4E0A\u65B9\u5730\u5740\uFF09",
  ollamaRecommended: "\u63A8\u8350\u6A21\u578B\uFF08\u70B9\u51FB\u586B\u5165\uFF0C\u518D\u70B9\u4E0B\u8F7D\uFF09",
  ollamaEmbeddingHint: "\u5D4C\u5165\u6A21\u578B \u2014 \u77E5\u8BC6\u5E93\u8BBE\u7F6E\u300C\u5D4C\u5165\u63D0\u4F9B\u65B9\u300D\u9009 Ollama \u540E\u586B\u5165",
  ollamaVisionHint: "\u89C6\u89C9\u6A21\u578B \u2014 \u77E5\u8BC6\u5E93\u8BBE\u7F6E\u300C\u56FE\u8868\u63CF\u8FF0\u300D\u9009 Ollama \u540E\u586B\u5165",
  ollamaDelete: "\u79FB\u9664\u8BE5\u6A21\u578B\uFF08Ollama \u6B63\u5728\u8FD0\u884C\u8BE5\u6A21\u578B\u65F6\u4F1A\u5931\u8D25\uFF09",
  ollamaConfirmDelete: "\u786E\u8BA4\u79FB\u9664\uFF1F",
  chunkSeparator: "\u5206\u9694\u7B26",
  chunkSeparatorHint: "\u5207\u5206\u6587\u672C\u6240\u7528\u7684\u5206\u9694\u7B26\uFF08\u8F6C\u4E49\u5F62\u5F0F\uFF09\u3002\u5F00\u542F\u667A\u80FD\u5206\u6BB5\u65F6\u4F5C\u4E3A\u989D\u5916\u5207\u5206\u70B9\uFF1B\u5173\u95ED\u540E\u4EC5\u6309\u6B64\u5206\u9694\u7B26\u5207\u5206\u3002",
  reset: "\u6062\u590D\u9ED8\u8BA4",
  viewSource: "\u9884\u89C8\u539F\u6587",
  viewChunks: "\u67E5\u770B Chunks",
  more: "\u66F4\u591A",
  chunkChangeWarning: "\u5206\u5757\u8BBE\u7F6E\u7684\u4FEE\u6539\u53EA\u9488\u5BF9\u65B0\u6DFB\u52A0\u7684\u5185\u5BB9\u6709\u6548",
  topKHint: "\u6BCF\u6B21\u53EC\u56DE\u8FD4\u56DE\u7684\u6700\u5927\u6587\u6863\u7247\u6BB5\u6570\uFF0C\u8D8A\u5927\u8986\u76D6\u8D8A\u591A\u4F46\u6D88\u8017\u66F4\u591A\u4E0A\u4E0B\u6587\u3002",
  thresholdHint: "\u7528\u4E8E\u8FC7\u6EE4\u4F4E\u76F8\u5173\u6027\u91CD\u6392\u7247\u6BB5\u7684\u76F8\u4F3C\u5EA6\u9608\u503C\uFF0C\u6570\u503C\u8D8A\u9AD8\u53EC\u56DE\u8D8A\u4E25\u683C\u3002",
  noOllamaModels: "\u6682\u65E0\u5DF2\u5B89\u88C5\u7684 Ollama \u6A21\u578B\uFF0C\u8BF7\u5728\u300C\u8BBE\u7F6E \u2192 Ollama \u6A21\u578B\u300D\u62C9\u53D6",
  selectModelPlaceholder: "\u8BF7\u9009\u62E9\u6A21\u578B",
  ollamaUnreachable: "\u65E0\u6CD5\u8FDE\u63A5 Ollama\uFF08\u68C0\u67E5\u5730\u5740\u6216\u662F\u5426\u5DF2\u542F\u52A8\uFF09",
  embeddingSwitchWarning: "\u26A0 \u5207\u6362\u5D4C\u5165\u6A21\u578B\u4F1A\u4F7F\u672C\u5E93\u5DF2\u6709\u5411\u91CF\u5168\u90E8\u5931\u6548\uFF0C\u4FDD\u5B58\u4F1A\u88AB\u62D2\u7EDD\u2014\u2014\u8BF7\u6539\u7528\u300C\u91CD\u5EFA\u77E5\u8BC6\u5E93\u300D\u4EE5\u65B0\u6A21\u578B\u91CD\u5EFA\uFF08\u6216\u5148\u6E05\u7A7A\u672C\u5E93\u6587\u6863\uFF09",
  staleModelSuffix: "\uFF08\u672A\u5B89\u88C5\uFF09",
  openFolder: "\u6253\u5F00",
  conflictDialogTitle: "\u540C\u540D\u6587\u4EF6",
  conflictDialogMessage: "\u6709 {count} \u4E2A\u6587\u4EF6\u4E0E\u77E5\u8BC6\u5E93\u4E2D\u5DF2\u6709\u6587\u4EF6\u540C\u540D\uFF0C\u5982\u4F55\u5904\u7406\uFF1F",
  conflictKeepAll: "\u5168\u90E8\u91CD\u547D\u540D\uFF08\u4FDD\u7559\u4E24\u8005\uFF09",
  conflictReplaceAll: "\u66FF\u6362\u73B0\u6709",
  conflictSkipped: "\u4E2A\u540C\u540D\u6587\u4EF6\u5DF2\u8DF3\u8FC7\uFF08\u4FDD\u7559\u73B0\u6709\uFF09",
  localModelDownloading: "\u6A21\u578B\u4E0B\u8F7D\u4E2D",
  localModelError: "\u6A21\u578B\u52A0\u8F7D\u5931\u8D25",
  localModelsTitle: "\u672C\u5730\u6A21\u578B\u4E0E\u6587\u6863\u5904\u7406",
  localModelsDesc: "\u7BA1\u7406\u672C\u5730\u6A21\u578B\u7F13\u5B58\uFF0C\u5B89\u88C5 OCR \u6A21\u578B\u6216\u914D\u7F6E MinerU \u6587\u6863\u89E3\u6790\u3002",
  localModelCancel: "\u53D6\u6D88",
  localRerankTimeoutMs: "\u672C\u5730\u91CD\u6392\u8D85\u65F6\uFF08\u6BEB\u79D2\uFF09",
  localRerankTimeoutHint: "\u5305\u542B\u6392\u961F\u7B49\u5F85\uFF1B\u8D85\u65F6\u540E\u4FDD\u7559\u539F\u59CB\u68C0\u7D22\u987A\u5E8F\uFF0C\u5E76\u81EA\u52A8\u9694\u79BB\u5361\u4F4F\u7684\u91CD\u6392\u8FDB\u7A0B\u3002",
  recallHistory: "\u641C\u7D22\u5386\u53F2",
  recallEmptyTitle: "\u8F93\u5165\u67E5\u8BE2\u8BED\u53E5\u5F00\u59CB\u68C0\u7D22\u6D4B\u8BD5",
  recallEmptyDesc: "\u7ED3\u679C\u5C06\u5C55\u793A\u5339\u914D\u7684\u6587\u6863\u7247\u6BB5\u548C\u5206\u6570",
  recallSearching: "\u6B63\u5728\u68C0\u7D22...",
  recallResultsSuffix: "\u4E2A\u7ED3\u679C",
  recallTopScore: "\u6700\u9AD8",
  recallRelevance: "\u76F8\u5173\u5EA6",
  recallCopy: "\u590D\u5236\u5F15\u7528",
  recallExpand: "\u5C55\u5F00\u7247\u6BB5",
  recallCollapse: "\u6536\u8D77\u7247\u6BB5",
  recallHistoryClear: "\u6E05\u7A7A",
  recallHistoryRemove: "\u5220\u9664\u5386\u53F2",
  backToParent: "\u8FD4\u56DE\u4E0A\u7EA7",
  back: "\u8FD4\u56DE",
  ready: "\u5C31\u7EEA",
  updatedAtText: "\u66F4\u65B0\u4E8E",
  updatedAtColumn: "\u66F4\u65B0\u65F6\u95F4",
  selected: "\u5DF2\u9009",
  bulkReindex: "\u91CD\u65B0\u7D22\u5F15",
  bulkDelete: "\u5220\u9664",
  type: "\u7C7B\u578B",
  status: "\u72B6\u6001",
  selectAll: "\u5168\u9009",
  noResults: "\u65E0\u7ED3\u679C",
  embeddingFailed: "\u5D4C\u5165\u5931\u8D25",
  confirmBulkDelete: "\u5220\u9664\u9009\u4E2D\u7684 {count} \u4EFD\u6587\u6863\u53CA\u5176\u5168\u90E8\u5206\u5757\uFF1F\u6B64\u64CD\u4F5C\u4E0D\u53EF\u64A4\u9500\u3002",
  confirmCascadeDeleteTitle: "\u786E\u8BA4\u7EA7\u8054\u5220\u9664",
  confirmCascadeDelete: "\u8BE5\u76EE\u5F55\u5305\u542B\u5B50\u9879\uFF0C\u5220\u9664\u4F1A\u8FDE\u540C\u6574\u68F5\u5B50\u6811\u4E00\u5E76\u79FB\u9664\u3002\u4EE5\u4E0B\u5185\u5BB9\u5C06\u88AB\u6C38\u4E45\u5220\u9664\uFF1A",
  confirmCascadeBulkDeleteTitle: "\u786E\u8BA4\u7EA7\u8054\u5220\u9664",
  confirmCascadeBulkDelete: "\u9009\u4E2D\u9879\u4E2D\u5305\u542B\u975E\u7A7A\u76EE\u5F55\uFF0C\u5220\u9664\u4F1A\u8FDE\u540C\u5B83\u4EEC\u7684\u6574\u68F5\u5B50\u6811\u4E00\u5E76\u79FB\u9664\u3002\u4EE5\u4E0B\u5185\u5BB9\u5C06\u88AB\u6C38\u4E45\u5220\u9664\uFF1A",
  cascadeImpactDirectories: "\u76EE\u5F55",
  cascadeImpactFiles: "\u6587\u4EF6",
  cascadeImpactChunks: "\u5206\u5757",
  cascadeImpactSnapshots: "\u539F\u59CB\u5FEB\u7167",
  cascadeDeleteConfirm: "\u7EA7\u8054\u5220\u9664",
  syncCreated: "\u65B0\u5EFA",
  syncUpdated: "\u66F4\u65B0",
  syncDeleted: "\u5220\u9664",
  syncUnchanged: "\u672A\u53D8\u5316",
  syncFailed: "\u5931\u8D25",
  syncNoChanges: "\u672A\u68C0\u6D4B\u5230\u53D8\u5316",
  lexicalOnly: "\u4EC5\u5173\u952E\u8BCD",
  lexicalOnlyHint: "\u672A\u914D\u7F6E\u5D4C\u5165\u6A21\u578B\uFF0C\u5F53\u524D\u4EC5\u4F7F\u7528\u5173\u952E\u8BCD\u68C0\u7D22\u3002",
  embeddingNotConfigured: "\u672C\u77E5\u8BC6\u5E93\u76EE\u524D\u4F7F\u7528\u5173\u952E\u8BCD\u68C0\u7D22\u3002\u8981\u542F\u7528\u8BED\u4E49\u68C0\u7D22\uFF0C\u8BF7\u5728\u300C\u63D2\u4EF6 \u2192 \u9879\u76EE \u2192 \u77E5\u8BC6\u5E93\u8BBE\u7F6E\u300D\u914D\u7F6E\u5D4C\u5165\u6A21\u578B\uFF0C\u518D\u91CD\u65B0\u7D22\u5F15\u3002",
  rebuildBase: "\u91CD\u5EFA\u77E5\u8BC6\u5E93",
  rebuildHint: "\u5D4C\u5165\u6A21\u578B\u5DF2\u66F4\u6539\uFF0C\u73B0\u6709\u5411\u91CF\u4E0E\u65B0\u6A21\u578B\u4E0D\u5339\u914D\uFF0C\u8BF7\u91CD\u5EFA\u77E5\u8BC6\u5E93\u4EE5\u91CD\u65B0\u751F\u6210\u5411\u91CF\u3002",
  previewTruncated: "\u5185\u5BB9\u8FC7\u5927\uFF0C\u4EC5\u663E\u793A\u524D {count} \u5B57\u7B26\u3002",
  chunksTruncated: "\u4EC5\u52A0\u8F7D\u524D {loaded} \u4E2A\u5206\u5757\uFF08\u5171 {total} \u4E2A\uFF09\u3002",
  chunkExpand: "\u5C55\u5F00\u6B64\u5206\u5757",
  chunkCollapse: "\u6536\u8D77\u6B64\u5206\u5757",
  chunksExpandAll: "\u5168\u90E8\u5C55\u5F00",
  chunksCollapseAll: "\u5168\u90E8\u6536\u8D77",
  firstUploadTitle: "\u4E0A\u4F20\u7B2C\u4E00\u4E2A\u6570\u636E\u6E90",
  emptyFolder: "\u8BE5\u6587\u4EF6\u5939\u4E3A\u7A7A",
  statusProcessing: "\u5D4C\u5165\u4E2D",
  statusParsing: "\u89E3\u6790\u4E2D",
  statusPending: "\u7B49\u5F85\u4E2D",
  errorInterrupted: "\u5BFC\u5165\u56E0\u7A0B\u5E8F\u5173\u95ED\u800C\u4E2D\u65AD\u2014\u2014\u8BF7\u91CD\u5EFA\u4EE5\u7EE7\u7EED",
  errorDimensionMismatch: "\u5D4C\u5165\u5411\u91CF\u7EF4\u5EA6\u4E0D\u5339\u914D\uFF08\u5DF2\u5207\u6362\u6A21\u578B\uFF1F\uFF09\u2014\u2014\u8BF7\u4F7F\u7528\u300C\u91CD\u5EFA\u77E5\u8BC6\u5E93\u300D\u4EE5\u65B0\u6A21\u578B\u91CD\u5EFA",
  errorParseFailed: "\u6587\u6863\u89E3\u6790\u5931\u8D25",
  errorEmbeddingProvider: "\u5D4C\u5165\u670D\u52A1/\u6A21\u578B\u8C03\u7528\u5931\u8D25",
  statusImporting: "\u5BFC\u5165\u4E2D",
  restoreHint: "\u5C06\u4F7F\u7528\u5F53\u524D\u5D4C\u5165\u6A21\u578B\u65B0\u5EFA\u4E00\u4E2A\u77E5\u8BC6\u5E93\uFF0C\u5E76\u91CD\u65B0\u7D22\u5F15\u6240\u6709\u6587\u6863\u3002\u53EF\u9009\u66F4\u6362\u5D4C\u5165\u6A21\u578B\uFF08\u6362\u6A21\u578B\u91CD\u5EFA\uFF09\u3002",
  restoreKeepModel: "\u6CBF\u7528\u539F\u5E93\u914D\u7F6E",
  modelId: "\u6A21\u578B ID",
  baseUrlLabel: "API \u5730\u5740",
  apiKeyLabel: "API Key",
  loadMore: "\u52A0\u8F7D\u66F4\u591A",
  kbInvocation: "\u77E5\u8BC6\u5E93\u8C03\u7528",
  kbOn: "\u5F00",
  kbOff: "\u5173",
  kbAll: "\u5168\u90E8",
  kbScopeHint: "\u7559\u7A7A = \u5168\u90E8\u5E93\u53EF\u7528",
  kbWorkspace: "\u5F00\u653E\u5DE5\u4F5C\u533A",
  kbWorkspaceAll: "\u6240\u6709\u5DE5\u4F5C\u533A",
  kbWorkspaceNone: "\u672A\u5F00\u653E\u4EFB\u4F55\u5DE5\u4F5C\u533A",
  kbWorkspaceHint: "\u53EA\u6709\u5728\u6B64\u5217\u8868\u4E2D\u7684\u5DE5\u4F5C\u533A\u53EF\u4EE5\u8C03\u7528\u77E5\u8BC6\u5E93\uFF1B\u7559\u7A7A = \u5168\u90E8\u5173\u95ED\u3002\u5F53\u524D\u5DE5\u4F5C\u533A\u4E0D\u5728\u5217\u8868\u4E2D\u65F6\u4E0D\u6CE8\u5165\u3001\u4E5F\u4E0D\u5141\u8BB8\u8C03\u7528\u5DE5\u5177\u3002",
  kbWorkspaceCurrent: "\u5F53\u524D\u5DE5\u4F5C\u533A",
  kbWorkspaceOff: "\u672A\u5F00\u653E",
  dragResize: "\u62D6\u52A8\u8C03\u6574\u5BBD\u5EA6",
  loadMoreChunks: "\u52A0\u8F7D\u66F4\u591A\u5206\u5757",
  timeJustNow: "\u521A\u521A",
  timeMinutes: "{n} \u5206\u949F\u524D",
  timeHours: "{n} \u5C0F\u65F6\u524D",
  timeDays: "{n} \u5929\u524D",
  mineruOption: "MinerU\uFF08\u4E91 API\uFF0C\u6587\u4EF6\u5C06\u4E0A\u4F20\uFF09",
  mineruHostPlaceholder: "API Host\uFF08\u9ED8\u8BA4 https://mineru.net\uFF09",
  visionModelPlaceholder: "\u89C6\u89C9\u6A21\u578B\uFF08\u5982 qwen-vl-plus\u3001gpt-4o-mini\uFF09",
  captionBaseUrlOllamaPlaceholder: "Ollama \u5730\u5740\uFF08\u9ED8\u8BA4 http://127.0.0.1:11434\uFF09",
  captionBaseUrlPlaceholder: "API \u5730\u5740\uFF08\u7559\u7A7A\u7528\u5D4C\u5165\u6A21\u578B\u5730\u5740\uFF09",
  citationSource: "\uFF08\u77E5\u8BC6\u5E93 {id}\uFF09",
  error: "\u51FA\u9519\u4E86",
  modelIdleEconomy: "\u8282\u7701\u8D44\u6E90",
  modelIdleWarm: "\u4FDD\u6301\u9884\u70ED",
  modelIdleResident: "\u5E38\u9A7B\u5185\u5B58",
  modelFilesReady: "\u6A21\u578B\u6587\u4EF6\u5DF2\u5C31\u7EEA",
  modelFilesValidating: "\u6B63\u5728\u9A8C\u8BC1\u6A21\u578B\u6587\u4EF6",
  officialSupport: "\u5B98\u65B9\u652F\u6301",
  experimentalSupport: "\u5B9E\u9A8C\u652F\u6301",
  rerankValidating: "\u6B63\u5728\u9A8C\u8BC1\u91CD\u6392\u6A21\u578B",
  mineruPhaseAbsent: "\u5C1A\u672A\u90E8\u7F72",
  mineruPhaseEnvironment: "\u6B63\u5728\u51C6\u5907\u8FD0\u884C\u73AF\u5883",
  mineruPhaseProbe: "\u6B63\u5728\u63A2\u6D4B\u90E8\u7F72",
  mineruPhaseReady: "\u90E8\u7F72\u5C31\u7EEA",
  mineruPhaseInterrupted: "\u90E8\u7F72\u5DF2\u4E2D\u65AD",
  pythonReasonProbe: "\u65E0\u6CD5\u63A2\u6D4B\u89E3\u91CA\u5668",
  pythonReasonVersion: "\u4E0D\u652F\u6301\u8BE5 Python \u7248\u672C",
  pythonReasonImplementation: "\u4E0D\u652F\u6301\u8BE5 Python \u5B9E\u73B0",
  pythonReasonArchitecture: "\u4E0D\u652F\u6301\u8BE5 CPU \u67B6\u6784",
  pythonReasonPrerelease: "\u4E0D\u652F\u6301\u9884\u53D1\u884C\u7248\u672C",
  pythonReasonThreaded: "\u4E0D\u652F\u6301\u81EA\u7531\u7EBF\u7A0B\u6784\u5EFA",
  pythonReasonVenv: "\u7F3A\u5C11 venv \u6A21\u5757",
  pythonReasonPip: "\u7F3A\u5C11 ensurepip \u6A21\u5757",
  pythonStepInterpreter: "\u68C0\u67E5\u89E3\u91CA\u5668",
  pythonStepEnvironment: "\u51C6\u5907\u8FD0\u884C\u73AF\u5883",
  pythonStepDependencies: "\u5B89\u88C5\u4F9D\u8D56",
  pythonStepInference: "\u9A8C\u8BC1\u63A8\u7406",
  mineruServiceRunning: "\u670D\u52A1\u8FD0\u884C\u4E2D",
  mineruServiceStarting: "\u6B63\u5728\u542F\u52A8\u670D\u52A1",
  mineruServiceStopping: "\u6B63\u5728\u505C\u6B62\u670D\u52A1",
  mineruServiceError: "\u670D\u52A1\u51FA\u9519",
  mineruServiceStopped: "\u670D\u52A1\u5DF2\u505C\u6B62",
  mineruDeployTotal: "\u603B\u5927\u5C0F",
  mineruDeployReuse: "\u53EF\u590D\u7528",
  mineruDeployRemaining: "\u5269\u4F59\u4E0B\u8F7D",
  recallRetrievalFailed: "\u68C0\u7D22\u5931\u8D25",
  recallRetrievalPartial: "\u90E8\u5206\u68C0\u7D22\u4E0D\u53EF\u7528",
  recallLexical: "\u8BCD\u6C47\u68C0\u7D22",
  recallVector: "\u5411\u91CF\u68C0\u7D22",
  modelRuntimeUnloaded: "\u672A\u52A0\u8F7D",
  modelRuntimeLoading: "\u6B63\u5728\u52A0\u8F7D",
  modelRuntimeLoaded: "\u5DF2\u52A0\u8F7D",
  modelRuntimeError: "\u6A21\u578B\u8FD0\u884C\u51FA\u9519"
};
var en = {
  mineruLocalOption: "MinerU (local / self-hosted V1)",
  mineruLocalDesc: "Files are sent only to this self-hosted address. Install the service separately; this plugin does not download models or switch to cloud automatically. Parsing powered by MinerU.",
  mineruLocalUrl: "Service URL",
  mineruLocalKey: "Service key (optional)",
  mineruTier: "Parsing tier",
  mineruFlash: "Flash \xB7 native documents / preview",
  mineruBasic: "Basic \xB7 CPU OCR, tables and formulas",
  mineruStandard: "Standard \xB7 small models + VLM",
  mineruAdvanced: "Advanced \xB7 more inference compute",
  processingTimeout: "Document processing timeout (ms)",
  structuredChunking: "Structure-aware chunking",
  structuredChunkingHint: "Preserve tables, formulas and captions in structured documents; ordinary text keeps its existing chunking behavior.",
  processingInfo: "Parsing provenance",
  processingComplete: "Complete",
  processingPartial: "Partially parsed",
  processingUnknown: "Completeness unknown",
  processorCheck: "Test saved settings",
  processorChecking: "Connecting\u2026",
  processorCheckSuccess: "Connected",
  processorCheckSaved: "Save the processor settings first, then test the connection. The test only checks service capability; it uploads no file.",
  loading: "Loading\u2026",
  cacheDirBrowse: "Pick folder",
  cacheDirHint: 'Embedding / rerank / OCR model files download here (supports ~ and DSH_HOME). Note: Save only repoints the setting, it moves no file; to move existing models use "Migrate models here".',
  cacheDirMigrate: "Migrate models here",
  cacheDirMigrated: "Model cache migrated to {to} ({count} entries moved)",
  cacheDirMigrateNone: "Nothing to migrate (source equals target, or the target already has the same entries)",
  cacheDirOpen: "Open folder",
  cacheDirOpenUnavailable: "Opening folders is unavailable in this environment; copy the path into your file manager",
  cacheDirPickUnavailable: "Folder picking is unavailable (this environment has no directory picker)",
  cacheDirSaved: 'Cache directory saved (setting only; no file was moved \u2014 use "Migrate models here" to move existing models)',
  cacheDirTitle: "Local model cache directory",
  customRerankAccept: "I understand custom models are experimental and agree to run a local compatibility check after download",
  customRerankAdd: "Add and validate",
  customRerankHint: "Experimental: only Hugging Face ONNX sequence-classification models that need no remote custom code and return one logit are supported.",
  customRerankTitle: "Advanced: add a custom local reranker",
  hfMirror: "Hugging Face mirror",
  hfMirrorHint: "When huggingface.co is unreachable, set a mirror (e.g. https://hf-mirror.com); takes effect immediately. Empty = official hub or the HF_ENDPOINT env var.",
  hfMirrorSave: "Save",
  localModelRetry: "Retry",
  localWorkerIdleTimeoutMs: "Local-model worker idle timeout (ms, 0 = keep models hot)",
  localWorkerIdleTimeoutMsHint: "The local embedding model is unloaded after this much idle time to free memory (~600 MB), but the worker process stays \u2014 the onnxruntime binding loads once per process, avoiding the Linux reload failure (Module did not self-register). The next request reloads the model from disk (~1 s). 0 = keep the model resident (fastest, holds memory).",
  mineruApplied: "Global default updated. Existing per-base overrides still take precedence.",
  mineruCancelTask: "Cancel task",
  mineruConfirm: "Confirm installation and download",
  mineruConfirmPreparation: "Creates an isolated Python environment in the chosen directory, installs MinerU 4.0.6 and dependencies from PyPI, downloads pinned models from Hugging Face, and parses a public test PDF. Total runtime size is unknown; allow additional disk space. Confirm acceptance of upstream software and model licenses. Existing parser settings will not switch automatically.",
  mineruCurrentInstall: "Currently verified installation",
  mineruDeployBrowse: "Choose directory",
  mineruDeployCheck: "Check paths and capacity",
  mineruDeployChecking: "Verifying files\u2026",
  mineruDeployDescription: "Optional isolated deployment. Embedding and reranking models are separate, and existing cloud API settings stay unchanged. Basic uses ONNX parsing models.",
  mineruDeployExisting: "Existing MinerU model directory (optional, read-only verification)",
  mineruDeployIncomplete: "Existing model files are missing or do not match their fingerprints. This directory will not be modified; choose a complete model directory or clear this option.",
  mineruDeployRoot: "Dedicated installation directory",
  mineruDeploySpace: "Insufficient space for model downloads and staging.",
  mineruDeployTitle: "MinerU local parsing \xB7 Deployment preflight",
  mineruDeployUnknownRuntime: "Model files only. Python, runtime and dependency sizes are not yet known and are not included above.",
  mineruDownloadSource: "Model download source",
  mineruExternalCopy: "External models are copied into managed storage; the source stays read-only. Reusing downloads still requires disk space for the copy.",
  mineruManagedPreview: "Experimental managed deployment: Basic / ONNX only. Creates an isolated environment from the selected Python without modifying existing environments. Real-model and cross-platform acceptance are pending. Use an external service for Standard/Advanced.",
  mineruNotNow: "Not now",
  mineruPrepare: "Prepare local MinerU",
  mineruPythonSource: "Python package index",
  mineruPythonSourceHint: "Used only by the isolated MinerU environment. Defaults to official PyPI. Save and rerun preflight after changing it.",
  mineruSaveSource: "Save package source",
  mineruStart: "Start service",
  mineruStop: "Stop service",
  mineruUse: "Use as global default parser",
  localModelDownload: "Download",
  localModelRemove: "Remove",
  rerankLastValidated: "Last validated: ",
  rerankRevalidate: "Revalidate",
  noLocalModels: "No local models yet",
  ocrDesc: "Download the PaddleOCR models (~25MB, full Chinese recognition); scanned PDFs (no text layer) are then OCRed automatically and indexed",
  ocrDownload: "Download OCR models",
  ocrRemove: "Remove OCR models",
  ocrTitle: "Local OCR (scanned documents)",
  pythonArchitecture: "Architecture",
  pythonChoose: "Choose a detected interpreter",
  pythonDetect: "Rescan environments",
  pythonDetectedDetails: "Detected Python details",
  pythonEligible: "Eligible to attempt setup",
  pythonLimited: "Discovery reached its limit. Specify other environments manually.",
  pythonManualHint: "For example: C:\\Python313\\python.exe or /usr/bin/python3.",
  pythonMissing: "No eligible environment found. Enter a Python executable path and verify it.",
  pythonOtherDetected: "Other detected environments",
  pythonPath: "Python executable path",
  pythonRefreshHint: "Restored from browser settings. Rescan before deployment to confirm the interpreter is still available.",
  pythonRemembered: "Remembered path",
  pythonSource: "Source",
  pythonVerify: "Verify and remember",
  pythonVersion: "Version",
  statusPollFailed: "Status refresh failed",
  processingReused: "Existing evidence reused",
  reparseDocument: "Reparse source",
  rechunkDocument: "Rechunk saved parsing result",
  evidence: "Structured evidence",
  evidenceEmpty: "No structured evidence is available for this document.",
  evidenceNext: "Continue reading",
  evidenceBack: "Previous excerpt",
  evidenceRetry: "Reload",
  sourcePage: "Source page {page}",
  sourceBlock: "Block",
  sourceRegion: "Block region (normalized coordinates)",
  sourceAsset: "View asset",
  sourceUnavailable: "Source location unknown",
  stageQueued: "Queued",
  stageChecking: "Checking service",
  stageUploading: "Uploading to configured service",
  stageParsing: "Parsing",
  stageDownloading: "Downloading results",
  stageNormalizing: "Normalizing evidence",
  stageIndexing: "Indexing",
  stageCompleted: "Completed",
  stageFailed: "Failed",
  stageCanceled: "Canceled",
  nav: "Knowledge",
  newBase: "New base",
  baseName: "Name",
  baseDescription: "Description",
  create: "Create",
  cancel: "Cancel",
  save: "Save",
  delete: "Delete",
  rename: "Rename",
  confirmDeleteBase: "After deletion the knowledge base cannot be restored.",
  documents: "Documents",
  addText: "Add text",
  textTitlePlaceholder: "Name this note",
  textContentPlaceholder: "Type note content...",
  textContentLabel: "Content",
  addTextButton: "Add",
  addDocument: "Add Data Source",
  tabText: "Note",
  tabFile: "Files",
  tabUrl: "Link",
  uploadAll: "Upload all",
  queuedFiles: "files queued",
  processing: "Processing\u2026",
  searchBases: "Search bases\u2026",
  noDocsHint: "Paste text, upload files, or import a URL to get started",
  baseSettings: "Base settings",
  editBase: "Edit base",
  confirmDeleteDoc: "Delete this document and all its chunks?",
  uploaded: "imported",
  importFailed: "import failed",
  tooManyFiles: "At most {count} files per selection; split the import",
  listEndReached: "End of list",
  unsupportedFilesSkipped: "{count} unsupported file(s) skipped",
  resolvingConflict: "Resolving\u2026",
  fileTooLarge: '"{name}" exceeds 22MB \u2014 cannot upload (the upload API caps at ~24MB); skipped',
  noSupportedFiles: "No supported files in the selection (hidden files and unsupported formats are skipped)",
  skippedFiles: "Skipped {count} unsupported files",
  bulkReindexSkipped: "skipped {count} in progress",
  bulkReindexNone: "All selected documents are still processing \u2014 try again later",
  dragToUpload: "Drop to upload",
  pdfTooLarge: "File exceeds 100MB \u2014 cannot preview inline; download it to view",
  pdfPreviewFailed: "Failed to load PDF preview",
  processorBuiltinDesc: "Built-in processor: parses every supported format locally; scanned PDFs are OCRed automatically once the OCR models are downloaded (Settings \u2192 Local Models)",
  processorMineruDesc: "PDFs are uploaded to the configured MinerU cloud service. Failures may fall back to local parsing with a recorded warning. Get an API key at mineru.net.",
  perBaseHint: "Leave empty to use global settings",
  uploadFile: "Upload file",
  uploadButton: "Click to select files or drag them here",
  dragHint: "Supports PDF, DOCX, MD, XLSX, TXT, CSV",
  importUrl: "Import a single webpage",
  urlPlaceholder: "https://example.com",
  urlDesc: "Enter a webpage URL:",
  urlHelp: "The page text will be fetched and indexed automatically",
  importUrlButton: "Import",
  reindex: "Reindex",
  reindexButton: "Reindex",
  reindexDone: "reindexed",
  refreshUrl: "Refresh snapshot",
  urlRefreshed: "refreshed",
  urlUnchanged: "page unchanged",
  chunks: "Chunks",
  preview: "Preview",
  rawText: "Raw text",
  close: "Close",
  search: "Search test",
  searchPlaceholder: "Enter test query...",
  searchButton: "Search",
  searchMode: "Search mode",
  modeAuto: "Auto",
  modeHybrid: "Hybrid (BM25 + vector)",
  modeVector: "Vector",
  modeLexical: "Lexical",
  threshold: "Similarity Threshold",
  settings: "Settings",
  advancedSettings: "Advanced Settings",
  globalConfigHint: "How this machine parses and retrieves documents. All knowledge bases share these settings; an individual base only tunes its own retrieval counts.",
  belongsToProject: "Project: ",
  knowledgeSettings: "Knowledge settings",
  ollamaTitle: "Ollama models",
  ollamaHint: "Local embedding models come from Ollama. Install and start Ollama first; the default address is http://127.0.0.1:11434.",
  ollamaRefresh: "Refresh installed",
  ollamaRefreshing: "Refreshing...",
  ollamaNoneInstalled: "No models installed",
  ollamaSuggested: "Suggested models (click to fill)",
  ollamaPullFailed: "Pull failed",
  ollamaPull: "Pull model",
  ollamaPullPlaceholder: "e.g. llama3 / qwen2.5vl / nomic-embed-text",
  globalEmbeddingHint: "One embedding model for the whole knowledge base: vector dimensions must match, or cross-base search compares numbers that do not belong together.",
  perBaseRetrievalHint: "Affects only this base's retrieval. The parser, embedding model and other machine-wide settings live under Plugins > Settings.",
  saving: "Saving...",
  saved: "Saved",
  embeddingProvider: "Embedding Model",
  providerOpenAI: "OpenAI-compatible",
  providerOllama: "Ollama (local)",
  providerNone: "Disabled",
  embeddingBaseUrl: "Base URL",
  embeddingModel: "Model",
  embeddingApiKey: "API key (optional)",
  chunkSize: "Chunk Size",
  chunkOverlap: "Overlap Size",
  topK: "Top K",
  retrievalTuning: "Retrieval and context",
  mmrDiversity: "Diversity (MMR, 0=off)",
  rrfVectorWeight: "Vector fusion weight",
  rrfVectorWeightHint: "Relative weight of the vector lane in hybrid fusion (0.1\u20135, 1=balanced; raise for semantic questions)",
  siblingChunks: "Context stitching",
  siblingChunksHint: "Neighbouring chunks (\xB1) attached to each hit (0\u20133, 0=off; gives answers the full paragraph)",
  documentTools: "Advanced \xB7 Document processing",
  stats: "Stats",
  statsDocs: "docs",
  statsSourceDocs: "source items",
  statsStoredDocs: "parsed docs",
  statsSourceDocsTitle: "Items tracked from the source (folders + files)",
  statsStoredDocsTitle: "Documents actually parsed and stored as raw copies in the cache",
  statsChunks: "chunks",
  statsChars: "chars",
  statsTokens: "~tokens",
  statsDims: "vector dims",
  dimensionProbeFailed: "Embedding probe failed",
  dimensionProbing: "Probing\u2026",
  embedded: "embedded",
  notEmbedded: "not embedded",
  noBases: "No knowledge bases",
  selectBase: "Select a knowledge base",
  noDocuments: "No data sources",
  docCount: " docs",
  chunkCount: " chunks",
  tabDir: "Directory",
  tabPath: "Path",
  pathDesc: "Absolute path to a directory or file",
  sourcePathEdit: "Edit source path",
  sourcePathPrompt: "Source path",
  pathImportPartial: "Import finished: {count} succeeded, {errors} failed",
  dirPlaceholder: "Enter a local directory path, e.g. D:\\docs\\policy",
  importDirButton: "Import",
  conflictTitle: "Same-name source",
  conflictMessage: "Some sources have the same name as items already in this base. How to proceed?",
  keepAll: "Keep both",
  replace: "Replace",
  rerankModel: "Rerank model",
  rerankBaseUrl: "Rerank base URL",
  rerankApiKey: "Rerank API key (optional)",
  rerankHint: "Model used to rerank initial retrieval results and improve final chunk relevance.",
  modelLabel: "Model",
  elapsed: "latency",
  reranked: "reranked",
  recallTest: "Recall Test",
  addSource: "Add Data Source",
  docProcessing: "File Processing",
  docProcessingHint: "Document preprocessing runs automatically during document import. Choosing the right provider can improve document parsing quality.",
  processorBuiltin: "Built-in parser (PDF / DOCX / PPTX / XLSX / EPUB / HTML / text)",
  smartChunk: "Smart Chunking",
  smartChunkHint: "Automatically split along Markdown structure (headings, code blocks, paragraphs) and never split inside a code block. Turn off to split purely by the separator.",
  semanticChunk: "Semantic chunking",
  semanticChunkHint: "Embed paragraphs and merge adjacent similar ones (needs an embedding provider; off = heading/paragraph chunking)",
  semanticChunkThreshold: "Merge threshold",
  semanticChunkThresholdHint: "Start a new chunk when adjacent segments fall below this cosine (default 0.75); higher = smaller, more focused chunks",
  chunkTokenLimit: "Chunk token limit",
  chunkTokenLimitHint: "Chunks above this token count split further at sentence/comma/space boundaries (0 = off); set within your local model's context window",
  conflictStrategy: "Same-name conflict",
  conflictStrategyHint: "When an imported file matches an existing name: rename (auto _1 suffix) / replace / keep the existing file",
  conflictRename: "Rename (auto _1 suffix)",
  conflictReplace: "Replace the old file",
  conflictKeep: "Keep the existing file",
  urlRefreshHours: "URL auto-refresh (hours)",
  urlRefreshHoursHint: "URL documents older than this are re-fetched and re-indexed hourly (0 = off)",
  resumeInterrupted: "Resume interrupted imports on restart",
  resumeInterruptedHint: "When off, imports interrupted by a shutdown are marked failed instead of auto re-embedding (Cherry Studio behavior)",
  autoRetrieve: "Auto-retrieve (pre-search user messages and inject relevant background)",
  autoRetrieveHint: 'When on, the model automatically uses knowledge-base content for factual questions without an explicit "knowledge base" mention; when off, only on-demand calls (projectKnowledge_search tool + explicit requests)',
  autoRetrieveWeight: "Auto-retrieve weight (chunks this base may contribute, 0 = excluded)",
  autoRetrieveWeightHint: "A base contributes at most this many chunks per auto-retrieve injection (0\u20135, default 3); higher lets its content take more context, 0 excludes it entirely",
  imageCaptionHint: "Image/table captioning (optional): a vision model describes embedded PDF figures so charts become searchable",
  imageCaptionOff: "Off",
  imageCaptionOpenAI: "OpenAI-compatible vision model",
  imageCaptionOllama: "Ollama local vision model",
  ollamaDesc: "Pull models through the Ollama API (embeddings, VLMs); pulled models are selectable in the base settings (provider: Ollama). Requires Ollama to be installed and running: https://ollama.com/download",
  ollamaInstalledTitle: "Installed models (click a name to fill the input)",
  ollamaNeedInstall: "(Tip: if connections keep failing, make sure Ollama is installed and running, or check the address above)",
  ollamaRecommended: "Recommended models (click to fill, then pull)",
  ollamaEmbeddingHint: "Embedding model \u2014 pick provider Ollama in the base settings and fill this name",
  ollamaVisionHint: "Vision model \u2014 pick Ollama for image captioning in the base settings and fill this name",
  ollamaDelete: "Delete this model (fails while Ollama is running it)",
  ollamaConfirmDelete: "Confirm delete?",
  chunkSeparator: "Separator",
  chunkSeparatorHint: "Delimiter the text is split on, in escaped form. With smart chunking on it adds a break point; with it off the text is split only by this delimiter.",
  reset: "Restore Defaults",
  viewSource: "Preview Source",
  viewChunks: "View Chunks",
  more: "More",
  chunkChangeWarning: "Chunking changes only apply to newly added content",
  topKHint: "Maximum number of document chunks returned for each retrieval. Higher values cover more content but use more context.",
  thresholdHint: "Similarity threshold used to filter low-relevance reranked chunks; higher is stricter.",
  noOllamaModels: "No installed Ollama models \u2014 pull one in Settings \u2192 Ollama Models",
  selectModelPlaceholder: "Select a model",
  ollamaUnreachable: "Cannot reach Ollama (check the address or whether it is running)",
  embeddingSwitchWarning: "\u26A0 Switching the embedding model invalidates this base's stored vectors, so the save will be refused \u2014 rebuild via \u201CRebuild base\u201D with the new model instead (or empty the base first)",
  staleModelSuffix: " (not installed)",
  openFolder: "Open",
  conflictDialogTitle: "Same-name files",
  conflictDialogMessage: "{count} files share a name with items already in this base. How to proceed?",
  conflictKeepAll: "Rename all (keep both)",
  conflictReplaceAll: "Replace existing",
  conflictSkipped: "same-name file(s) skipped (existing kept)",
  localModelDownloading: "Downloading model",
  localModelError: "Model load failed",
  localModelsTitle: "Local models and document processing",
  localModelsDesc: "Manage local model files, install OCR models or configure MinerU document parsing.",
  localModelCancel: "Cancel",
  localRerankTimeoutMs: "Local rerank timeout (ms)",
  localRerankTimeoutHint: "Includes queue wait. On timeout, retrieval order is preserved and the stuck rerank process is isolated.",
  recallHistory: "Search History",
  recallEmptyTitle: "Enter a query to start the recall test",
  recallEmptyDesc: "Results will show matching document chunks and scores",
  recallSearching: "Searching...",
  recallResultsSuffix: "results",
  recallTopScore: "Top",
  recallRelevance: "Relevance",
  recallCopy: "Copy citation",
  recallExpand: "Expand",
  recallCollapse: "Collapse",
  recallHistoryClear: "Clear",
  recallHistoryRemove: "Remove",
  backToParent: "Back to parent",
  back: "Back",
  ready: "Ready",
  updatedAtText: "Updated",
  updatedAtColumn: "Updated at",
  selected: "Selected",
  bulkReindex: "Reindex",
  bulkDelete: "Delete",
  type: "Type",
  status: "Status",
  selectAll: "Select all",
  noResults: "No results",
  embeddingFailed: "Embedding failed",
  confirmBulkDelete: "Delete the selected {count} documents and all their chunks? This cannot be undone.",
  confirmCascadeDeleteTitle: "Confirm cascading delete",
  confirmCascadeDelete: "This directory has children, so deleting it removes the whole subtree. The following will be permanently deleted:",
  confirmCascadeBulkDeleteTitle: "Confirm cascading delete",
  confirmCascadeBulkDelete: "The selection contains non-empty directories, so deleting it removes their whole subtrees. The following will be permanently deleted:",
  cascadeImpactDirectories: "Directories",
  cascadeImpactFiles: "Files",
  cascadeImpactChunks: "Chunks",
  cascadeImpactSnapshots: "Raw snapshots",
  cascadeDeleteConfirm: "Delete subtree",
  syncCreated: "Created",
  syncUpdated: "Updated",
  syncDeleted: "Deleted",
  syncUnchanged: "Unchanged",
  syncFailed: "Failed",
  syncNoChanges: "No changes detected",
  lexicalOnly: "Lexical only",
  lexicalOnlyHint: "Search uses keywords until an embedding model is configured.",
  embeddingNotConfigured: "This base uses keyword search. To enable semantic search, configure an embedding model under Plugins \u2192 Projects \u2192 Knowledge settings, then reindex.",
  rebuildBase: "Rebuild base",
  rebuildHint: "The embedding model has changed; existing vectors no longer match. Rebuild the base to regenerate vectors.",
  previewTruncated: "Content too large; showing the first {count} characters.",
  chunksTruncated: "Showing the first {loaded} of {total} chunks.",
  chunkExpand: "Expand chunk",
  chunkCollapse: "Collapse chunk",
  chunksExpandAll: "Expand all",
  chunksCollapseAll: "Collapse all",
  firstUploadTitle: "Upload your first data source",
  emptyFolder: "This folder is empty",
  statusProcessing: "Embedding",
  statusParsing: "Parsing",
  statusPending: "Pending",
  errorInterrupted: "Import was interrupted by a shutdown \u2014 reindex to resume",
  errorDimensionMismatch: "Embedding dimension mismatch (model switched?) \u2014 rebuild the base with the new model",
  errorParseFailed: "Document parse failed",
  errorEmbeddingProvider: "Embedding provider/model call failed",
  statusImporting: "Importing",
  restoreHint: "A new base will be created and all documents re-indexed. Optionally switch the embedding model (rebuild-with-new-model).",
  restoreKeepModel: "Keep the source base config",
  modelId: "Model ID",
  baseUrlLabel: "API base URL",
  apiKeyLabel: "API key",
  loadMore: "Load more",
  kbInvocation: "Knowledge base",
  kbOn: "on",
  kbOff: "off",
  kbAll: "All",
  kbScopeHint: "Empty = all bases",
  kbWorkspace: "Workspaces",
  kbWorkspaceAll: "All workspaces",
  kbWorkspaceNone: "No workspace allowed",
  kbWorkspaceHint: "Only these workspaces may invoke the knowledge base; empty = closed everywhere. Outside the list nothing is injected and no tool call is allowed.",
  kbWorkspaceCurrent: "Current workspace",
  kbWorkspaceOff: "not allowed",
  dragResize: "Drag to resize",
  loadMoreChunks: "Load more chunks",
  timeJustNow: "just now",
  timeMinutes: "{n} min ago",
  timeHours: "{n} h ago",
  timeDays: "{n} d ago",
  mineruOption: "MinerU (cloud API, uploads files)",
  mineruHostPlaceholder: "API Host (default https://mineru.net)",
  visionModelPlaceholder: "Vision model (e.g. qwen-vl-plus, gpt-4o-mini)",
  captionBaseUrlOllamaPlaceholder: "Ollama URL (default http://127.0.0.1:11434)",
  captionBaseUrlPlaceholder: "API URL (leave empty to use the embedding model URL)",
  citationSource: " (KB {id})",
  error: "Error",
  modelIdleEconomy: "Economy",
  modelIdleWarm: "Keep warm",
  modelIdleResident: "Keep loaded",
  modelFilesReady: "Model files ready",
  modelFilesValidating: "Validating model files",
  officialSupport: "Official support",
  experimentalSupport: "Experimental support",
  rerankValidating: "Validating reranker",
  mineruPhaseAbsent: "Not deployed",
  mineruPhaseEnvironment: "Preparing environment",
  mineruPhaseProbe: "Checking deployment",
  mineruPhaseReady: "Deployment ready",
  mineruPhaseInterrupted: "Deployment interrupted",
  pythonReasonProbe: "Interpreter probe failed",
  pythonReasonVersion: "Unsupported Python version",
  pythonReasonImplementation: "Unsupported Python implementation",
  pythonReasonArchitecture: "Unsupported CPU architecture",
  pythonReasonPrerelease: "Prerelease versions are unsupported",
  pythonReasonThreaded: "Free-threaded builds are unsupported",
  pythonReasonVenv: "Missing venv module",
  pythonReasonPip: "Missing ensurepip module",
  pythonStepInterpreter: "Check interpreter",
  pythonStepEnvironment: "Prepare environment",
  pythonStepDependencies: "Install dependencies",
  pythonStepInference: "Validate inference",
  mineruServiceRunning: "Service running",
  mineruServiceStarting: "Starting service",
  mineruServiceStopping: "Stopping service",
  mineruServiceError: "Service error",
  mineruServiceStopped: "Service stopped",
  mineruDeployTotal: "Total size",
  mineruDeployReuse: "Reusable",
  mineruDeployRemaining: "Remaining download",
  recallRetrievalFailed: "Retrieval failed",
  recallRetrievalPartial: "Some retrieval channels failed",
  recallLexical: "Lexical search",
  recallVector: "Vector search",
  modelRuntimeUnloaded: "Unloaded",
  modelRuntimeLoading: "Loading",
  modelRuntimeLoaded: "Loaded",
  modelRuntimeError: "Model runtime error"
};

// src/ui/client/index.tsx
var import_jsx_runtime11 = require("react/jsx-runtime");
var NS = "settings.project-knowledge";
var PANEL_KEY = "project-knowledge";
var PROJECTS_PANEL_KEY = "projects";
function selectKnowledgePanel(ctx, open) {
  try {
    const layout = ctx.get("layout");
    if (open) {
      layout?.selectPanel?.(PANEL_KEY);
      return;
    }
    const view = ctx.get("projectView")?.get?.();
    const behind = typeof view?.id === "string" && view.id !== "" ? PROJECTS_PANEL_KEY : null;
    layout?.selectPanel?.(behind);
  } catch {
  }
}
var inject = ["slots", "locale"];
function apply(ctx) {
  ctx.provide?.("projectKnowledgeAppearance", { RowMoreMenu, baseCard: style.baseCard, baseCardActive: style.baseCardActive });
  const slots = ctx.get("slots");
  const locale = ctx.get("locale");
  if (slots === void 0 || locale === void 0) return;
  ctx.effect(() => locale.register(NS, { zh, en }), "ui-knowledge: dictionaries");
  const t = locale.bind(NS);
  const globalApi = new KnowledgeApi();
  const readProjectView = () => {
    try {
      return ctx.get("projectView");
    } catch {
      return void 0;
    }
  };
  const snapshotProjectView = () => readProjectView()?.get?.();
  const subscribeProjectView = (listener) => readProjectView()?.subscribe?.(listener) ?? (() => {
  });
  const closePanel = () => selectKnowledgePanel(ctx, false);
  slots.inject("main", () => slots.register({ name: "main", key: PANEL_KEY }, function ProjectKnowledgePage() {
    const project = (0, import_react9.useSyncExternalStore)(subscribeProjectView, snapshotProjectView);
    const api = (0, import_react9.useMemo)(() => new KnowledgeApi(project?.id), [project?.id]);
    return /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(KnowledgePanel, { api, t, onClose: closePanel, projectName: project?.name }, project?.id ?? "");
  }));
  slots.inject("project.settings", () => slots.register({
    name: "project.settings",
    id: "knowledge",
    order: 10
  }, function KnowledgeSettingsPage() {
    return /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
      GlobalConfigPanel,
      {
        api: globalApi,
        t,
        directoryActions: createDirectoryActions(() => ({
          nativePicker: globalThis.__DSH_DIRECTORY_PICKER__,
          uiWorkspace: ctx.get("uiWorkspace"),
          // `remote.session` is a scoped Remote service: reading `.session` off
          // the `remote` service object throws `cannot get property
          // "remote.session" without inject`, crashing this whole slot.
          // `ctx.get('remote.session')` resolves the namespace directly and
          // stays undefined on generations that do not provide it.
          remote: { session: ctx.get("remote.session") },
          workspaces: ctx.get("workspaces")
        }))
      }
    );
  }));
}
return module.exports; } });
//# sourceMappingURL=client.js.map
