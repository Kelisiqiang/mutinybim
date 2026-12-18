import { Building, Columns3, DoorOpen, Fence, Footprints, Frame, Grid3x3, House, Layers, Minus, PanelTop, RectangleHorizontal, Ruler, Square, SquareDashed, Triangle } from 'lucide-react'
import type { ComponentType } from 'react'
import type { RibbonCommand, RibbonGroup, RibbonTab } from '../ribbon/types'
import { tradeTab } from '../ribbon/trade-tab'
import { BUILD_TOOLS, DATUM_TOOLS, type ArchitectureTool, type ArchitectureToolId } from './tools/catalog'

/** What the Architecture tab reads from its workflow: the armed tool, how to arm one, and why it can't. */
export interface ArchitectureRibbon {
  readonly tool: ArchitectureToolId | null
  readonly setTool: (id: ArchitectureToolId | null) => void
  /** Why nothing can be drawn (editing off, no plan open); null when it can. */
  readonly blocked: string | null
  /** Open the type dialog for the selection; null when nothing typed is selected. */
  readonly editType: (() => void) | null
  /** Why Edit type… can't open now (it needs no plan); absent: the tools' reason. */
  readonly editTypeWhy?: string | null
  /** Add a level (the Level tool); null when it can't open now. */
  readonly addLevel: (() => void) | null
  /** Why the Level tool can't open (it needs no plan); absent: the tools' reason. */
  readonly levelWhy?: string | null
}

/**
 * The Level tool from what the surface offers: it opens the surface's Add
 * level dialog, needs no open plan, and says why when editing is off, a
 * sheet is in front or the surface has no level dialog.
 */
export function levelButton(s: { readonly editBlocked: string | null; readonly modelToolsOff: boolean; readonly requestLevel?: () => void }): Pick<ArchitectureRibbon, 'addLevel' | 'levelWhy'> {
  const why = s.editBlocked ?? (s.modelToolsOff ? '请从平面图或 3D 视图中添加楼层：在“视图和图纸”面板中打开一个' : s.requestLevel ? null : '请从本面板的“模型 › 楼层”添加楼层')
  return { addLevel: why === null && s.requestLevel ? s.requestLevel : null, levelWhy: why }
}

const ICONS: Readonly<Record<ArchitectureToolId, ComponentType>> = {
  level: Layers,
  grid: Grid3x3,
  reference_plane: Minus,
  wall: RectangleHorizontal,
  wall_rectangle: Frame,
  door: DoorOpen,
  window: PanelTop,
  floor: Square,
  room: House,
  opening: SquareDashed,
  ceiling: Building,
  roof: Triangle,
  column: Columns3,
  stair: Footprints,
  railing: Fence,
}

function toolCommand(r: ArchitectureRibbon, t: ArchitectureTool): RibbonCommand {
  if (t.mode === 'dialog') {
    return { id: `architecture.${t.id}`, label: t.label, icon: ICONS[t.id], description: t.description, disabledReason: r.addLevel ? null : (r.levelWhy ?? r.blocked ?? '请从本面板的“模型 › 楼层”添加楼层'), ...(r.addLevel ? { run: r.addLevel } : {}), testId: `architecture-${t.id}` }
  }
  return {
    id: `architecture.${t.id}`,
    label: t.label,
    icon: ICONS[t.id],
    description: t.description,
    ...(t.shortcut ? { shortcut: t.shortcut } : {}),
    disabledReason: r.blocked,
    pressed: r.tool === t.id,
    run: () => r.setTool(r.tool === t.id ? null : t.id),
    testId: `architecture-${t.id}`,
  }
}

function architectureTab(r: ArchitectureRibbon, select: RibbonGroup): RibbonTab {
  const datums: RibbonGroup = { id: 'architecture.datums', label: '基准', commands: DATUM_TOOLS.map((t) => toolCommand(r, t)) }
  // Nine tools: the ribbon shows the first four and folds the rest under More.
  const build: RibbonGroup = { id: 'architecture.build', label: '构建', commands: BUILD_TOOLS.map((t) => toolCommand(r, t)) }
  const types: RibbonGroup = {
    id: 'architecture.types',
    label: '类型',
    commands: [{ id: 'architecture.edit_type', label: '编辑类型…', icon: Ruler, description: '更改所选构件的类型：图层、厚度、等级', disabledReason: r.editType ? null : (r.editTypeWhy ?? r.blocked ?? '请选择一个带类型的墙、门或窗'), ...(r.editType ? { run: r.editType } : {}), testId: 'architecture-edit-type' }],
  }
  return tradeTab({ id: 'architecture', label: '建筑', select, create: [datums, build], design: types })
}

const NOTHING = (): void => {}

/** The tab while the workflow loads or can't run: every tool says why. */
export function waitingRibbon(reason: string): ArchitectureRibbon {
  return { tool: null, setTool: NOTHING, blocked: reason, editType: null, addLevel: null }
}

export const TABS = { architecture: architectureTab }
