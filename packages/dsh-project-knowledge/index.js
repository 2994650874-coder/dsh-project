/**
 * `@local/dsh-project-knowledge` — project-owned knowledge areas.
 *
 * The knowledge base is not a global plugin any more; it is an **engine** a
 * project can turn on. That changes three things at once:
 *
 * 1. **No global tools.** This package registers nothing outside a project, so
 *    DSH never advertises a knowledge tool to a session that has no project.
 * 2. **Per-project storage.** Each project's bases, documents, chunks and raw
 *    text live under `~/.dsh/project-container/<projectId>/knowledge/`, so two
 *    projects cannot read each other's material.
 * 3. **Disclosure, not refusal.** The tools carry a `when` predicate, which DSH
 *    treats as "exclude from both declarations and dispatch" — an unqualified
 *    session never sees the name or the schema.
 *
 * What this package deliberately does not do: reimplement retrieval. It borrows
 * the engine's own chunking, embedding and ranking, and only changes *who* may
 * call it and *which* bases are in scope.
 *
 * @module @local/dsh-project-knowledge
 */

import { projectsRoot, knowledgePathsFor } from './src/project/paths.js'
import { installProjectScopeBridge } from './src/project/scope-bridge.js'
// The engine and tools mount as child plugins under this row.
import * as enginePlugin from './lib/bootstrap/knowledge.js'
import * as toolsPlugin from './lib/bootstrap/tool-knowledge.js'

/** Loader entry name. */
export const name = 'dsh-project-knowledge'

/**
 * Services this plugin needs.
 *
 * `projectKnowledge` is deliberately NOT listed. That service is provided by the
 * engine this plugin mounts from its own `apply`, so requiring it here would be a
 * cycle: the loader would hold this row PENDING until a service that only this
 * row can create appeared, and it never would — the row would silently never
 * load, the `/knowledge` route would 404, and nothing would say why.
 *
 * The engine is therefore reached the way it always was at runtime — `ctx.get`
 * inside `engine()` — and every consumer already tolerates `undefined`. What the
 * resolver is installed after the engine's child fiber reaches readiness.
 */
export const inject = ['tools', 'projectRegistry']

/**
 * Activation.
 * @param {object} ctx cordis context
 * @param {object} [config]
 * @returns {void}
 */
export async function apply(ctx, config = {}) {
  const log = ctx.logger ?? console
  /** @type {import('@local/dsh-project-core/contracts').ProjectRegistryService | undefined} */
  const registry = ctx.get?.('projectRegistry')
  const root = projectsRoot(config.projectsRoot)

  // ── engine + tools ride this row ──────────────────────────────────────────
  //
  // Both used to be rows of their own on the Plugins page. They are not
  // independently useful: the engine registers the `projectKnowledge` service and
  // the tools are the only thing that calls it. Three rows for one feature
  // invited a user to switch off the engine while leaving the tools on, which
  // reads as "the knowledge base is enabled" while every tool call fails.
  //
  // The engine module's plugin is its **default** export (`KnowledgeService`), not
  // a named `apply`: that is how the loader reaches it when the row names
  // `@local/dsh-project-knowledge/knowledge` directly. The tools module exports
  // named `apply`/`inject`, so it is mounted as-is.
  //
  // **Awaiting the engine fiber is load-bearing.** `ctx.plugin()` only *declares*
  // the child; the fiber sits PENDING until its own `inject` (`webServer`) is
  // satisfied. Without the await, the `ctx.effect` blocks below run immediately,
  // `ctx.get('projectKnowledge')` returns undefined and the store resolver is
  // never installed. The HTTP surface then reports
  // "project knowledge is not available: the project feature installed no store
  // resolver" — a message that names the missing piece but not the race that
  // caused it.
  //
  // The tools are not awaited: they queue behind the same `webServer` dependency
  // and nothing below reads them.
  //
  // This does not merge code: the three entry points (`./`, `./knowledge`,
  // `./tool-knowledge`) still exist in `exports`, still build separately, and can
  // still be mounted as separate rows again by editing `cordis.patch.yml`. Only
  // the default mounting changed. 见《总路线图.md》§二「一张图」的组件分层。
  await ctx.plugin(enginePlugin.default)
  ctx.plugin(toolsPlugin)

  /**
   * Read the engine without assuming it exists.
   * @returns {object | undefined}
   */
  function engine() {
    try {
      return ctx.get?.('projectKnowledge') ?? undefined
    } catch {
      return undefined
    }
  }

  // The engine's own knowledge tools are not re-registered here.
  //
  // This package used to publish its own four (kb_list / kb_search /
  // kb_create_base / kb_add_document). That fork lost capabilities — most
  // visibly projectKnowledge_list_documents, which is the one tool that answers
  // "what is in my knowledge?" — and it had to be re-reconciled against the
  // upstream implementation on every update. `src/scope-bridge.js` instead runs
  // the upstream eight inside the caller's project scope, so behaviour stays the
  // upstream's and merges cleanly.

  // Tell the engine where a project's store lives, once, so every surface that
  // needs it gets the same answer. The HTTP surface asks the service for this
  // instead of computing a path of its own; before that, it used a different
  // directory and the panel and the tools drifted into two separate stores.
  //
  // Registered as an effect so unloading restores the engine's own behaviour.
  ctx.effect(() => {
    const service = engine()
    if (typeof service?.setProjectStoreDirectory !== 'function') {
      log.warn?.('[dsh-project-knowledge] the knowledge engine exposes no project store'
        + ' resolver; project knowledge will be unavailable over HTTP')
      return () => {}
    }
    const previous = service.setProjectStoreDirectory(
      projectId => registry?.get?.(projectId) === undefined ? undefined : knowledgePathsFor(root, projectId).dir,
    )
    const restoreCheckRoot = service.setProjectStorageCheckRoot?.(root)
    return () => {
      service.setProjectStoreDirectory(previous)
      restoreCheckRoot?.()
    }
  }, 'project-knowledge: project store directory')

  installProjectScopeBridge(ctx, { engine, log })

  log.info?.(`[dsh-project-knowledge] ready; project knowledge root=${root}`)
}
