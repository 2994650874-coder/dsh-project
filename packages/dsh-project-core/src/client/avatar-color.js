/** Palette for auto-colored base avatars (hash → color). */
const AVATAR_COLORS = [
  '#3b6ef6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#6366f1',
]

/** @param {string} name */
export function avatarColor(name) {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) | 0
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

