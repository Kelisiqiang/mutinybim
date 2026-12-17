import type { GroupVisibility, PhaseDisplay, PhaseStatus } from '@permitzip/bim-kernel'

/** Operator words for groups, phases and phase filters, shared by every organization control. */

export const GROUP_VISIBILITY_LABEL: Record<GroupVisibility, string> = {
  show: '显示',
  halftone: '半色调',
  hide: '隐藏',
}

export const PHASE_DISPLAY_LABEL: Record<PhaseDisplay, string> = {
  show: '显示',
  halftone: '半色调',
  dashed: '虚线',
  hide: '隐藏',
}

export const PHASE_STATUS_LABEL: Record<PhaseStatus, { readonly label: string; readonly hint: string }> = {
  new: { label: '新建', hint: '在视图显示的楼层中建造' },
  existing: { label: '既有', hint: '在较早的楼层中建造且仍然存在' },
  demolished: { label: '拆除', hint: '在视图显示的楼层中被移除' },
  temporary: { label: '临时', hint: '在视图显示的楼层中建造并移除' },
}

/** Where the organization lists live, as a path people can follow. */
export const MANAGE_PATH = '管理 › 分组与阶段'
