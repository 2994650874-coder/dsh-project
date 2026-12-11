import React from 'react'
import { installPanelMotion, AnimatedMemoryPanel } from './motion.js'
import { MemorySettingsPanel } from './settings.js'
import { FavoriteReplyAction } from './favorites.js'

const h = React.createElement

export default {
  inject: ['slots', 'layout'],
  apply(ctx) {
    installPanelMotion()
    ctx.effect(() => ctx.slots.inject('project.settings', () => ctx.slots.register({
      name: 'project.settings', id: 'memory', order: 20,
    }, MemorySettingsPanel)), 'project-memory:settings')
    ctx.effect(() => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
      name: 'conversation.chat.assistant-actions', id: 'project-favorite-reply', order: 30,
      inject: sessionId => ({ favoriteSessionId: sessionId }),
    }, props => h(FavoriteReplyAction, { key: props.favoriteSessionId + ':' + props.messageId,
      sessionId: props.favoriteSessionId, messageId: props.messageId }))), 'project-memory:favorite')
    /** Panel key of the project list, and the page a closed memory panel returns to. */
    const PROJECTS_PANEL_KEY = 'projects'
    const PANEL_KEY = 'project-memory'

    const closePanel = () => {
      try {
        const layout = ctx.get?.('layout')
        layout?.selectPanel?.(PROJECTS_PANEL_KEY)
      } catch {
        // ui-layout absent or the key is momentarily unregistered.
      }
    }

    // Read the project the card handed over, the same `projectView` the
    // knowledge panel uses (provided by dsh-project-ui's client half).
    const readProjectView = () => {
      try { return ctx.get?.('projectView') } catch { return undefined }
    }
    const snapshotProjectView = () => readProjectView()?.get?.()
    const subscribeProjectView = (listener) => readProjectView()?.subscribe?.(listener) ?? (() => {})

    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main',
      key: PANEL_KEY,
    }, function ProjectMemoryPage() {
      const project = React.useSyncExternalStore(subscribeProjectView, snapshotProjectView)
      return h(AnimatedMemoryPanel, {
        key: project?.id ?? '',
        projectId: project?.id ?? '',
        projectName: project?.name,
        onClose: closePanel,
        appearance: ctx.get?.('projectKnowledgeAppearance'),
      })
    })), 'project-memory:mainPanel')
  },
}
