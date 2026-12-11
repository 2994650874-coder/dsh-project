/**
 * `@local/dsh-project-ui` — browser half.
 *
 * Registers one global panel: a sidebar row (`sidebar.panellist`) and the
 * matching keyed main panel (`main`). Selecting the row shows the project
 * management page.
 *
 * Data is read from this bundle's host half over loopback HTTP; the project
 * model itself lives in `@local/dsh-project-core`. Styling uses host theme
 * tokens only, so light/dark switching and any deployment theme apply without
 * this package knowing the palette.
 *
 * Deliberately no host primitives are imported: Harness Client packages are not
 * loadable from a third-party bundle, so the few controls needed here (button,
 * text input, row) are local markup that copies the host's visual language.
 */
import { ProjectModelSettings } from '../dsh-project-core/src/models/client/settings.js'
import { createDirectoryActions } from '../dsh-project-core/src/models/client/directory-actions.js'

export function createProjectUi(require) {
    const React = require('react')
    const h = React.createElement
    const BASE = '/project-ui'
    const WORKSPACES_LOADING = Object.freeze({ phase: 'loading', items: [] })

    /**
     * Call one host-half action.
     * @param {string} action path below the plugin prefix
     * @param {object} [body] JSON body for a POST
     * @returns {Promise<any>}
     */
    async function call(action, body) {
      const response = await fetch(BASE + '/' + action, body === undefined
        ? { headers: { accept: 'application/json' } }
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify(body),
          })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error || ('HTTP ' + response.status))
      if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('项目服务返回了无法读取的响应')
      }
      return payload
    }

    const styles = {
      page: {
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        padding: '24px',
        height: '100%',
        overflow: 'auto',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-layer-1)',
        fontSize: '14px',
      },
      header: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
      },
      title: { margin: 0, fontSize: '18px', fontWeight: 600 },
      subtitle: {
        margin: 0,
        fontSize: '13px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      button: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 12px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        cursor: 'pointer',
      },
      buttonPrimary: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 12px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-button-primary-fill)',
        color: 'var(--dsw-alias-label-on-color)',
        fontSize: '13px',
        cursor: 'pointer',
      },
      buttonGhost: {
        padding: '4px 8px',
        borderRadius: '6px',
        border: '1px solid transparent',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
        cursor: 'pointer',
      },
      buttonLibrary: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 9px',
        borderRadius: '8px',
        border: '1px solid transparent',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        cursor: 'pointer',
      },
      input: {
        width: '100%',
        boxSizing: 'border-box',
        padding: '6px 10px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
      },
      textarea: {
        width: '100%',
        boxSizing: 'border-box',
        minHeight: '96px',
        padding: '8px 10px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        fontFamily: 'inherit',
        resize: 'vertical',
      },
      directoryPicker: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        textAlign: 'left',
        cursor: 'pointer',
      },
      directoryPath: {
        minWidth: 0,
        overflowWrap: 'anywhere',
      },
      card: {
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: '12px',
        padding: '14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        background: 'var(--dsw-alias-bg-layer-1)',
      },
      row: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
      },
      muted: {
        fontSize: '12px',
        color: 'var(--dsw-alias-label-tertiary)',
        wordBreak: 'break-all',
      },
      error: {
        padding: '10px 12px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-state-error-primary)',
        color: 'var(--dsw-alias-state-error-primary)',
        fontSize: '13px',
      },
      checkResultBox: {
        padding: '8px 12px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--dsw-alias-border-l2)',
        borderRadius: '8px',
        overflowWrap: 'anywhere',
      },
      checkResultList: { margin: 0, paddingInlineStart: '20px' },
      empty: {
        padding: '28px',
        textAlign: 'center',
        borderRadius: '12px',
        border: '1px dashed var(--dsw-alias-border-l2)',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '13px',
      },
      notice: {
        padding: '8px 12px',
        borderRadius: '8px',
        color: 'var(--dsw-alias-state-success-primary)',
        fontSize: '12px',
      },

      projectGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, min(100%, 280px))',
        gap: '20px',
        alignItems: 'start',
      },
      node: {
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: '10px',
        background: 'var(--dsw-alias-bg-layer-3)',
        minWidth: 0,
      },
      nodeRow: {
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gridTemplateRows: 'auto 1fr auto auto',
        alignItems: 'center',
        gap: '8px',
        minHeight: '196px',
        boxSizing: 'border-box',
        padding: '16px',
      },
      nodeTitle: {
        gridArea: '1 / 1 / 2 / 3', minWidth: 0, marginRight: '30px',
        padding: '4px 0',
        fontSize: '16px', fontWeight: 600,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      },
      detailsDialog: {
        boxSizing: 'border-box', width: 'min(560px, calc(100% - 32px))',
        maxHeight: 'calc(100% - 32px)', padding: '20px',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '12px',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
      },
      editArea: {
        marginTop: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      },
      nodeActions: { display: 'contents' },
      libraryActions: {
        gridArea: '3 / 1 / 4 / 3', position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '2px',
      },
      libraryDivider: {
        position: 'absolute', insetInline: 0, insetBlockStart: '-8px',
        borderBlockStart: '1px solid var(--dsw-alias-border-l2)', pointerEvents: 'none',
      },
      libraryAction: { flex: '1 0 68px', justifyContent: 'center', whiteSpace: 'nowrap', paddingInline: '4px', fontSize: '14.3px' },
      startAction: { gridArea: '4 / 1 / 5 / 3', justifyContent: 'center' },
      // Inline actions beside the project title. They sit in the title row so the
      // name has one home and cannot disagree with a separate rename form.
      renameActions: { gridRow: 1, display: 'flex', justifyContent: 'flex-end', gap: '4px' },

      // The overflow menu. A borderless glyph that only shows chrome on hover,
      // so a row of project names is not also a row of buttons.
      menuButton: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '22px',
        height: '28px',
        padding: 0,
        border: 'none',
        borderRadius: '6px',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '14px',
        lineHeight: 1,
        cursor: 'pointer',
        flexShrink: 0,
      },
      menuButtonHover: {
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
      },
      // The trigger. No positioning context of its own: the panel is `fixed` and
      // placed from the button's rect, because the project card sets
      // `overflow: hidden` and an absolutely positioned child would be clipped
      // by it — that clipping is why the menu appeared to be cut off at the card
      // edge instead of floating above it.
      menuWrap: { gridArea: '1 / 2 / 2 / 3', justifySelf: 'end' },
      menuPanel: {
        position: 'fixed',
        zIndex: 1000,
        minWidth: '132px',
        padding: '4px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2)',
        // Opaque on purpose. The menu floats over the page, so it must not let
        // content show through: `bg-layer-1` is the theme's surface colour, and
        // painting the outermost layer twice removes any translucency a theme
        // might introduce on that token.
        background: 'var(--dsw-alias-bg-layer-1)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        cursor: 'default',
      },
      menuItem: {
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        padding: '6px 10px',
        border: 'none',
        borderRadius: '6px',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '13px',
        textAlign: 'left',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      menuItemDanger: { color: 'var(--dsw-alias-state-error-primary)' },


      // Historical additional roots remain visible on the card.
      factRow: {
        display: 'grid',
        gridTemplateColumns: 'auto 1fr',
        gap: '12px',
        margin: '2px 0',
        fontSize: '12px',
      },
      factKey: { color: 'var(--dsw-alias-label-tertiary)' },
      factValue: { color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-all' },

      projectReadiness: {
        margin: '10px 0 0',
        display: 'grid',
        gap: '4px',
        fontSize: '13px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      readinessPassed: { color: 'var(--dsw-alias-state-success-primary)', overflowWrap: 'anywhere' },
      readinessFailed: { color: 'var(--dsw-alias-state-error-primary)' },
    }

    /** Small button that keeps a keyboard focus ring. */
    function Btn({ children, onClick, variant, disabled, title, style, hasPopup }) {
      const base = variant === 'primary' ? styles.buttonPrimary
        : variant === 'ghost' ? styles.buttonGhost
          : variant === 'library' ? styles.buttonLibrary : styles.button
      return h('button', {
        type: 'button',
        title,
        'aria-haspopup': hasPopup,
        className: variant === 'library' ? 'dsh-project-row-action' : undefined,
        disabled: disabled === true,
        onClick,
        style: { ...base, ...style, ...(disabled === true ? { opacity: 0.5, cursor: 'default' } : {}) },
      }, children)
    }

    /**
     * Watch the official workspace list.
     *
     * A project can only start a conversation once its primary root is a
     * *workspace*: the directory a session runs in belongs to the workspace
     * layer, which this plugin does not own and must not rewrite. So the panel
     * has to react to workspaces being added or removed while it is open rather
     * than reading the list once.
     *
     * The store arrives as an argument rather than being read from a context,
     * because the component must not hold a container: the registration's
     * `inject` factory resolves it in the `apply` world and passes it down.
     *
     * @param {object} store the `uiWorkspace` list store, or undefined when absent
     * @returns {{ items: object[], ready: boolean }}
     */
    function useWorkspaces(store) {
      const subscribe = React.useCallback(
        (notify) => (typeof store?.subscribe === 'function' ? store.subscribe(notify) : () => {}),
        [store],
      )
      const getSnapshot = React.useCallback(() => {
        const snapshot = store?.getSnapshot?.()
        return snapshot ?? WORKSPACES_LOADING
      }, [store])
      const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      return {
        items: Array.isArray(snapshot?.items) ? snapshot.items : [],
        ready: snapshot?.phase === 'ready',
      }
    }

    /**
     * Canonical form of a directory path, for comparing a project root with a
     * workspace path. The workspace service stores a realpath; a root typed with
     * different casing or a trailing separator is still the same folder.
     * @param {string} value
     * @returns {string}
     */
    function normalisePath(value) {
      return String(value ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    }

    function findPrimaryWorkspace(items, primaryPath) {
      const primary = normalisePath(primaryPath)
      return primary === '' ? undefined : items.find(item => primary === normalisePath(item.path))
    }

    /**
     * Switch the main area to another panel owned by a different plugin.
     *
     * `layout.selectPanel(key)` is the shell's own panel switch — the same call
     * the knowledge plugin's sidebar button makes. Using it means this button
     * navigates rather than embedding: the knowledge page stays a single page
     * with a single owner, so it keeps working when that plugin is upgraded.
     *
     * @param {object} ctx client context
     * @param {string} key panel key, e.g. `knowledge`
     * @returns {boolean} whether the switch was attempted
     */
    /**
     * Ask the layout service to show one panel.
     *
     * Returns false rather than throwing when the service is missing: the button
     * lives inside a card that also carries the project's own state, and losing
     * that state because a panel could not be switched would be a worse outcome
     * than a plain error line. The caller turns `false` into a message.
     *
     * @param {object} ctx client context
     * @param {string} key panel key to select
     * @returns {boolean}
     */
    function selectPanel(ctx, key) {
      try {
        const layout = ctx?.get?.('layout')
        if (typeof layout?.selectPanel !== 'function') return false
        layout.selectPanel(key)
        return true
      } catch {
        return false
      }
    }

    /**
     * Open a session in the project’s primary workspace through DSH.
     *
     * @param {object} ctx client context carrying the workspace service
     * @param {string[]} rootPaths the project's roots, primary first
     * @returns {Promise<{ ok: boolean, reason?: string, sessionId?: string }>}
     */
    async function openProjectSession(ctx, rootPaths) {
      const ui = ctx?.get?.('uiWorkspace')
      if (ui === undefined) {
        return { ok: false, reason: '这个窗口里拿不到工作区服务' }
      }
      const list = ui.workspaces?.list?.getSnapshot?.()
      const items = Array.isArray(list?.items) ? list.items : []
      if (list?.phase !== 'ready') {
        return { ok: false, reason: '工作区列表还在加载，请稍后再试' }
      }
      // Canonical compare: the workspace service stores a realpath, so a project
      // root written with different casing or a trailing separator must not pick
      // a different folder.
      const workspace = findPrimaryWorkspace(items, rootPaths?.[0])
      if (workspace === undefined) {
        return {
          ok: false,
          reason: '该项目的根目录还不是工作区。请先在侧栏「工作区」里添加这个文件夹，再回来开启对话。',
        }
      }

      if (typeof ui.openWorkspace !== 'function') return { ok: false, reason: '当前工作区服务无法确认新会话' }
      let sessionId
      await ui.openWorkspace(workspace.workspaceId, id => { sessionId = id })
      if (typeof sessionId !== 'string' || !sessionId) {
        return { ok: false, reason: '未打开可确认的项目会话，请重试' }
      }
      return { ok: true, sessionId }
    }

    /** Inline form for creating a project. */
    function CreateForm({ onCreate, onCancel }) {
      const [name, setName] = React.useState('')
      const [root, setRoot] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [picking, setPicking] = React.useState(false)
      const [error, setError] = React.useState('')
      const rootId = React.useId()
      const directoryPicker = globalThis.__DSH_DIRECTORY_PICKER__
      const hasDirectoryPicker = typeof directoryPicker?.pick === 'function'

      const chooseRoot = async () => {
        setPicking(true)
        setError('')
        try {
          const path = await directoryPicker.pick()
          if (path === null || path === '') return
          if (typeof path !== 'string') throw new Error('文件夹选择窗口没有返回有效路径')
          setRoot(path)
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause)
          setError('无法选择文件夹：' + message)
        } finally {
          setPicking(false)
        }
      }

      const submit = async () => {
        setBusy(true)
        setError('')
        try {
          await onCreate({ name: name.trim(), roots: [root.trim()] })
          setName('')
          setRoot('')
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { style: styles.card },
        h('div', { style: styles.title }, '新建项目'),
        h('label', { style: styles.muted }, '项目名称'),
        h('input', {
          style: styles.input,
          value: name,
          placeholder: '例如：gpt项目功能复刻',
          onChange: event => setName(event.target.value),
        }),
        h('label', { htmlFor: rootId, style: styles.muted }, '主根目录（绝对路径，必须是已存在的目录）'),
        hasDirectoryPicker
          ? h('button', {
            id: rootId,
            type: 'button',
            style: { ...styles.input, ...styles.directoryPicker },
            onClick: chooseRoot,
            disabled: busy || picking,
          },
            h('span', { style: styles.directoryPath }, root || '选择文件夹…'),
            root ? h('span', { style: { flexShrink: 0 } }, '重新选择…') : null,
          )
          : h('input', {
            id: rootId,
            style: styles.input,
            value: root,
            placeholder: 'D:\\Projects\\Example',
            onChange: event => setRoot(event.target.value),
          }),
        h('div', { style: styles.muted }, '说明'),
        h('div', { style: styles.error },
          h('div', null, '① 项目创建后，主根目录无法在项目面板中更改。请确认路径无误后再创建。'),
          h('div', null, '② 将对话移到非项目工作区后，已启用的项目知识库和记忆工具会被撤下。'),
          h('div', null, '③ 移到另一个项目时，项目工具不会重新挂载，读取的内容会切换到目标项目。'),
          h('div', null, '④ 移动对话后，首轮回复的缓存命中率可能因项目指令变化或工具热插拔而降低。'),
        ),
        error !== '' ? h('div', { style: styles.error }, error) : null,
        h('div', { style: styles.row },
          h(Btn, { onClick: onCancel, disabled: busy }, '取消'),
          h(Btn, { onClick: submit, variant: 'primary', disabled: busy || picking || name.trim() === '' || root.trim() === '' },
            busy ? '创建中…' : '创建'),
        ),
      )
    }

    /** One project card: roots and instructions; rename and delete live in its menu. */
    function ProjectCard({
      project,
      workspaces,
      openProjectSession,
      selectPanel,
      // Hands the project to the knowledge panel before switching to it. Threaded
      // down from the slot's `inject` factory through ProjectPanel: the card is
      // the only place that knows both which project was clicked and that the
      // panel is about to open. Without this the knowledge button threw
      // `announceProject is not defined` and did nothing at all.
      announceProject,
      onRename,
      onDelete,
      onRefresh,
    }) {
      const [name, setName] = React.useState(project.name)
      const [renaming, setRenaming] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const deleteDialog = React.useRef(null)
      const deleteDialogTitle = React.useId()
      const deleteDialogDescription = React.useId()
      const [notice, setNotice] = React.useState('')
      const [open, setOpen] = React.useState(false)
      const detailsDialog = React.useRef(null)
      const detailsTitle = React.useId()
      React.useEffect(() => {
        const dialog = detailsDialog.current
        if (open && dialog && !dialog.open) dialog.showModal()
        if (!open && dialog?.open) dialog.close()
      }, [open])

      const run = async (fn, message) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          await fn()
          setNotice(message)
          await onRefresh()
          return true
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
          return false
        } finally {
          setBusy(false)
        }
      }

      const primary = project.roots.find(root => root.role === 'primary') || project.roots[0]

      // Renaming edits the title in place, so the name has one place in the UI
      // instead of a title plus a separate "name" form that can disagree with it.
      // The overflow menu holds rename and delete. Both used to sit inline or
      // behind a second disclosure, which made a project row read as a form.
      // One menu keeps per-row chrome to a single 24px glyph.
      const [menuOpen, setMenuOpen] = React.useState(false)
      // Viewport coordinates of the menu's top-right corner. Fixed positioning
      // ignores the card's `overflow: hidden`, which an absolute child cannot.
      const [menuAt, setMenuAt] = React.useState({ top: 0, right: 0 })
      const menuButtonRef = React.useRef(null)
      const menuPanelRef = React.useRef(null)
      // Close on any outside press. Capture phase so a click on another row's
      // menu closes this one before that row opens.
      React.useEffect(() => {
        if (!menuOpen) return undefined
        const onDown = (event) => {
          if (menuButtonRef.current?.contains(event.target) || menuPanelRef.current?.contains(event.target)) return
          setMenuOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
        // The panel is `fixed`, so it stays where it was measured while the page
        // scrolls underneath it. Closing on scroll is simpler and safer than
        // re-measuring every frame: a menu that drifts away from its row is worse
        // than one that closes.
        const onScroll = () => setMenuOpen(false)
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey)
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onScroll)
        return () => {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey)
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onScroll)
        }
      }, [menuOpen])

      const commitRename = () => {
        const next = name.trim()
        if (next === '') { setRenaming(false); return }
        if (next === project.name) { setRenaming(false); return }
        run(() => onRename(project.id, next), '已重命名')
          .then(saved => { if (saved) setRenaming(false) })
      }
      const cancelRename = () => {
        setName(project.name)
        setRenaming(false)
      }

      const containerReady = normalisePath(primary?.path) !== ''
      const workspaceState = useWorkspaces(workspaces)
      const workspaceReady = workspaceState.ready && findPrimaryWorkspace(workspaceState.items, primary?.path) !== undefined
      const canOpenSession = containerReady && workspaceReady
      const workspaceChecking = containerReady && Boolean(workspaces) && !workspaceState.ready
      const workspaceTone = workspaceReady ? undefined
        : workspaceChecking ? undefined : styles.readinessFailed
      let workspaceStatus = '对应工作区未就绪。请在侧栏新建工作区，选择第 ① 项中的根目录。核对通过后即可开启对话。'
      if (workspaceReady) workspaceStatus = '对应工作区已就绪'
      else if (!containerReady) workspaceStatus = '对应工作区待核对'
      else if (!workspaces) workspaceStatus = '对应工作区未就绪。工作区列表不可用。'
      else if (workspaceChecking) workspaceStatus = '正在检查对应工作区…'

      return h('div', { style: styles.node },
        h('dialog', {
          ref: deleteDialog,
          'aria-labelledby': deleteDialogTitle,
          'aria-describedby': deleteDialogDescription,
          onCancel: event => {
            if (busy) event.preventDefault()
            else setError('')
          },
          style: {
            boxSizing: 'border-box', width: '460px', maxWidth: 'calc(100% - 32px)', padding: '24px',
            border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '12px',
            background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
            boxShadow: '0 10px 28px rgb(0 0 0 / 15%)',
          },
        },
          h('strong', { id: deleteDialogTitle }, '删除项目「' + project.name + '」？'),
          h('div', { id: deleteDialogDescription, style: { display: 'grid', gap: '6px', margin: '12px 0 18px', lineHeight: 1.6 } },
            h('div', null, '① 删除此项目将清除项目插件为其保存的数据，且无法恢复。'),
            h('div', null, '② 由 DSH 管理的工作区、会话记录和本地文件均会保留。'),
          ),
          error !== '' ? h('div', { role: 'alert', style: styles.error }, error) : null,
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' } },
            h(Btn, { variant: 'ghost', disabled: busy, onClick: () => {
              deleteDialog.current.close()
              setError('')
            } }, '取消'),
            h('button', {
              type: 'button', disabled: busy,
              style: { ...styles.buttonGhost, color: 'var(--dsw-alias-state-error-primary)' },
              onClick: () => void run(() => onDelete(project.id), '已删除').then(deleted => {
                if (deleted) deleteDialog.current?.close()
              }),
            }, busy ? '删除中…' : '删除项目'),
          ),
        ),
        h('div', { style: styles.nodeRow },
          renaming
            ? h('input', {
                style: { ...styles.input, gridRow: 1, fontWeight: 600 },
                value: name,
                autoFocus: true,
                onChange: event => setName(event.target.value),
                onKeyDown: event => {
                  if (event.key === 'Enter') commitRename()
                  if (event.key === 'Escape') cancelRename()
                },
              })
            : h('span', {
                style: styles.nodeTitle,
                title: project.name,
              }, project.name),
          renaming
            ? h('span', { style: styles.renameActions },
                h(Btn, { disabled: busy || name.trim() === '', onClick: () => { commitRename() } }, '确定'),
                h(Btn, { variant: 'ghost', disabled: busy, onClick: () => { cancelRename() } }, '取消'),
              )
            : h('div', { style: styles.nodeActions },
              h('div', { style: styles.libraryActions },
                h('span', { 'aria-hidden': true, style: styles.libraryDivider }),
                h(Btn, {
                  variant: 'library',
                  style: styles.libraryAction,
                  disabled: busy,
                  title: '打开本项目的记忆库',
                  onClick: () => {
                    announceProject(project)
                    if (!selectPanel('project-memory')) {
                      setOpen(true)
                      setError('无法打开记忆库：当前窗口没有 layout 服务')
                    }
                  },
                }, h(RowIcon, { kind: 'memory' }), '记忆'),
                h(Btn, {
                  variant: 'library',
                  style: styles.libraryAction,
                  disabled: busy,
                  title: '打开本项目的知识库',
                  onClick: () => {
                    announceProject(project)
                    if (!selectPanel('project-knowledge')) {
                      setOpen(true)
                      setError('无法打开知识库面板：当前窗口没有 layout 服务')
                    }
                  },
                }, h(RowIcon, { kind: 'knowledge' }), '知识'),
              ),
                h(Btn, {
                  variant: 'primary',
                  style: styles.startAction,
                  disabled: busy || !canOpenSession,
                  title: canOpenSession ? undefined : '项目容器和对应工作区均就绪后可开启对话',
                  onClick: async () => {
                    setBusy(true)
                    setError('')
                    setNotice('')
                    try {
                      const outcome = await openProjectSession(primary ? [primary.path] : [])
                      if (!outcome.ok) {
                        setOpen(true)
                        setError(outcome.reason ?? '无法开启对话')
                      } else {
                        setNotice('已在项目主根工作区开启对话' + (outcome.sessionId ? '：' + outcome.sessionId : ''))
                        await onRefresh()
                      }
                    } catch (cause) {
                      setOpen(true)
                      setError(cause instanceof Error ? cause.message : String(cause))
                    } finally {
                      setBusy(false)
                    }
                  },
                }, '开启对话'),
                h('span', { style: styles.menuWrap },
                  h('button', {
                    type: 'button',
                    title: '更多操作',
                    'aria-label': '更多操作',
                    'aria-expanded': menuOpen,
                    className: 'dsh-project-row-action',
                    disabled: busy,
                    ref: menuButtonRef,
                    style: menuOpen ? { ...styles.menuButton, ...styles.menuButtonHover } : styles.menuButton,
                    onClick: (event) => {
                      event.stopPropagation()
                      // Measured on open, not on render: the card can be scrolled or
                      // resized between openings, and a stale rect would put the panel
                      // somewhere unrelated.
                      const button = menuButtonRef.current
                      if (button !== null) {
                        const rect = button.getBoundingClientRect()
                        setMenuAt({ top: rect.bottom + 4, right: window.innerWidth - rect.right })
                      }
                      setMenuOpen(value => !value)
                    },
                  }, h(RowIcon, { kind: 'more' })),
                  menuOpen ? h('div', {
                    ref: menuPanelRef,
                    style: { ...styles.menuPanel, top: menuAt.top + 'px', right: menuAt.right + 'px' },
                    onClick: event => event.stopPropagation(),
                  },
                    h('button', {
                      type: 'button',
                      style: styles.menuItem,
                      onMouseEnter: event => { event.currentTarget.style.background = 'var(--dsw-alias-bg-layer-2)' },
                      onMouseLeave: event => { event.currentTarget.style.background = 'transparent' },
                      onClick: () => {
                        setMenuOpen(false)
                        setName(project.name)
                        setRenaming(true)
                      },
                    }, '重命名'),
                    h('button', {
                      type: 'button',
                      style: { ...styles.menuItem, ...styles.menuItemDanger },
                      onMouseEnter: event => { event.currentTarget.style.background = 'var(--dsw-alias-bg-layer-2)' },
                      onMouseLeave: event => { event.currentTarget.style.background = 'transparent' },
                      onClick: () => {
                        setMenuOpen(false)
                        setError('')
                        deleteDialog.current.showModal()
                      },
                    }, '删除'),
                  ) : null,
                ),
              ),
        ),

        h('dialog', {
          ref: detailsDialog,
          className: 'dsh-project-details',
          'aria-labelledby': detailsTitle,
          style: styles.detailsDialog,
          onClose: event => { if (!event.currentTarget.open) setOpen(false) },
        },
          h('div', { style: styles.header },
            h('h2', { id: detailsTitle, style: { ...styles.title, overflowWrap: 'anywhere' } }, project.name),
            h('button', {
              type: 'button', 'aria-label': '关闭项目详情', title: '关闭',
              className: 'dsh-project-row-action', style: styles.menuButton,
              onClick: () => setOpen(false),
            }, '×'),
          ),
          ...project.roots.filter(root => root !== primary).map(root => h('div', { key: root.path, style: styles.factRow },
            h('span', { style: styles.factKey }, '附加根'),
            h('span', { style: styles.factValue }, root.path),
          )),

          h('div', {
            role: 'status',
            style: styles.projectReadiness,
          }, ...(canOpenSession
            ? [h('div', { key: 'ready' }, '项目已就绪')]
            : [
                h('div', { key: 'container', style: containerReady ? styles.readinessPassed : styles.readinessFailed },
                  containerReady
                    ? '① 项目容器已就绪（根目录：' + primary.path + '）'
                    : '① 项目容器未就绪。缺少主根目录。'),
                h('div', { key: 'workspace', style: workspaceTone }, '② ' + workspaceStatus),
              ]),
          ),
          error !== '' ? h('div', { role: 'alert', style: styles.error }, error) : null,
          notice !== '' ? h('div', { role: 'status', style: styles.notice }, notice) : null,
        ),
        !open && error !== '' ? h('div', { style: { ...styles.error, margin: '0 16px 12px' }, role: 'alert' }, error) : null,
        !open && notice !== '' ? h('div', { style: { ...styles.notice, margin: '0 16px 12px' }, role: 'status' }, notice) : null,
      )
    }

    /**
     * The project management page.
     *
     * Every capability arrives as a prop from the registration's `inject`
     * factory, which re-runs per render. Nothing here holds a Cordis context:
     * a component that owns the container subscribes on its own and outlives the
     * cleanup the container would otherwise perform. The `inject` factory closes
     * over the live activation context in the `apply` world instead, so a reload
     * still cannot leave a disposed context captured here.
     *
     * @param {object} props
     * @param {object} props.workspaces live workspace store, observed by the card
     * @param {Function} props.openProjectSession starts a conversation in a project
     * @param {Function} props.selectPanel switches the center column
     */
    function ProjectCheckResults({ result }) {
      const projects = result.projects ?? []
      const anomalies = projects.filter(project => project.status === 'issues')
      const incomplete = projects.some(project => project.status === 'unavailable')
      const hasError = Boolean(result.error) || anomalies.length > 0
      const renderIssues = project => h('ul', null, project.issues.map((issue, index) => h('li', { key: index }, issue)))

      return h('div', { role: 'status', style: styles.card },
        h('div', null,
          h('strong', null, '项目检查结果'),
          h('p', { style: styles.subtitle },
            '此检查仅核对项目登记与知识库存储是否有缺失、不一致或残留。工作区就绪状态见下方项目卡片，实际功能需另行验证。'),
        ),
        h('div', { style: styles.checkResultBox },
          result.error ? '未取得项目检查结果。'
            : projects.length === 0 ? '当前没有需要检查的项目。'
            : h('ul', { style: styles.checkResultList }, projects.map(project => h('li', { key: project.id },
                project.name + ' · ' + (project.status === 'ok'
                  ? '通过' : project.status === 'issues' ? '发现 ' + project.issueCount + ' 项异常' : '未完成'),
                project.status === 'unavailable' ? renderIssues(project) : null,
              ))),
        ),
        h('div', { style: hasError ? {
          ...styles.checkResultBox,
          borderColor: 'var(--dsw-alias-state-error-primary)',
          color: 'var(--dsw-alias-state-error-primary)',
        } : styles.checkResultBox },
          result.error ? result.error : null,
          anomalies.length > 0
            ? h(React.Fragment, null,
                h('strong', null, '检查到异常'),
                h('ul', { style: styles.checkResultList }, anomalies.map(project => h('li', { key: project.id },
                  project.name,
                  renderIssues(project),
                  project.issueCount > project.issues.length ? h('div', null, '仅列出前 20 项。') : null,
                ))),
                h('p', { style: { margin: '6px 0 0', color: 'var(--dsw-alias-label-primary)' } },
                  '可复制上方异常详情，交给有权访问本机 DSH 数据的代理协助排查。'),
              )
            : null,
          !result.error && result.checksUnregistered !== true
            ? h('div', null, '请重新加载 DSH 后检查未登记的项目存储。')
            : null,
          incomplete ? h('div', null, '部分项目检查未完成。') : null,
          !hasError && !incomplete && result.checksUnregistered === true ? '未检查到异常项目。' : null,
        ),
      )
    }

    function ProjectPanel({ workspaces, openProjectSession, selectPanel, announceProject }) {
      const [projects, setProjects] = React.useState(null)
      const [error, setError] = React.useState('')
      const [creating, setCreating] = React.useState(false)
      const [checking, setChecking] = React.useState(false)
      const [checkResult, setCheckResult] = React.useState(null)
      const latestRefresh = React.useRef(0)

      const check = async () => {
        setChecking(true)
        setCheckResult(null)
        try {
          const result = await call('check')
          if (!Array.isArray(result.projects)) throw new Error('项目服务没有返回检查结果')
          setCheckResult(result)
        } catch (cause) {
          setCheckResult({ error: cause instanceof Error ? cause.message : String(cause) })
        } finally {
          setChecking(false)
        }
      }

      const refresh = React.useCallback(async () => {
        const request = ++latestRefresh.current
        try {
          const data = await call('projects')
          if (request !== latestRefresh.current) return
          if (!Array.isArray(data.projects)) throw new Error('项目服务没有返回项目列表')
          setProjects(data.projects)
          setError('')
        } catch (cause) {
          if (request !== latestRefresh.current) return
          setError(cause instanceof Error ? cause.message : String(cause))
          setProjects(previous => previous ?? [])
        }
      }, [])

      React.useEffect(() => { refresh() }, [refresh])

      const create = async (input) => {
        await call('projects', input)
        setCreating(false)
        await refresh()
      }

      return h('div', { style: styles.page },
        h('style', null, `
          .dsh-project-details::backdrop { background: rgb(0 0 0 / 28%); }
          .dsh-project-row-action { background: transparent; }
          .dsh-project-row-action:hover:not(:disabled) {
            background: var(--dsw-alias-bg-layer-2);
          }
          .dsh-project-row-action:focus-visible {
            outline: 2px solid var(--dsw-alias-button-primary-fill);
            outline-offset: 2px;
          }
        `),
        h('div', { style: styles.header },
          h('div', null,
            h('h1', { style: styles.title }, '项目'),
            h('p', { style: styles.subtitle },
              '借助 DSH 工作区，把会话和项目指令组织成类似 Codex 的独立项目。'),
            h('p', { style: styles.subtitle },
              '项目知识库与常规知识库分开存储，项目记忆按项目沉淀决定与偏好。删除项目会清除它的知识库与记忆数据，保留会话、项目主根目录和其中的本地文件。'),
          ),
          h('div', { style: { display: 'flex', flexShrink: 0, gap: '8px' } },
            h(Btn, { onClick: check, disabled: checking }, checking ? '检查中…' : '检查项目'),
            h(Btn, { variant: 'primary', onClick: () => setCreating(value => !value) },
              creating ? '收起' : '新建项目'),
          ),
        ),
        error !== '' ? h('div', { style: styles.error }, error) : null,
        checkResult === null ? null : h(ProjectCheckResults, { result: checkResult }),
        creating ? h(CreateForm, { onCreate: create, onCancel: () => setCreating(false) }) : null,
        projects === null
          ? h('div', { style: styles.empty }, '加载中…')
          : projects.length === 0
            ? h('div', { style: styles.empty }, '还没有项目。点「新建项目」开始。')
            : h('div', { style: styles.projectGrid }, projects.map(project => h(ProjectCard, {
                key: project.id,
                project,
                // The card reads the workspace list and drives the workspace
                // service through these, never through a context handle.
                workspaces,
                openProjectSession,
                selectPanel,
                announceProject,
                onRefresh: refresh,
                onRename: (id, value) => call('rename', { projectId: id, name: value }),
                onDelete: (id) => call('delete', { projectId: id }),
              }))),
      )
    }

    function RowIcon({ kind }) {
      const edge = kind === 'more' ? 16 : 17.6
      const paths = kind === 'memory'
        ? ['M12 5.5a3 3 0 0 0-5.8-1A3.5 3.5 0 0 0 3.5 8a3.5 3.5 0 0 0-.2 6 3.6 3.6 0 0 0 3.8 4.4A2.5 2.5 0 0 0 12 18V5.5Z', 'M12 5.5a3 3 0 0 1 5.8-1A3.5 3.5 0 0 1 20.5 8a3.5 3.5 0 0 1 .2 6 3.6 3.6 0 0 1-3.8 4.4A2.5 2.5 0 0 1 12 18', 'M6.2 4.5A3 3 0 0 0 8 8m-4.7 6a3 3 0 0 1 4.1 0m10.4-9.5A3 3 0 0 1 16 8m4.7 6a3 3 0 0 0-4.1 0']
        : kind === 'knowledge'
          ? ['M12 6.5C9 4.5 6 4 3 5v13c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5V5c-3-1-6-.5-9 1.5Zm0 0v13']
          : kind === 'instructions'
            ? ['M4 6h7m4 0h5M4 12h2m4 0h10M4 18h9m4 0h3', 'M15 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-5 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm7 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z']
            : ['M12 5h.01M12 12h.01M12 19h.01']
      return h('svg', {
        width: edge, height: edge, viewBox: '0 0 24 24',
        fill: 'none', stroke: 'currentColor', strokeWidth: kind === 'more' ? 2.6 : 1.6,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        style: { flexShrink: 0 },
      }, paths.map(d => h('path', { key: d, d })))
    }

    /** Sidebar row icon. */
    function ProjectIcon({ size }) {
      const edge = typeof size === 'number' ? size : 16
      return h('svg', {
        viewBox: '0 0 24 24',
        width: edge,
        height: edge,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block' },
      },
        h('path', { d: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h7A1.5 1.5 0 0 1 19 10v7.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 3 17.5z' }),
        h('path', { d: 'M7.5 13.5h7' }),
        h('path', { d: 'M11 10.5v6' }),
      )
    }

    /** Sidebar row: a panel entry that renders its own icon.
     * The shell's `sidebar.panel.icon` factory renders whichever entry is
     * selected by id out of this same list, passing `{ size, active }` — so the
     * row component IS the icon component. Registering a separate icon factory
     * would be wrong: the factory reads from this list. */
    function ProjectRow(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h('span', {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          color: props?.active === true ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
        },
      }, h(ProjectIcon, { size }))
    }

    return {
      // `layout` is what lets one panel hand the view to another. The knowledge
      // button needs it, and a service that is not declared here is simply
      // absent from `ctx.get()` — which is why the button used to report that
      // the window had no layout service.
      //
      // `projectView` is NOT declared here: this plugin *provides* it (see the
      // `ctx.provide` call in `apply`). Listing a service you provide yourself
      // makes the plugin wait for its own output — a self-cycle that never
      // resolves, so the row sits PENDING forever with no error to see.
      inject: ['slots', 'layout'],
      apply(ctx) {
        // ── projectView: the one value two client bundles must agree on ──────
        //
        // Which project the user last opened the knowledge panel for. The
        // project card writes it, the knowledge panel reads it, and the two live
        // in separately compiled bundles that cannot import each other.
        //
        // This is a *browser-side* service. It cannot be provided by
        // dsh-project-core, which runs in the host process: the Web Client is a
        // separate Cordis application (subsystems/web-client.zh.md), so a host
        // service is invisible to it. Declaring `projectView` in a client
        // plugin's `inject` therefore waits forever — which is exactly what
        // happens if this is moved back to the host half: both client plugins
        // report "pending (waiting for service: projectView)" and the sidebar
        // row never appears.
        //
        // It replaces `window.__DSH_KNOWLEDGE_PROJECT__`. The defensive-patterns
        // guide rejects that shape because a global has no owner: nothing scopes
        // it to a plugin, nothing clears it on unload, and two project cards
        // opened in turn overwrite each other with no record of which write is
        // current. A provided service dies with the plugin that provides it,
        // which is the right lifetime for "what the UI is showing".
        //
        // Not persisted, deliberately: after a restart the panel opens unscoped
        // (the machine-wide channel) rather than silently reopening against a
        // project the user did not pick this session.
        let currentView
        const viewListeners = new Set()
        const projectView = {
          /** @returns {{ id: string, name: string } | undefined} */
          get: () => currentView,
          /** @param {{ id: string, name: string } | undefined} view */
          set: (view) => {
            if (currentView?.id === view?.id && currentView?.name === view?.name) return
            currentView = view
            for (const listener of viewListeners) listener()
          },
          /** @param {() => void} listener */
          subscribe: (listener) => {
            viewListeners.add(listener)
            return () => { viewListeners.delete(listener) }
          },
        }
        if (typeof ctx.provide === 'function') ctx.provide('projectView', projectView)

        // `slots.inject` takes the SLOT'S FULL NAME, and the registration is
        // scoped to that owner's declaration lifetime so it re-runs when the
        // owner remounts. Injecting the parent (`sidebar`) is not the same thing
        // and silently registers nothing.
        //
        // `sidebar.panellist` is a *list* slot. The sidebar builds each row from
        // the entry's options — `id`, `order`, `label` — and renders its glyph by
        // asking the `sidebar.panel.icon` factory for that same id, so the
        // registered component IS the icon and must draw itself for
        // `{ size, active }`. `label` is a function so it can follow a locale
        // change without re-registering.
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'projects',
          order: 10,
          label: () => '项目',
        }, ProjectRow)), 'project-ui:panelRow')

        ctx.effect(() => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: '@local/dsh-project',
          children: {
            'project.settings': { kind: 'list', scope: 'root' },
          },
        }, ({ view, renderSlot }) => view === 'summary' ? null : h(React.Fragment, null,
          h(ProjectModelSettings, { styles, directoryActions: createDirectoryActions(() => ({
            nativePicker: globalThis.__DSH_DIRECTORY_PICKER__,
            uiWorkspace: ctx.get?.('uiWorkspace'), remote: { session: ctx.get?.('remote.session') },
            workspaces: ctx.get?.('workspaces'),
          })) }),
          renderSlot('project.settings', {}),
        ))), 'project-ui:settings')

        // Matching main panel. `main` is a *keyed* slot owned by the layout: its
        // register option is `key` (required), not `id`, and the layout
        // dispatches whichever key the selected sidebar entry names. Registering
        // an occupied key would replace that occupant, so this uses the panel id
        // `projects`, which no official panel claims.
        //
        // The activation context is NOT handed to the component. `slots.register`
        // has its own `inject` factory for exactly this: it runs in the `apply`
        // world, can close over the injected Cordis services, and returns only the
        // data and callbacks the component needs. Passing `ctx` into React props is
        // what the component rules forbid — a component that holds the container
        // subscribes on its own and binds itself to one service implementation.
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'projects',
          inject: () => ({
            // The workspace store is the one thing the panel must observe live:
            // a project can only start a conversation once its primary root is a
            // workspace, and that list changes while the panel is open.
            workspaces: ctx.get?.('uiWorkspace')?.workspaces?.list,
            openProjectSession: (rootPaths) => openProjectSession(ctx, rootPaths),
            selectPanel: (key) => selectPanel(ctx, key),
            // The knowledge button has to hand the clicked project to the
            // knowledge bundle. That bundle is compiled separately and registers
            // its components into its own slots, so the value cannot travel as a
            // React prop from here — the two halves meet through the
            // `projectView` service that dsh-project-core provides.
            //
            // The service is resolved in this factory, which runs in the `apply`
            // world, rather than inside the component. A component that received
            // `ctx` would subscribe on its own and bind itself to one service
            // instance, which the component rules forbid. The factory runs once
            // per registration and closes over the resolved service.
            announceProject: (project) => projectView.set({ id: project.id, name: project.name }),
          }),
        }, ProjectPanel)), 'project-ui:mainPanel')

      },
    }
}
