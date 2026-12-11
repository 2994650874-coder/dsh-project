/**
 * Browser half of the knowledge base: a Cherry Studio-style entry beside
 * Settings plus a center-column page.
 *
 * The page occupies the `main` KEYED slot — the same seat the skill center
 * uses — so it covers the conversation column only. The sidebar and the right
 * bar stay mounted and usable while it is open, and the conversation it
 * displaced stays retained by the workspace (`retainedBy.mainView`), so opening
 * this page never changes which session is current.
 * @module dsh-knowledge/client
 */

import type { Context } from '@deepseek-ai/cordis'
import { useMemo, useSyncExternalStore } from 'react'
import { KnowledgeApi } from './api.js'
import { KnowledgePanel } from './KnowledgeSection.js'
import type { Translate } from './KnowledgeSection.js'
import { GlobalConfigPanel } from './global-config.js'
import { createDirectoryActions } from './directory-actions.js'
import { en, zh } from './locales.js'
import { style } from './theme.js'
import { RowMoreMenu } from './popover.js'

/**
 * Dictionary namespace owned by this plugin.
 *
 * Not `settings.knowledge`. That is the namespace the upstream `dsh-knowledge`
 * plugin registers, and the locale service refuses a second registration of the
 * same (namespace, language) pair:
 *
 *   `locale namespace "settings.knowledge" already has locale "zh"`
 *
 * The collision is fatal for the panel, not cosmetic: the thrown error aborts
 * this plugin's `apply`, so the knowledge panel never mounts and the Plugins page
 * reports "this page's plugins could not finish syncing". The other six namespaces
 * (service, tools, rows, storage domain, HTTP prefix, panel key) were renamed for
 * the same reason; this one was missed because it is declared in the browser half,
 * where the host-side namespace audit did not look.
 */
const NS = 'settings.project-knowledge'

/**
 * Keyed `main` slot key AND the sidebar action id — one panel, one name.
 *
 * Not `knowledge`. A `main` slot key is a global namespace: a third-party global
 * knowledge plugin registering the same key would paint its page on top of this
 * one (the layout shows whichever component registered last for the key), and the
 * user would see one panel silently replace the other. The service name, the tool
 * names, the HTTP prefix and the storage domain were renamed for the same reason.
 *
 * `@local/dsh-project-ui` opens this panel by this exact string; the two must
 * change together.
 */
const PANEL_KEY = 'project-knowledge'

interface SlotsService {
  inject(name: string, callback: () => void): void
  register(options: Record<string, unknown>, component: unknown): unknown
}

interface LocaleService {
  register(ns: string, dict: { zh: unknown; en: unknown }): () => void
  bind(ns: string): (key: string) => string
}

/** The `layout` service face this plugin drives (see ui-layout's LayoutController). */
interface LayoutService {
  selectPanel?(panelId: string | null): void
}

/** Panel key of the project list, and the page a closed knowledge panel returns to. */
const PROJECTS_PANEL_KEY = 'projects'

/**
 * Show or close the knowledge panel.
 *
 * Closing returns to whichever page opened it. The panel is reached from a
 * project card, so closing used to drop the user into the conversation — a jump
 * backwards past the page they were working on. The project id set by that card
 * is the one reliable signal that a project page is behind the panel; without it
 * (a future direct entry, or a test harness) the conversation is still the
 * honest destination.
 *
 * `selectPanel` throws when the target key is not registered, which happens
 * while the shell is switching pages, so the whole call stays wrapped.
 */
function selectKnowledgePanel(ctx: Context, open: boolean): void {
  try {
    const layout = ctx.get('layout') as LayoutService | undefined
    if (open) {
      layout?.selectPanel?.(PANEL_KEY)
      return
    }
    // Whether a project page sits behind this panel is answered by the
    // `projectView` service, not a window global: the service is the single
    // owner of "which project the user is looking at", and reading it here keeps
    // that fact in one place.
    const view = (ctx.get('projectView') as { get?: () => { id: string } | undefined } | undefined)?.get?.()
    const behind = typeof view?.id === 'string' && view.id !== ''
      ? PROJECTS_PANEL_KEY
      : null
    layout?.selectPanel?.(behind)
  } catch {
    // ui-layout absent or the key is momentarily unregistered — nothing to do.
  }
}

/** Required services; each target slot is awaited through `slots.inject`. */
export const inject = ['slots', 'locale']

/** Register the knowledge sidebar action and its center-column page. */
export function apply(ctx: Context): void {
  ctx.provide?.('projectKnowledgeAppearance', { RowMoreMenu, baseCard: style.baseCard, baseCardActive: style.baseCardActive })
  const slots = ctx.get('slots') as SlotsService | undefined
  const locale = ctx.get('locale') as LocaleService | undefined
  if (slots === undefined || locale === undefined) return

  ctx.effect(() => locale.register(NS, { zh, en }), 'ui-knowledge: dictionaries')
  const t = locale.bind(NS) as Translate
  const globalApi = new KnowledgeApi()

  /**
   * Push the current view into the api before anything asks for a route.
   *
   * `projectView` is provided by the project bundle's *client* half — a browser
   * service, not a host one. It cannot come from `dsh-project-core`: the Web
   * Client is a separate Cordis application, so a host-provided service is
   * invisible here.
   *
   * It is not listed in this module's `inject` either. `inject` is a hard gate:
   * the plugin does not activate until every listed service exists. The project
   * bundle is optional and may activate later (or never, if the user turned it
   * off), and the panel is still useful without it — it opens the machine-wide
   * channel. A hard gate would turn "the project plugin is still booting" into
   * "the knowledge panel does not exist".
   */
  type ProjectViewService = {
    get?: () => { id: string; name: string } | undefined
    subscribe?: (listener: () => void) => () => void
  }

  /**
   * The service as of *now*, or undefined when the provider is not up yet.
   */
  const readProjectView = (): ProjectViewService | undefined => {
    try {
      return ctx.get('projectView') as ProjectViewService | undefined
    } catch {
      return undefined
    }
  }

  const snapshotProjectView = () => readProjectView()?.get?.()
  const subscribeProjectView = (listener: () => void) => readProjectView()?.subscribe?.(listener) ?? (() => {})
  const closePanel = () => selectKnowledgePanel(ctx, false)

  slots.inject('main', () => slots.register({ name: 'main', key: PANEL_KEY }, function ProjectKnowledgePage() {
    const project = useSyncExternalStore(subscribeProjectView, snapshotProjectView)
    const api = useMemo(() => new KnowledgeApi(project?.id), [project?.id])
    return <KnowledgePanel key={project?.id ?? ''} api={api} t={t} onClose={closePanel} projectName={project?.name} />
  }))

  // No sidebar entry.
  //
  // Knowledge belongs to a project, and a sidebar button cannot name one: the
  // panel addresses a project's store through whatever `projectView` currently
  // holds, and only the project card sets that. A footer button would therefore
  // open the machine-wide library, which is empty and belongs to nobody.
  // Projects open the panel from their own card instead.

  // The project UI owns the bundle page. Each engine supplies its own settings.
  slots.inject('project.settings', () => slots.register({
    name: 'project.settings', id: 'knowledge', order: 10,
  }, function KnowledgeSettingsPage() {
    // Directory capabilities are built here, in the `apply` world, because the
    // desktop picker and host workspace services live on the client context.
    // Passing resolved directory actions keeps the MinerU picker available.
    //
    // The resolver form is deliberate: root-slot props are cached by the
    // renderer (see `cachedRootInject`), so a snapshot taken here would keep
    // answering with whatever was registered at startup. Passing a function
    // makes `createDirectoryActions` re-read the services on each capability
    // check and action instead.
    return (
      <GlobalConfigPanel
        api={globalApi}
        t={t}
          directoryActions={createDirectoryActions(() => ({
            nativePicker: (globalThis as typeof globalThis & { __DSH_DIRECTORY_PICKER__?: unknown }).__DSH_DIRECTORY_PICKER__,
            uiWorkspace: ctx.get('uiWorkspace'),
            // `remote.session` is a scoped Remote service: reading `.session` off
            // the `remote` service object throws `cannot get property
            // "remote.session" without inject`, crashing this whole slot.
            // `ctx.get('remote.session')` resolves the namespace directly and
            // stays undefined on generations that do not provide it.
            remote: { session: ctx.get('remote.session') },
            workspaces: ctx.get('workspaces'),
          }))}
        />
    )
  }))
}
