/** Keep the sidebar's existing sort within each sibling group. */
export function orderSessionTree(sessions) {
  const ids = new Set(sessions.map(session => session.id))
  const children = new Map()
  for (const session of sessions) {
    if (ids.has(session.parentId) && session.id !== session.parentId) {
      if (!children.has(session.parentId)) children.set(session.parentId, [])
      children.get(session.parentId).push(session)
    }
  }
  const visible = []
  const added = new Set()
  function append(session, depth, continuing = [], hasNextSibling = false) {
    if (added.has(session.id)) return
    added.add(session.id)
    const siblings = children.get(session.id) ?? []
    visible.push({ ...session, depth, continuing, hasNextSibling, hasChildren: siblings.length > 0 })
    const nextContinuing = hasNextSibling ? [...continuing, depth] : continuing
    siblings.forEach((child, index) => append(child, depth + 1, nextContinuing, index < siblings.length - 1))
  }
  for (const session of sessions) if (!ids.has(session.parentId)) append(session, 0)
  for (const session of sessions) append(session, 0)
  return visible
}
