export type BuildingModelTool =
  | 'select'
  | 'place'
  | 'route'
  | 'move'
  | 'measure'
  | 'box'
  | 'split'
  | 'trim_extend_corner'
  | 'trim_extend_single'
  | 'align'

/** Single-key and two-key chord shortcuts for the model tools (shown in tooltips; the surface handles the keys). */
export const TOOL_SHORTCUTS: Readonly<Record<BuildingModelTool, string>> = {
  select: 'Esc',
  place: 'P',
  route: 'D',
  move: 'M',
  measure: 'T',
  box: 'B',
  split: 'S',
  trim_extend_corner: 'TR',
  trim_extend_single: '',
  align: 'AL',
}

/** Keyboard shortcuts reference entry for model tools and two-key chords. */
export interface ToolShortcutEntry {
  readonly id: string
  readonly label: string
  readonly shortcut: string
  readonly description: string
}

/** Keyboard shortcuts reference for the Building Model editor. */
export const KEYBOARD_SHORTCUT_REFERENCE: readonly ToolShortcutEntry[] = [
  { id: 'select', label: '选择', shortcut: TOOL_SHORTCUTS.select, description: '取消当前工具或清除选择' },
  { id: 'place', label: '放置构件', shortcut: TOOL_SHORTCUTS.place, description: '放置设备、洁具或装置' },
  { id: 'route', label: '布管', shortcut: TOOL_SHORTCUTS.route, description: '敷设风管或管路' },
  { id: 'move', label: '移动', shortcut: TOOL_SHORTCUTS.move, description: '移动所选构件' },
  { id: 'measure', label: '测量', shortcut: TOOL_SHORTCUTS.measure, description: '测量两点间距离' },
  { id: 'box', label: '框选', shortcut: TOOL_SHORTCUTS.box, description: '拖出窗选或交叉选框' },
  { id: 'split', label: '分割', shortcut: TOOL_SHORTCUTS.split, description: '分割一段直风管或直管路' },
  { id: 'trim_extend_corner', label: '修剪/延伸到角', shortcut: TOOL_SHORTCUTS.trim_extend_corner, description: '点击两段风管或管路，修剪或延伸使它们在角处相交' },
  { id: 'align', label: '对齐', shortcut: TOOL_SHORTCUTS.align, description: '点击参照管路、墙、网格或构件，再点击要对齐的构件' },
  { id: 'create_similar', label: '创建相似', shortcut: 'CS', description: '继续布管或放置一个与所选构件相同的构件' },
  { id: 'copy', label: '复制', shortcut: 'CC', description: '复制所选构件' },
]
