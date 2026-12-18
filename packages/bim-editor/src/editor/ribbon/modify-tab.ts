import {
  AlignHorizontalJustifyCenter,
  ArrowRightLeft,
  CircleDot,
  ClipboardCopy,
  ClipboardPaste,
  CopyPlus,
  CornerDownRight,
  CornerRightUp,
  FlipHorizontal2,
  Grid3x3,
  ListEnd,
  MoreHorizontal,
  Move,
  Paintbrush,
  Pin,
  PinOff,
  RotateCw,
  Ruler,
  Scaling,
  Scissors,
  SeparatorVertical,
  Slash,
  SquareRoundCorner,
  Trash2,
  X,
} from 'lucide-react'
import type { RibbonCommand, RibbonGroup, RibbonTab } from './types'
import { MODIFY_LABEL, PICK_ELEMENT_OPS, type ModifyOpName } from '../views-sheets/draft/draft-defaults'
import type { BuildingModelRibbonContext } from '../building-model-ribbon'
import { TOOL_SHORTCUTS } from './tool-shortcuts'

/**
 * Modify: one set of edit verbs for model elements and drawn items. Each verb
 * works on what is selected where you are: drawn lines and notes on a sheet,
 * a detail view or a view's drawing; parts and runs in the model. A verb that
 * does not work on the model yet says so and says where it does work.
 *
 * The same Modify, Geometry and Edit groups sit on the Modify tab and on the
 * "Modify · Drawn items" tab that opens when drawn items are selected.
 */

const MODIFY_ICON: Record<ModifyOpName, RibbonCommand['icon']> = {
  move: Move,
  copy: CopyPlus,
  rotate: RotateCw,
  mirror: FlipHorizontal2,
  mirror_pick: FlipHorizontal2,
  scale: Scaling,
  array: Grid3x3,
  polar_array: CircleDot,
  align: AlignHorizontalJustifyCenter,
  offset: ArrowRightLeft,
  trim_extend_corner: CornerRightUp,
  trim_extend_single: CornerDownRight,
  trim_extend_multiple: ListEnd,
  split: Scissors,
  split_gap: SeparatorVertical,
  fillet_arc: SquareRoundCorner,
  chamfer: Slash,
  match_type: Paintbrush,
  pin: Pin,
  unpin: PinOff,
}
const MODIFY_WHAT: Record<ModifyOpName, string> = {
  move: '将所选内容从基准点移到新位置',
  copy: '将所选内容从基准点复制到新位置',
  rotate: '绕一点按输入角度旋转所选内容',
  mirror: '沿所点击的直线翻转所选内容（或保留原物）',
  mirror_pick: '沿所点击的现有详图线翻转所选内容',
  scale: '绕一点放大或缩小所选内容',
  array: '成排复制：点击基准点和下一个的位置',
  polar_array: '绕中心复制',
  align: '将所选上的一点与一条线对齐',
  offset: '按输入距离（或两次点击）偏移出平行线、弧或圆；相接的链整体偏移。取消勾选复制即可移动原线',
  trim_extend_corner: '点击要保留部分上的两条线或弧：它们在尖角处相交',
  trim_extend_single: '点击边界，再点击要修剪或延伸到的线或弧',
  trim_extend_multiple: '点击边界，再逐条点击要修剪或延伸到的线或弧',
  split: '点击线或弧，在此处一分为二（或点两次，删除中间一段）',
  split_gap: '点击线或弧，切入一段输入长度的缺口',
  fillet_arc: '点击两条线：按输入半径的弧圆化其角，且线修剪至弧',
  chamfer: '点击两条线：按 D1 与 D2 距离倒角',
  match_type: '点击源对象，再点击目标对象以复制其线型、填充或构件',
  pin: '固定所选内容，使移动、修剪、分割和删除都不动它',
  unpin: '解除固定所选内容，使其可以再次修改',
}

/** Where the Modify verbs act right now. */
type Target = 'drawn' | 'model'

function target(ctx: BuildingModelRibbonContext): Target {
  if (!ctx.drawingOpen) return 'model'
  // On a sheet or a detail view only drawn items can be picked. On a plan's drawing, drawn items win when some are picked; otherwise the model tools swap to its live model.
  if ((ctx.draft?.selectedIds.length ?? 0) > 0 || !ctx.liveViewOnDrawing) return 'drawn'
  return 'model'
}

function drawnReason(ctx: BuildingModelRibbonContext, op: ModifyOpName): string | null {
  if (!ctx.draft) return '绘图编辑随图纸加载。打开图纸、详图视图、平面或剖面。'
  if (ctx.editBlocked) return ctx.editBlocked
  // Trim/Extend, Split and Fillet Arc start with nothing selected: you click the lines.
  if (PICK_ELEMENT_OPS.has(op)) return null
  const selected = ctx.draft.selectedIds.length
  if (selected === 0) return '先选择绘图对象（Shift+点击可多选）。'
  return null
}

/** Verbs that work on drawn items only today. */
function notOnModelYet(op: ModifyOpName): string {
  return `${MODIFY_LABEL[op]} 目前仅作用于绘制的线与注释。打开图纸、详图视图或平面的绘图并选中要修改的内容。构件和管路可从此处移动、旋转、分割、修剪/延伸和对齐。`
}

function draftOp(ctx: BuildingModelRibbonContext, op: ModifyOpName): RibbonCommand {
  const draft = ctx.draft
  const where = target(ctx)
  return {
    id: `draft-${op}`,
    label: MODIFY_LABEL[op],
    icon: MODIFY_ICON[op],
    description: MODIFY_WHAT[op],
    keywords: ['modify', 'edit', op.replace('_', ' ')],
    disabledReason: where === 'drawn' ? drawnReason(ctx, op) : notOnModelYet(op),
    pressed: draft?.pending?.kind === 'modify' && draft.pending.op === op,
    run: () => {
      if (!draft) return
      ctx.setDrawingTool('select')
      draft.setPending(draft.pending?.kind === 'modify' && draft.pending.op === op ? null : { kind: 'modify', op })
    },
    testId: `ribbon-draft-${op}`,
  }
}

function modelReason(ctx: BuildingModelRibbonContext): string | null {
  return ctx.editBlocked
}

function move(ctx: BuildingModelRibbonContext): RibbonCommand {
  if (target(ctx) === 'drawn') return draftOp(ctx, 'move')
  const group = ctx.selection?.kind === 'group' ? ctx.selection : null
  return {
    id: 'draft-move',
    label: '移动',
    icon: Move,
    description: group ? '按距离移动所选内容（相连的管路跟随；固定构件不动）' : '把构件拖到新位置（在图纸上：从基准点移到新位置）',
    shortcut: TOOL_SHORTCUTS.move,
    keywords: ['modify', 'drag', 'relocate'],
    disabledReason: modelReason(ctx) ?? (group && group.movable === 0 ? '此所选内容中没有可自主移动的项。' : null),
    pressed: ctx.tool === 'move',
    run: group ? ctx.moveSelected : () => ctx.chooseTool(ctx.tool === 'move' ? 'select' : 'move'),
    testId: 'ribbon-draft-move',
  }
}

function rotate(ctx: BuildingModelRibbonContext): RibbonCommand {
  if (target(ctx) === 'drawn') return draftOp(ctx, 'rotate')
  const part = ctx.selection?.kind === 'part'
  return {
    id: 'draft-rotate',
    label: '旋转',
    icon: RotateCw,
    description: '将所选构件顺时针旋转四分之一圈（输入角度适用于绘制的线与注释）',
    keywords: ['modify', 'turn', 'spin'],
    disabledReason: modelReason(ctx) ?? (part ? null : '选择构件后即可旋转四分之一圈。输入角度适用于绘制的线与注释。'),
    run: () => ctx.rotateSelected(90),
    testId: 'ribbon-draft-rotate',
  }
}

function split(ctx: BuildingModelRibbonContext): RibbonCommand {
  if (target(ctx) === 'drawn') {
    const face = draftOp(ctx, 'split')
    return { ...face, id: 'modify-split', split: true, children: [face, draftOp(ctx, 'split_gap')], testId: 'ribbon-modify-split' }
  }
  const sel = ctx.selection
  const straightRun = target(ctx) === 'model' && sel?.kind === 'run' && !sel.fitting
  return {
    id: 'modify-split',
    label: '分割',
    icon: Scissors,
    description: '沿所选风管或管路点击，在此处分割',
    shortcut: TOOL_SHORTCUTS.split,
    keywords: ['cut', 'break', 'divide'],
    pressed: ctx.tool === 'split',
    disabledReason: modelReason(ctx) ?? (straightRun ? null : '选择一段直风管或直管路，再点击分割位置。绘制的线可在图纸或详图视图上分割。'),
    run: ctx.splitSelected,
    testId: 'ribbon-modify-split',
  }
}

function deleteCommand(ctx: BuildingModelRibbonContext): RibbonCommand {
  if (target(ctx) === 'drawn') {
    const n = ctx.draft?.selectedIds.length ?? 0
    return {
      id: 'modify-delete',
      label: '删除',
      icon: Trash2,
      description: `删除${n === 1 ? '所选绘图对象' : `所选 ${n} 个绘图对象`}（撤销可恢复）`,
      shortcut: 'Del',
      keywords: ['remove', 'erase'],
      disabledReason: ctx.editBlocked ?? (n > 0 ? null : '选择绘图对象以删除。'),
      run: () => ctx.draft?.sendRequest('delete'),
      testId: 'ribbon-modify-delete',
    }
  }
  return {
    id: 'modify-delete',
    label: '删除…',
    icon: Trash2,
    description: '删除所选内容（先确认；撤销可恢复）',
    shortcut: 'Del',
    keywords: ['remove', 'erase'],
    disabledReason: modelReason(ctx) ?? (ctx.selection ? null : '选择要删除的内容。'),
    run: ctx.deleteSelected,
    testId: 'ribbon-modify-delete',
  }
}

function measure(ctx: BuildingModelRibbonContext, reason: string | null): RibbonCommand {
  return {
    id: 'measure',
    label: '测量',
    icon: Ruler,
    description: '点击两点以测量其间距离',
    shortcut: TOOL_SHORTCUTS.measure,
    keywords: ['distance', 'tape'],
    pressed: ctx.tool === 'measure',
    disabledReason: reason,
    run: () => ctx.chooseTool(ctx.tool === 'measure' ? 'select' : 'measure'),
    testId: 'ribbon-measure',
  }
}

/** Trim/Extend ▾: the face runs Trim/Extend to Corner (TR); the arrow lists Single and Multiple. */
function trimExtend(ctx: BuildingModelRibbonContext): RibbonCommand {
  if (target(ctx) === 'drawn') {
    const face = { ...draftOp(ctx, 'trim_extend_corner'), shortcut: TOOL_SHORTCUTS.trim_extend_corner }
    return { ...face, id: 'draft-trim-extend', split: true, children: [face, draftOp(ctx, 'trim_extend_single'), draftOp(ctx, 'trim_extend_multiple')], testId: 'ribbon-draft-trim-extend' }
  }
  const corner: RibbonCommand = {
    id: 'draft-trim_extend_corner',
    label: MODIFY_LABEL.trim_extend_corner,
    icon: MODIFY_ICON.trim_extend_corner,
    description: '点击两段风管或管路，修剪或延伸使其在干净的角弯头处相交（TR）',
    shortcut: TOOL_SHORTCUTS.trim_extend_corner,
    keywords: ['modify', 'edit', 'trim', 'extend', 'corner', 'tr', 'join', 'elbow'],
    disabledReason: modelReason(ctx),
    pressed: ctx.tool === 'trim_extend_corner',
    run: () => ctx.chooseTool(ctx.tool === 'trim_extend_corner' ? 'select' : 'trim_extend_corner'),
    testId: 'ribbon-draft-trim_extend_corner',
  }
  const single: RibbonCommand = {
    id: 'draft-trim_extend_single',
    label: MODIFY_LABEL.trim_extend_single,
    icon: MODIFY_ICON.trim_extend_single,
    description: '点击边界管路、墙或网格线，再点击要修剪或延伸到的风管或管路',
    keywords: ['modify', 'edit', 'trim', 'extend', 'single', 'boundary'],
    disabledReason: modelReason(ctx),
    pressed: ctx.tool === 'trim_extend_single',
    run: () => ctx.chooseTool(ctx.tool === 'trim_extend_single' ? 'select' : 'trim_extend_single'),
    testId: 'ribbon-draft-trim_extend_single',
  }
  return { ...corner, id: 'draft-trim-extend', split: true, children: [corner, single, draftOp(ctx, 'trim_extend_multiple')], testId: 'ribbon-draft-trim-extend' }
}

/** Align (AL): works on model runs/parts/walls (2-click reference → target) and on drawn items. */
function align(ctx: BuildingModelRibbonContext): RibbonCommand {
  if (target(ctx) === 'drawn') return { ...draftOp(ctx, 'align'), shortcut: TOOL_SHORTCUTS.align }
  return {
    id: 'draft-align',
    label: MODIFY_LABEL.align,
    icon: MODIFY_ICON.align,
    description: '点击参照管路、墙、网格或构件，再点击要对齐中心线的构件（AL）',
    shortcut: TOOL_SHORTCUTS.align,
    keywords: ['modify', 'edit', 'align', 'al', 'centerline', 'line up'],
    disabledReason: modelReason(ctx),
    pressed: ctx.tool === 'align',
    run: () => ctx.chooseTool(ctx.tool === 'align' ? 'select' : 'align'),
    testId: 'ribbon-draft-align',
  }
}

/** Pin ▾: Pin, and Unpin in the menu. */
function pinCommand(ctx: BuildingModelRibbonContext): RibbonCommand {
  const face = draftOp(ctx, 'pin')
  return { ...face, id: 'draft-pin-menu', split: true, children: [face, draftOp(ctx, 'unpin')], testId: 'ribbon-draft-pin-menu' }
}

/** Copy (Ctrl+C) and Paste (Ctrl+V) of placed parts, in Modify › More so the group keeps five faces. */
function clipboardCommands(ctx: BuildingModelRibbonContext): RibbonCommand[] {
  const c = ctx.clipboard
  if (!c) return []
  return [
    { id: 'clipboard-copy', label: '复制构件', icon: ClipboardCopy, description: '记住所选的设备、洁具和设备，以便粘贴到其他位置', shortcut: '⌘C', keywords: ['copy', 'clipboard', 'duplicate'], disabledReason: c.copyBlocked, run: c.copy, testId: 'ribbon-clipboard-copy' },
    { id: 'clipboard-paste', label: '粘贴构件', icon: ClipboardPaste, description: '把复制内容放在指针下：一次编辑、一次撤销，不接入回路、不带编号', shortcut: '⌘V', keywords: ['paste', 'clipboard'], disabledReason: c.pasteBlocked, run: c.paste, testId: 'ribbon-clipboard-paste' },
  ]
}

/** The Modify, Geometry and Edit groups (shared by the Modify tab and the drawn-items tab). `modelToolReason` is why model tools are off here, if they are. */
export function modifyGroups(ctx: BuildingModelRibbonContext, modelToolReason: string | null): RibbonGroup[] {
  return [
    {
      id: 'modify',
      label: '修改',
      shared: true,
      commands: [
        move(ctx),
        draftOp(ctx, 'copy'),
        rotate(ctx),
        draftOp(ctx, 'mirror'),
        {
          id: 'draft-modify-more',
          label: '更多',
          icon: MoreHorizontal,
          description: ctx.clipboard ? '复制粘贴构件、镜像、倒角、缩放、对齐、匹配线型和阵列' : '镜像、倒角、缩放、对齐、匹配线型和阵列',
          children: [...clipboardCommands(ctx), draftOp(ctx, 'mirror_pick'), draftOp(ctx, 'chamfer'), draftOp(ctx, 'match_type'), draftOp(ctx, 'scale'), align(ctx), draftOp(ctx, 'array'), draftOp(ctx, 'polar_array')],
          testId: 'ribbon-draft-modify-more',
        },
      ],
    },
    { id: 'geometry', label: '几何', shared: true, commands: [draftOp(ctx, 'offset'), trimExtend(ctx), split(ctx), draftOp(ctx, 'fillet_arc')] },
    { id: 'edit', label: '编辑', shared: true, commands: [deleteCommand(ctx), pinCommand(ctx), measure(ctx, modelToolReason)] },
  ]
}

export function modifyTab(ctx: BuildingModelRibbonContext, leading: RibbonGroup, modelToolReason: string | null): RibbonTab {
  return { id: 'modify', label: '修改', groups: [leading, ...modifyGroups(ctx, modelToolReason)] }
}

/** "Modify · Drawn items": opens while drawn lines, notes or symbols are selected on the open drawing. */
export function drawnItemsTab(ctx: BuildingModelRibbonContext, leading: RibbonGroup, modelToolReason: string | null): RibbonTab | null {
  const n = ctx.draft?.selectedIds.length ?? 0
  if (!ctx.drawingOpen || n === 0) return null
  return {
    id: 'drawn-items',
    label: '修改 · 绘图对象',
    contextual: true,
    groups: [
      leading,
      ...modifyGroups(ctx, modelToolReason),
      { id: 'drawn-done', label: n === 1 ? '1 个绘图对象' : `${n} 个绘图对象`, commands: [{ id: 'deselect-drawn', label: '取消选择', icon: X, description: '清除选择', shortcut: 'Esc', run: () => ctx.draft?.sendRequest('deselect'), testId: 'ribbon-deselect-drawn' }] },
    ],
  }
}
