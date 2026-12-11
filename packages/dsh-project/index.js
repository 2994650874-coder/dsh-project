/**
 * `@local/dsh-project` — the project feature, packaged as one plugin.
 *
 * This module deliberately does almost nothing. The feature is implemented by
 * three component rows the bundle patch mounts:
 *
 *   project-core       registry, storage domain, project tools and project UI
 *   project-memory     project-scoped memory files, tools, prompt section
 *   project-knowledge  project-owned knowledge areas over the knowledge engine
 *
 * Keeping this package inert is what makes the Plugins page honest: one entry
 * whose three components are listed underneath. Project UI shares the core
 * component switch.
 *
 * A carrier has no service to offer, so `apply` exists only to log readiness.
 * Anything that a user could switch off independently belongs in a part, not
 * here.
 *
 * @module @local/dsh-project
 */

/** Loader entry name. */
export const name = 'dsh-project'

/**
 * No service is injected: this module must load even when a part is missing, so
 * the user can still see the plugin entry and fix it from the Plugins page.
 */
export const inject = []

/**
 * Activation.
 * @param {object} ctx cordis context
 * @returns {void}
 */
export function apply(ctx) {
  ctx.logger?.info?.('[dsh-project] bundle carrier active: core, memory, knowledge, ui')
}
