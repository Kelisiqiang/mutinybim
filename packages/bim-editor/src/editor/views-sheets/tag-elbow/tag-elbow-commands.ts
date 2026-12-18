import { isPointInsideHostArea, paperMapping, planTagSpread, tagHasLeader, tagTarget, type Command, type DrawingItem, type ModelState, type Vec2, type ViewElement } from '@permitzip/bim-kernel'

/**
 * Tag elbow leaders on drawings (ROADMAP U9), as the commands the canvas
 * sends. Pure: the canvas owns the pointer and the selection. Every move of a
 * tag head, bend of a grip and Spread tags is the ordinary drawing-item
 * update, so Undo and the agent see the same edits.
 */

/** Further than this from its element (paper mm), a dragged tag gets a leader with an elbow. */
export const TAG_AWAY_MM = 6

export interface TagCommand {
  readonly command: Command
  /** The undo label, lower case ("move the tag"). */
  readonly label: string
}

function paperDistance(view: ViewElement, a: Vec2, b: Vec2): number {
  const { toPaper } = paperMapping(view)
  const p = toPaper(a)
  const q = toPaper(b)
  return Math.hypot(p.x - q.x, p.y - q.y)
}

/**
 * A tag's head dropped at `head` (stored model mm). Dragged away from its
 * element, a tag gets a leader with an elbow (its hand elbow is kept, else
 * "auto"); near it, it just moves. A non-tag item just moves.
 */
export function tagMoveCommand(model: ModelState, view: ViewElement | null, item: DrawingItem, head: Vec2): TagCommand {
  const plain: TagCommand = { command: { type: 'update_drawing_item', itemId: item.id, points: [head] }, label: item.tag ? '移动标签' : '移动它' }
  const tag = item.tag
  if (!tag || !view) return plain
  // Rooms and spaces: auto-attach an elbow leader when dragged outside the room/space outline (plan or section),
  // and cleanly remove the leader when dragged back inside.
  const insideArea = isPointInsideHostArea(model, tag.elementId, head, view)
  if (insideArea !== null) {
    if (!insideArea) {
      if (tagHasLeader(model, tag) && tag.elbow !== undefined) return plain
      return {
        command: { type: 'update_drawing_item', itemId: item.id, points: [head], tag: { ...tag, leader: true, elbow: tag.elbow ?? 'auto' } },
        label: '把房间标签移到肘形引线外',
      }
    }
    if (tag.leader || tag.elbow !== undefined) {
      const { elbow: _dropElbow, ...rest } = tag
      return {
        command: { type: 'update_drawing_item', itemId: item.id, points: [head], tag: { ...rest, leader: false } },
        label: '把房间标签移回区域内',
      }
    }
    return plain
  }
  const target = tagTarget(model, view, tag)
  if (!target || paperDistance(view, head, target) <= TAG_AWAY_MM) return plain
  if (tagHasLeader(model, tag) && tag.elbow !== undefined) return plain
  return { command: { type: 'update_drawing_item', itemId: item.id, points: [head], tag: { ...tag, leader: true, elbow: tag.elbow ?? 'auto' } }, label: '把标签移到肘形引线外' }
}

/** The elbow grip dropped at `elbow` (stored model mm): a hand elbow, which always wins over Spread tags. */
export function elbowGripCommand(item: DrawingItem, elbow: Vec2): TagCommand | null {
  if (!item.tag) return null
  return { command: { type: 'update_drawing_item', itemId: item.id, tag: { ...item.tag, elbow } }, label: '弯折引线' }
}

/** The leader attachment dot dragged along its hosted pipe segment (`anchorT`) or element rim (`anchorPoint`), maintaining smart 90° orthogonal legs. */
export function leaderAnchorCommand(item: DrawingItem, anchor: { readonly anchorT?: number; readonly anchorPoint?: Vec2 }): TagCommand | null {
  if (!item.tag) return null
  const { anchorT: _oldT, anchorPoint: _oldPt, ...rest } = item.tag
  const nextAnchor =
    anchor.anchorT !== undefined
      ? { anchorT: Math.round(Math.max(0.02, Math.min(0.98, anchor.anchorT)) * 1000) / 1000 }
      : anchor.anchorPoint
        ? { anchorPoint: { x: Math.round(anchor.anchorPoint.x), y: Math.round(anchor.anchorPoint.y) } }
        : {}
  return {
    command: {
      type: 'update_drawing_item',
      itemId: item.id,
      tag: { ...rest, leader: true, elbow: 'auto', ...nextAnchor },
    },
    label: '移动引线附着点',
  }
}

/** Right-click › Straighten leader: back to the automatic elbow. Null when there is no hand elbow to take off. */
export function straightenLeaderCommand(item: DrawingItem): TagCommand | null {
  if (!item.tag || item.tag.elbow === undefined || item.tag.elbow === 'auto') return null
  return { command: { type: 'update_drawing_item', itemId: item.id, tag: { ...item.tag, elbow: 'auto' } }, label: '拉直引线' }
}

export function straightenBlocked(item: DrawingItem | null, editBlocked: string | null): string | null {
  if (editBlocked) return editBlocked
  if (!item?.tag) return '先选择标签。'
  if (item.tag.elbow === undefined || item.tag.elbow === 'auto') return '其引线没有手动布置的弯折可拉直。'
  return null
}

export function spreadBlocked(view: ViewElement | null, items: readonly DrawingItem[], selectedIds: readonly string[], editBlocked: string | null): string | null {
  if (editBlocked) return editBlocked
  if (!view || (view.viewType !== 'floor_plan' && view.viewType !== 'ceiling_plan' && view.viewType !== 'section')) return '标签在平面和剖面中展开。打开一个，或在图纸上打开该视图。'
  const chosen = new Set(selectedIds)
  const tags = items.filter((i) => chosen.has(i.id) && i.tag && !i.deleted).length
  return tags < 2 ? '至少选择两个标签' : null
}

export interface SpreadTags {
  /** One `batch_documents` labelled "展开标签" (one undo); null when nothing moves. */
  readonly command: Command | null
  /** The toast: "展开 12 个标签", or "展开 10 个标签；2 个需手动：附近没有清晰位置". */
  readonly message: string
  /** Why chosen tags were left alone ("its elbow was placed by hand"), for the toast detail. */
  readonly detail: string | null
  /** Tags with no clear spot: select these so a person places them. */
  readonly needHand: readonly string[]
}

/** Spread the chosen tags clear of each other, of notes, dimensions and leaders (the kernel's `planTagSpread`). */
export function planSpreadTags(model: ModelState, viewId: string, selectedIds: readonly string[]): SpreadTags {
  const plan = planTagSpread(model, viewId, selectedIds)
  const needHand = plan.updates.filter((u) => !u.clear).map((u) => u.itemId)
  const placed = plan.updates.length - needHand.length
  const tags = (n: number) => `${n} tag${n === 1 ? '' : 's'}`
  const message =
    plan.updates.length === 0
      ? '无需展开：所有所选标签保持原位'
      : needHand.length === 0
        ? `展开 ${tags(placed)}`
        : `展开 ${tags(placed)}；${needHand.length} 个需手动：${needHand.length === 1 ? '其附近' : '它们附近'}没有清晰位置`
  const reasons = [...new Set(plan.kept.map((k) => k.reason))]
  const detail = plan.kept.length > 0 ? `保留 ${plan.kept.length} 个保持${plan.kept.length === 1 ? '其原样' : '原样'}：${reasons.join('；')}` : null
  const command: Command | null =
    plan.updates.length > 0 ? { type: 'batch_documents', label: '展开标签', commands: plan.updates.map((u) => ({ type: 'update_drawing_item' as const, itemId: u.itemId, points: [u.at], tag: u.tag })) } : null
  return { command, message, detail, needHand }
}
