import { BrickWall, ClipboardList, ListTodo, ScanSearch, SquareDashedMousePointer, SquareSplitHorizontal } from 'lucide-react'
import { addonTabsWith } from '../contributions/registry'
import type { EquipmentListTrade } from '../equipment-list/EquipmentListDialog'
import type { RibbonCommand, RibbonGroup, RibbonTab } from './types'

/**
 * "List first, draw second" (NEXT-BATCH): what exists before it is drawn.
 * One Plan group, right after Select, on the Model tab and every add-on tab
 * whose UI data names a `plan`, with the same three commands in the same
 * order on each, so a person who finds the Equipment list on one finds it in
 * the same spot on the next: Equipment list, Not placed yet, Spaces.
 */

export type PlanTrade = EquipmentListTrade

export interface RibbonPlan {
  readonly equipmentList: (trade: PlanTrade) => void
  /** Null when the list can be pasted; otherwise why not (the dialog itself shows read-only people why they can't add). */
  readonly equipmentListBlocked: string | null
  /** The Not placed yet panel; absent until it is wired. `counts` by tab id is data, so a memoised ribbon sees a count change. */
  readonly notPlacedYet?: { readonly open: (tabId: string) => void; readonly counts: Readonly<Record<string, number>>; readonly blocked: string | null }
  /** Spaces and zones; absent until it is wired. */
  readonly spaces?: {
    readonly open: () => void
    readonly blocked: string | null
    /** Room from walls (key tip R then W): hover a room on the plan, click to make it. */
    readonly roomFromWalls?: () => void
    /** Find rooms from walls (R then F): the rooms the walls close that have no space yet, to review. */
    readonly findFromWalls?: () => void
    /** Split space: a line across a room, then the dialog. */
    readonly split?: () => void
  }
  /** Open an add-on's left-rail section by its id (Model › Plan commands the add-ons bring); absent until it is wired. */
  readonly openRail?: { readonly open: (railId: string) => void; readonly blocked: string | null }
}

/** The Model tab's Plan group lists the equipment the Model tab places. */
const MODEL_PLAN: PlanTrade = 'mechanical'

/** Each tab with a Plan group and what it lists: Model, then the add-ons' tabs. */
function planTabs(): ReadonlyMap<string, PlanTrade> {
  // An add-on's `plan` names one of the equipment list's trades (its own UI data, checked by the add-on's tests).
  return new Map<string, PlanTrade>([['model', MODEL_PLAN], ...addonTabsWith('plan').map((t) => [t.id, t.value as PlanTrade] as const)])
}

/** The tabs whose Plan group carries Not placed yet, in ribbon order. */
export function planTabIds(): readonly string[] {
  return [...planTabs().keys()]
}

export function planCommands(tabId: string, trade: PlanTrade, p: RibbonPlan): RibbonCommand[] {
  const out: RibbonCommand[] = [
    {
      id: `${tabId}-equipment-list`,
      label: '设备清单',
      icon: ClipboardList,
      description: '粘贴供应商的设备或洁具清单（来自 PDF、电子表格或 CSV）：每行成为待放置设备并带上电气、燃气与给水量值，且在任何绘制之前',
      keywords: ['equipment schedule', 'kitchen schedule', 'paste', 'csv', 'vendor list', 'planned', 'import'],
      disabledReason: p.equipmentListBlocked,
      run: () => p.equipmentList(trade),
      testId: `ribbon-${tabId}-equipment-list`,
    },
  ]
  if (p.notPlacedYet) {
    const n = p.notPlacedYet
    const count = n.counts[tabId] ?? 0
    out.push({
      id: `${tabId}-not-placed-yet`,
      label: count > 0 ? `尚未放置 (${count})` : '尚未放置',
      icon: ListTodo,
      description: '已存在但尚未绘制的所有内容：服务图上的配电箱、屋顶机组、厨房设备。在当前视图中逐个放置',
      keywords: ['planned', 'unplaced', 'checklist', 'to place', 'place'],
      disabledReason: n.blocked,
      run: () => n.open(tabId),
      testId: `ribbon-${tabId}-not-placed-yet`,
    })
  }
  if (p.spaces) {
    out.push({
      id: `${tabId}-spaces`,
      label: '空间',
      icon: SquareDashedMousePointer,
      description: '你为之设计的房间与区域：由建筑师房间生成，或在 PDF/CAD 图纸上描摹，然后为其赋予面积荷载',
      keywords: ['space', 'zone', 'room', 'area load', 'trace', 'underlay', 'density'],
      disabledReason: p.spaces.blocked,
      run: p.spaces.open,
      testId: `ribbon-${tabId}-spaces`,
    })
    const sp = p.spaces
    if (sp.roomFromWalls)
      out.push({
        id: `${tabId}-room-from-walls`,
        label: '由墙体生成房间',
        icon: BrickWall,
        description: '悬停在房间墙体内可见房间及其面积，点击即生成一个跟随墙体的空间',
        shortcut: 'R W',
        keywords: ['room', 'space', 'walls', 'bounded', 'click inside', 'make room'],
        disabledReason: sp.blocked,
        run: sp.roomFromWalls,
        testId: `ribbon-${tabId}-room-from-walls`,
      })
    if (sp.findFromWalls)
      out.push({
        id: `${tabId}-find-rooms-from-walls`,
        label: '由墙体查找房间',
        icon: ScanSearch,
        description: '找出本平面图上墙体围合且尚无空间的房间；逐条接受或拒绝，保存前不写入',
        shortcut: 'R F',
        keywords: ['detect rooms', 'find rooms', 'walls', 'propose', 'spaces'],
        disabledReason: sp.blocked,
        run: sp.findFromWalls,
        testId: `ribbon-${tabId}-find-rooms-from-walls`,
      })
    if (sp.split)
      out.push({
        id: `${tabId}-split-space`,
        label: '拆分空间',
        icon: SquareSplitHorizontal,
        description: '从一面墙画线到对面墙穿过房间；房间保留名称与面积，并得到其下的子房间',
        keywords: ['split', 'sub-room', 'separation line', 'divide room', 'open office'],
        disabledReason: sp.blocked,
        run: sp.split,
        testId: `ribbon-${tabId}-split-space`,
      })
  }
  return out
}

/**
 * Put the Plan group right after Select on each trade tab. `added` by tab id:
 * commands the add-ons contribute after the shared three.
 */
export function withPlanGroups(tabs: readonly RibbonTab[], p: RibbonPlan | null | undefined, added: Readonly<Record<string, readonly RibbonCommand[]>> = {}): RibbonTab[] {
  if (!p) return [...tabs]
  const plans = planTabs()
  return tabs.map((tab) => {
    const trade = plans.get(tab.id)
    if (!trade) return tab
    const group: RibbonGroup = { id: `${tab.id}-plan`, label: '规划', commands: [...planCommands(tab.id, trade, p), ...(added[tab.id] ?? [])] }
    const at = tab.groups.findIndex((g) => g.id === 'select')
    const groups = [...tab.groups]
    groups.splice(at >= 0 ? at + 1 : 0, 0, group)
    return { ...tab, groups }
  })
}
