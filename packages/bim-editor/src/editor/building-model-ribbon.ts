import {
  BookOpenCheck,
  Calculator,
  Plug,
  LogOut,
  ShieldAlert,
  ChartLine,
  ImagePlus,
  Activity,
  ArrowUpDown,
  FlipVertical2,
  Axis3d,
  Compass,
  CopyPlus,
  MapPinned,
  Move3d,
  Navigation2,
  ArrowDown,
  ArrowUp,
  Check,
  CornerDownRight,
  Filter,
  Spline,
  SquareDashedMousePointer,
  SquareSplitHorizontal,
  Table2,
  Box,
  Copy,
  Focus,
  Expand,
  Crop,
  Eye,
  FileText,
  Frame,
  Gauge,
  Grid2x2,
  Group,
  History,
  Building2,
  Layers,
  Rows3,
  LayoutTemplate,
  Link2,
  Maximize,
  MousePointer2,
  Move,
  MoveHorizontal,
  PackagePlus,
  PenLine,
  PencilRuler,
  Pencil,
  Plus,
  Printer,
  KeyRound,
  LayoutGrid,
  ListOrdered,
  ClipboardList,
  Stamp,
  Redo2,
  RotateCcw,
  RotateCw,
  Route,
  Ruler,
  Scissors,
  Shapes,
  Sigma,
  Square,
  SquareDashed,
  Trash2,
  Undo2,
  X,
  FileBox,
  GitBranch,
  UserCheck,
  Users,
  FilePen,
  Sparkles,
} from 'lucide-react'
import { DRAFTING_VIEW_REASON } from '@permitzip/bim-kernel'
import type { RibbonCommand, RibbonGroup, RibbonTab } from './ribbon/types'
import type { AxisLock } from './route-axis'
import type { DrawingTool } from './views-sheets/DrawingCanvas'
import { annotateTab, type DetailShape } from './ribbon/annotate-tab'
import { drawnItemsTab, modifyTab } from './ribbon/modify-tab'
import { TOOL_SHORTCUTS, type BuildingModelTool } from './ribbon/tool-shortcuts'
import type { AddonAvailability, AddonId, AddonInput, TablePlacer } from './contributions/types'
import { addonTabAnalyzeCommands, addonTabPlanCommands, contributedCommands, contributedTabs } from './contributions/ribbon'
import { withScheduleGroups, type RibbonSchedules } from './ribbon/schedules-group'
import { withPlanGroups, type RibbonPlan } from './ribbon/plan-group'
import { isTradeTab, withTradeSectionCommands } from './ribbon/trade-tab'
import type { DraftController } from './views-sheets/draft/useDraftController'
import type { PanelRequest } from './views-sheets/ViewsSheetsPanel'
import { calculationCommand } from './calc-sheets/calc-ribbon'
import { riseStyleLabel, type RiseStyle } from './route-rise'
import { placeKeynoteList } from './views-sheets/keynotes'
import { ANGLE_SNAP_OPTIONS, SNAP_GRID_OPTIONS, angleSnapLabel, getAngleSnap, getSnapGridMm, setAngleSnap, setSnapGridMm, snapGridLabel, type AngleSnapMode } from './snap-grid'

export { TOOL_SHORTCUTS, type BuildingModelTool }

/** Switches the 3D view between perspective and orthographic (the same key as the numpad toggle in common 3D tools). */
export const PROJECTION_SHORTCUT = '5'

/** Categories box select keeps. */
export type BoxCategory = 'duct' | 'pipe' | 'parts'

/** The Route contextual tab's state and actions, while the Route tool is on. */
export interface RouteRibbon {
  readonly riseStyle: RiseStyle
  readonly setRiseStyle: (style: RiseStyle) => void
  /** Raise (positive) or drop the run at the current point, in feet. */
  readonly rise: (ft: number) => void
  readonly lock: AxisLock
  readonly setLock: (lock: Exclude<AxisLock, 'auto'>) => void
  readonly chooseElbow: () => void
  readonly chooseTakeoff: () => void
  readonly offsetArmed: boolean
  readonly armOffset: () => void
  readonly finish: () => void
  readonly cancel: () => void
  /** Why Finish can't be pressed (null when it can). */
  readonly finishBlocked: string | null
  /** Why a rise can't be added yet (null when it can). */
  readonly riseBlocked: string | null
}

/** What is selected in the model, as far as the ribbon's contextual tab cares. */
export type RibbonSelection =
  | { readonly kind: 'part'; readonly label: string }
  | { readonly kind: 'run'; readonly label: string; readonly domain: 'duct' | 'pipe'; readonly fitting?: boolean }
  | { readonly kind: 'branch'; readonly label: string }
  /** A run, branch or system picked with Tab, or a box selection. */
  | { readonly kind: 'group'; readonly label: string; readonly count: number; readonly runs: number; readonly movable: number }
  | null

export interface BuildingModelRibbonContext {
  readonly openManageMembers?: () => void
  readonly signOut?: () => void
  readonly tool: BuildingModelTool
  readonly chooseTool: (tool: BuildingModelTool) => void
  /** Null when editing is allowed; otherwise why not, in the operator's words. */
  readonly editBlocked: string | null
  /** A sheet or a view's printed drawing fills the canvas (the model tools don't apply). */
  readonly drawingOpen: 'sheet' | 'detail' | null
  /** The drawing is of a plan, section or 3D view: the model tools still work (they switch it to its live model). */
  readonly liveViewOnDrawing?: boolean
  /** Swap a plan, section or 3D view's drawing for its live model (what the model tools do before they start). */
  readonly showLiveModel: () => void
  readonly undoLabel: string | null
  readonly redoLabel: string | null
  readonly undo: () => void
  readonly redo: () => void
  readonly fit: () => void
  /** The free 3D model is open (the roof can come off). */
  readonly model3dOpen: boolean
  readonly roofOff: boolean
  readonly setRoofOff: (on: boolean) => void
  readonly showStats: boolean
  readonly setShowStats: (on: boolean) => void
  /** The 3D view's projection; null when no 3D view is in the canvas (plans, sheets, drawings). */
  readonly projection: { readonly value: 'perspective' | 'orthographic'; readonly toggle: () => void } | null
  readonly drawingTool: DrawingTool
  readonly drawingTools: readonly DrawingTool[]
  /** Tag every untagged duct, pipe, terminal, fixture and piece of equipment in the open plan or section; null elsewhere. */
  readonly tagAll: { readonly run: () => void; readonly disabledReason: string | null } | null
  /** Insert a reusable discipline general-notes block onto the open sheet or view. */
  readonly placeStandardNotes?: { readonly run: (setId: string) => void; readonly disabledReason: string | null } | null
  readonly setDrawingTool: (tool: DrawingTool) => void
  /** The shape Annotate › Detail line drew last (its face draws it again); line when unset. */
  readonly lastDetailShape?: DetailShape
  /** Draft settings shared with the drawing canvas (snaps, dimension kind, the modify operation waiting for clicks). */
  readonly draft?: DraftController
  readonly request: (r: PanelRequest) => void
  /** Model schedules on every discipline tab, and Manage › Library; absent: none (tests and read-only hosts). */
  readonly schedules?: RibbonSchedules | null
  /** Equipment list, Not placed yet and Spaces, right after Select on each trade tab (ribbon/plan-group.ts). */
  readonly plan?: RibbonPlan | null
  readonly sectionDrawing: boolean
  readonly toggleSection: () => void
  readonly planOpen: boolean
  readonly openModel: (mode: '3d' | 'plan') => void
  /** The open saved view's crop state; null when no saved view (with a crop) is open. */
  readonly crop: { readonly on: boolean; readonly shown: boolean; readonly set: (change: { cropView?: boolean; showCropBox?: boolean }) => void } | null
  /** The 3D crop box of the 3D picture in the canvas (a 3D view, or your working 3D view in the 3D model); null when none is. */
  readonly crop3d: Crop3dRibbon | null
  readonly sheet: { readonly number: string; readonly editTitleBlock: () => void; readonly print: () => void; readonly arrange: () => void; readonly revisions: () => void; readonly chart?: () => void; readonly picture?: () => void; readonly contentLibrary?: () => void; readonly calculation?: () => void; readonly loadSummary?: () => void; readonly placeTable?: (place: TablePlacer) => void } | null
  /** The model has at least one sheet (Print set / Issue set). */
  readonly hasSheets: boolean
  /** Sheets print black only (the project's choice); false: colour. */
  readonly printBlackOnly?: boolean
  readonly setPrintBlackOnly?: (on: boolean) => void
  readonly canLink: boolean
  readonly openLink: () => void
  /** What Link a model brings in here, naming only the sources the host serves; absent: Autodesk Docs or an IFC file. */
  readonly linkDescription?: string
  /** Why nothing can be linked where the editor runs (the host serves no link source), in words; null or absent when something can. */
  readonly linkUnavailableReason?: string | null
  /** Why Export IFC can't run where the editor runs (the host has no IFC export), in words; null or absent when it can. */
  readonly ifcExportUnavailableReason?: string | null
  /** Why Print set and Issue set can't run where the editor runs (the host prints no sets), in words; null or absent when they can. */
  readonly drawingSetsUnavailableReason?: string | null
  /** Round 10 T10: Manage › Connect an agent (the core and each pack's connection). */
  readonly openConnectAgent?: () => void
  readonly addLevel: () => void
  /** Model › Datum › Mounting plane: a surface to place air devices on where there is no ceiling. */
  readonly addMountingPlane: () => void
  /** Model › Datum › Architect's levels: the linked model's storeys as levels, previewed first. */
  readonly useArchitectLevels: () => void
  /** The level planes in the 3D view. */
  readonly showLevels: boolean
  readonly setShowLevels: (show: boolean) => void
  /** Model › Parts: the part editor, for a new part type or the selected part's type. */
  readonly parts: PartsRibbon
  readonly selection: RibbonSelection
  readonly rotateSelected: (deg: number) => void
  readonly editType: () => void
  readonly resizeSelected: () => void
  /** Duct fittings: jump to the fitting type picker in the properties panel. */
  readonly chooseFittingType: () => void
  /** Where reducer shape (centred, or flat on top or bottom) is chosen for what is selected. */
  readonly reducerShape: () => void
  /** The selected run's insulation, and Make system default. */
  readonly focusRunInsulation: () => void
  /** Duct runs: show the piece's pressure and the fan's required static in the properties panel. */
  readonly showPressure: () => void
  readonly deleteSelected: () => void
  readonly clearSelection: () => void
  /** Duct and pipe runs: arm the split tool on the selected run. */
  readonly splitSelected: () => void
  /** A group: jump to the move fields in the properties panel. */
  readonly moveSelected: () => void
  readonly boxFilter: Readonly<Record<BoxCategory, boolean>>
  readonly toggleBoxFilter: (category: BoxCategory) => void
  /** Non-null while the Route tool is on. */
  readonly route: RouteRibbon | null
  /** Model › Build › Ceiling: the ceiling plan's Ceiling tool (`ceilings/`); absent until wired. */
  readonly ceiling?: RibbonCommand
  /** Manage › Groups & phases. */
  readonly organization: { readonly openGroups: () => void; readonly openPhases: () => void; readonly openFilters: () => void; readonly openTagStyles: () => void; readonly openConstructionStages?: () => void; readonly openPricing?: () => void; readonly openAddons?: () => void; readonly openCodes?: () => void; readonly openMessageUnits?: () => void }
  /** Jump to a section of the open view's properties; null when no saved view is open. `range`: plans only; `linked`: with linked models. */
  readonly viewGraphics: { readonly lines: () => void; readonly range: (() => void) | null; readonly linked: (() => void) | null } | null
  readonly coordinates: CoordinatesRibbon
  /** Create similar (C S): start the tool that makes another of the selection, set to match it (create-similar.ts). */
  readonly createSimilar?: () => void
  /** Selected straight pipe run: start routing an elbow turn right off its open end. */
  readonly addElbowOnRun?: () => void
  /** Active snap grid increment selector surfaced in the Views and Modify tabs. */
  readonly snapGrid?: { readonly mm: number; readonly set: (mm: number) => void }
  /** Active angle snap mode (`90°`, `45°`, `Free`) surfaced in the Route and Views tabs. */
  readonly angleSnap?: { readonly mode: AngleSnapMode; readonly set: (mode: AngleSnapMode) => void }
  /** Manage › Coordination: clashes and coordination findings (components/building-model/coordination). */
  readonly coordination?: { readonly open: () => void }
  /** Manage › Versions & sign-off (round 8b): saved versions and branches, who is responsible, change orders. Absent: not offered (tests, read-only hosts). */
  readonly history?: { readonly openVersions: () => void; readonly openResponsibilities: () => void; readonly openChangeOrders: () => void; /** Manage › Copies (contractor and shop copies); absent when the model server isn't connected. */ readonly openCopies?: () => void }
  /** Route duct / Route pipe: start the Route tool on duct or pipe. Absent: Route starts on whatever was routed last. */
  readonly routeAs?: (kind: 'duct' | 'pipe') => void
  /** What the Route tool is drawing while it is on. */
  readonly routeKind?: 'duct' | 'pipe'
  /** Copy (Ctrl+C) the selected parts and Paste (Ctrl+V) them under the pointer; each `blocked` says why it is off. */
  readonly clipboard?: { readonly copyBlocked: string | null; readonly copy: () => void; readonly pasteBlocked: string | null; readonly paste: () => void }
  /** The model's add-ons (`addonAvailability`). Absent: the first-party add-ons only. Add-on tabs and commands come from their contributions (contributions/). */
  readonly addons?: AddonAvailability
  /** Each add-on's ribbon input (its workflow's, or why it is not ready); an add-on's tabs show only when it has one. */
  readonly addonInputs?: Readonly<Record<AddonId, AddonInput<unknown>>>
}

/** On a drawing a Select drag on empty paper is already the box; the command is what keeps the box on for the 3D view. */
export const BOX_ON_DRAWING_DESCRIPTION = '在空白处拖动即选择；此命令为 3D 视图保留框选模式'

/** Model › Parts (and Manage › Part types): open the part editor. */
export interface PartsRibbon {
  readonly newPart: () => void
  /** Why New part can't open (null when it can). */
  readonly newBlocked: string | null
  readonly editSelected: () => void
  /** Why Edit part can't open the selection's type (null when it can). */
  readonly editBlocked: string | null
  /** Model in place: click a spot, then draw the part there in the part editor; absent where the host has no spot pick. */
  readonly modelInPlace?: () => void
}

/** Views › Crop while a 3D picture is in the canvas. */
export interface Crop3dRibbon {
  readonly on: boolean
  readonly shown: boolean
  readonly set: (change: { readonly enabled?: boolean; readonly show?: boolean }) => void
  readonly toSelection: () => void
  readonly reset: () => void
  /** Why Crop to selection can't run (null when it can). */
  readonly selectionBlocked: string | null
  /** Turn the box about its middle to the working angle (a command; the box has no rotate handle). */
  readonly alignToWorkingAngle: () => void
  /** Pick a building edge and turn the box square to it. */
  readonly alignToEdge: () => void
  /** Why aligning can't run (null when it can). */
  readonly alignBlocked: string | null
}

/** Manage › Coordinates: moving the origin, the Coordinates dialog (project origin, site point, true north, working angle), aligning the axes to an edge, and the open plan's orientation (Show origin & axes is under Model › Display). */
export interface CoordinatesRibbon {
  readonly showOrigin: boolean
  readonly setShowOrigin: (on: boolean) => void
  /** Dragging the origin: the marker follows the pointer and a click places it. */
  readonly moving: boolean
  readonly toggleMove: () => void
  readonly openTrueNorth: () => void
  readonly openSurveyPoint: () => void
  /** Coordinates on its Project origin tab, the marker on the project origin. */
  readonly openOrigin: () => void
  /** Coordinates on its Working angle tab. */
  readonly openWorkingAngle: () => void
  /** Pick a building edge: the working angle turns square to it. */
  readonly alignAxes: () => void
  /** An edge pick for the working angle is in progress. */
  readonly aligningAxes: boolean
  /** The open saved plan's orientation; null when no saved plan is open. */
  readonly orientation: { readonly value: PlanOrientationChoice; readonly set: (value: PlanOrientationChoice) => void } | null
}

export type PlanOrientationChoice = 'plan_north' | 'true_north' | 'working_angle'

const ORIENTATION_LABEL: Readonly<Record<PlanOrientationChoice, string>> = { plan_north: '图纸北', true_north: '真北', working_angle: '工作角度' }
const ORIENTATION_HELP: Readonly<Record<PlanOrientationChoice, string>> = {
  plan_north: '以图纸北（模型 +Y）朝上绘制平面图',
  true_north: '旋转平面图使真北朝上',
  working_angle: '旋转平面图使建筑墙体（工作角度）与屏幕平行',
}

const OPEN_MODEL_FOR_ORIGIN = '原点显示在 3D 模型和平面图中。请从「视图与图纸」面板打开一个。'
const OPEN_A_PLAN_FOR_ORIENTATION = '打开已保存的平面图或天花平面图，以设置哪一方向朝上。'

const OPEN_3D_TO_CROP = '此功能在 3D 中使用：请打开 3D 模型或 3D 视图。'

/** Views › Crop in 3D: the box crops (or not), shows its grips (or not), fits the selection, resets. Your own working view needs no edit access to try. */
function crop3dCommands(c: Crop3dRibbon): RibbonCommand[] {
  return [
    { id: 'crop-view', label: '3D 裁剪框', icon: Crop, description: c.on ? '正按 3D 框裁剪。按此恢复显示全部' : '仅显示 3D 裁剪框内的内容', keywords: ['section box', 'clip', 'crop'], pressed: c.on, run: () => c.set({ enabled: !c.on, ...(c.on ? {} : { show: true }) }), testId: 'ribbon-crop-3d' },
    { id: 'crop-show', label: '显示裁剪框', icon: Frame, description: '绘制裁剪框及其六个控制点以便推拉各侧面', pressed: c.shown, run: () => c.set({ show: !c.shown }), testId: 'ribbon-crop-3d-show' },
    { id: 'crop-3d-selection', label: '按选择裁剪', icon: Focus, description: '将裁剪框调整到所选对象所在楼层与网格开间范围并裁剪', keywords: ['section box', 'selection box', 'isolate'], disabledReason: c.selectionBlocked, run: c.toSelection, testId: 'ribbon-crop-3d-selection' },
    { id: 'crop-3d-reset', label: '重置裁剪', icon: Expand, description: '将裁剪框恢复为包围整个模型、与工作角度正交的范围（含链接模型）', run: c.reset, testId: 'ribbon-crop-3d-reset' },
    {
      id: 'crop-3d-align',
      label: '对齐裁剪框',
      icon: RotateCw,
      description: '绕中心旋转裁剪框，保持尺寸：旋转至工作角度，或与你拾取的建筑边缘正交',
      keywords: ['rotate crop', 'turn crop', 'section box', 'skewed building'],
      disabledReason: c.alignBlocked,
      children: [
        { id: 'crop-3d-align-working', label: '对齐到工作角度', icon: Axis3d, description: '将裁剪框旋转至与工作角度正交', disabledReason: c.alignBlocked, run: c.alignToWorkingAngle, testId: 'ribbon-crop-3d-align-working' },
        { id: 'crop-3d-align-edge', label: '对齐到边缘…', icon: Ruler, description: '点击一面墙，或沿建筑边缘选取两点，裁剪框即与之正交', disabledReason: c.alignBlocked, run: c.alignToEdge, testId: 'ribbon-crop-3d-align-edge' },
      ],
      testId: 'ribbon-crop-3d-align',
    },
  ]
}

const MODEL_TOOLS_ON_SHEET = '模型工具在平面图、剖面图和 3D 模型中使用。双击本图纸上的平面图或剖面图即可在此编辑，或从「视图与图纸」面板打开一个。'

/**
 * Select, at the left of every tab: one Select that picks whatever is under
 * the pointer (parts and runs in the model, drawn items on a drawing), box
 * select, and what box select keeps.
 */
function selectGroup(ctx: BuildingModelRibbonContext, modelToolsOffReason: string | null): RibbonGroup {
  const selecting = ctx.drawingOpen && !ctx.liveViewOnDrawing ? ctx.drawingTool === 'select' && !ctx.draft?.pending : ctx.tool === 'select' && (!ctx.drawingOpen || ctx.drawingTool === 'select')
  const chooseSelect = () => {
    ctx.draft?.setPending(null)
    if (ctx.drawingOpen) ctx.setDrawingTool('select')
    ctx.chooseTool('select')
  }
  return {
    id: 'select',
    label: '选择',
    shared: true,
    tool: { value: ctx.tool === 'box' ? 'box' : selecting ? 'select' : '', onValueChange: (v) => (v === 'box' ? ctx.chooseTool('box') : chooseSelect()), ariaLabel: '选择' },
    commands: [
      { id: 'select', label: '选择', icon: MousePointer2, description: '拾取对象查看其属性：模型中的部件或管路、图纸上的线条或注释。在图纸或平面图的空白处拖动可框选（从左到右：完全在内；从右到左：相交）。在 3D 中拖动旋转视图，Shift+拖动框选；中键平移。拖动选择可移动（按住 Shift 拖动可上下移动）', shortcut: TOOL_SHORTCUTS.select, keywords: ['pick', 'modify'], disabledReason: null, run: chooseSelect, testId: 'ribbon-select' },
      {
        id: 'box',
        label: '框选',
        icon: SquareDashedMousePointer,
        description: ctx.drawingOpen ? BOX_ON_DRAWING_DESCRIPTION : '拖动框选：从左到右选取完全在框内的对象，从右到左选取与框相交的对象（配合「选择」工具按住 Shift 拖动效果相同）',
        shortcut: TOOL_SHORTCUTS.box,
        keywords: ['window', 'crossing', 'marquee', 'region', 'lasso'],
        pressed: ctx.tool === 'box',
        disabledReason: modelToolsOffReason,
        run: () => ctx.chooseTool(ctx.tool === 'box' ? 'select' : 'box'),
        testId: 'ribbon-box-select',
      },
      {
        id: 'box-filter',
        label: '筛选',
        icon: Filter,
        description: `框选保留：${(['duct', 'pipe', 'parts'] as const).filter((c) => ctx.boxFilter[c]).join(', ') || '无（请开启某一类）'}`,
        keywords: ['category', 'filter'],
        children: (['duct', 'pipe', 'parts'] as const).map((c) => ({
          id: `box-filter-${c}`,
          label: c === 'parts' ? '部件' : c === 'duct' ? '风管' : '管道',
          icon: ctx.boxFilter[c] ? Check : Square,
          description: `框选时${ctx.boxFilter[c] ? '保留' : '跳过'} ${c}`,
          pressed: ctx.boxFilter[c],
          run: () => ctx.toggleBoxFilter(c),
          testId: `ribbon-box-filter-${c}`,
        })),
        testId: 'ribbon-box-filter',
      },
    ],
  }
}

/** Undo and Redo: beside Find a tool on every tab. */
export function buildingModelQuickCommands(ctx: Pick<BuildingModelRibbonContext, 'undoLabel' | 'redoLabel' | 'undo' | 'redo' | 'editBlocked'>): RibbonCommand[] {
  return [
    { id: 'undo', label: '撤销', ariaLabel: ctx.undoLabel ? `撤销 ${ctx.undoLabel}` : '撤销', icon: Undo2, description: ctx.undoLabel ? `撤销 ${ctx.undoLabel}` : '撤销上一步编辑', shortcut: '⌘Z', disabledReason: ctx.editBlocked ?? (ctx.undoLabel ? null : '暂无可撤销的操作'), run: ctx.undo, testId: 'ribbon-undo' },
    { id: 'redo', label: '重做', ariaLabel: ctx.redoLabel ? `重做 ${ctx.redoLabel}` : '重做', icon: Redo2, description: ctx.redoLabel ? `重做 ${ctx.redoLabel}` : '重做', shortcut: '⇧⌘Z', disabledReason: ctx.editBlocked ?? (ctx.redoLabel ? null : '无可重做的操作'), run: ctx.redo, testId: 'ribbon-redo' },
  ]
}

/** The Building Model's ribbon: every tool it has, in tabs, with why each is off when it is. Undo and Redo are separate (`buildingModelQuickCommands`). */
export function buildingModelRibbon(ctx: BuildingModelRibbonContext): RibbonTab[] {
  const modelToolsOff = ctx.drawingOpen !== null && !ctx.liveViewOnDrawing
  // A view drawing that is off is a detail view: it has no model in it.
  const MODEL_TOOLS_ON_DRAWING = ctx.drawingOpen === 'detail' ? DRAFTING_VIEW_REASON : MODEL_TOOLS_ON_SHEET
  const modelToolReason = (needsEdit: boolean): string | null => (modelToolsOff ? MODEL_TOOLS_ON_DRAWING : needsEdit ? ctx.editBlocked : null)
  const select = selectGroup(ctx, modelToolsOff ? MODEL_TOOLS_ON_DRAWING : null)
  const tool = (id: BuildingModelTool, label: string, icon: RibbonCommand['icon'], description: string, needsEdit: boolean, keywords: string[] = []): RibbonCommand => ({
    id,
    label,
    icon,
    description,
    shortcut: TOOL_SHORTCUTS[id],
    keywords,
    disabledReason: modelToolReason(needsEdit),
    run: () => ctx.chooseTool(id),
    testId: `ribbon-tool-${id}`,
  })

  const routeAs = (kind: 'duct' | 'pipe') => (ctx.routeAs ? ctx.routeAs(kind) : ctx.chooseTool('route'))

  const newItems: RibbonCommand[] = [
    { id: 'new-floor-plan', label: '某一楼层的平面图', icon: Layers, description: '某一楼层、按桌面高度剖切的平面图', keywords: ['plan', 'view'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_view', viewType: 'floor_plan' }) },
    { id: 'new-ceiling-plan', label: '天花平面图', icon: SquareDashed, description: '向上仰望某一楼层的天花', keywords: ['rcp', 'reflected'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_view', viewType: 'ceiling_plan' }) },
    { id: 'new-section', label: '剖面图（绘制剖切线）', icon: Scissors, description: '在平面图上绘制剖切线位置', keywords: ['cut'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_view', viewType: 'section' }) },
    { id: 'new-3d-view', label: '3D 视图', icon: Box, description: '带独立裁剪框的已保存 3D 视图', keywords: ['isometric', 'axon'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_view', viewType: 'three_d' }) },
    { id: 'new-detail', label: '详图视图（仅绘图）', icon: PenLine, description: '供绘制线条、文字和尺寸的空白绘图视图', keywords: ['drafting'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_view', viewType: 'detail' }) },
    { id: 'new-sheet', label: '新图纸', icon: FileText, description: '带图框、可放置视图的图纸', keywords: ['drawing', 'page'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_sheet' }) },
  ]

  const parts = ctx.parts
  const newPart: RibbonCommand = {
    id: 'new-part',
    label: '新建部件',
    icon: Shapes,
    description: '在部件编辑器中绘制新的部件类型（屋顶机组、排水口、风机盘管等），然后放置它。若要在其位置直接绘制，请使用「就地建模」。',
    keywords: ['part editor', 'generic model', 'model element', 'equipment', 'create', 'extrude', 'massing'],
    disabledReason: modelToolsOff ? MODEL_TOOLS_ON_DRAWING : parts.newBlocked,
    run: parts.newPart,
    testId: 'ribbon-new-part',
  }
  const editPart: RibbonCommand = {
    id: 'edit-part',
    label: '编辑部件',
    icon: PencilRuler,
    description: '在部件编辑器中打开所选部件的类型（右键点击同样效果）',
    keywords: ['edit definition', 'part editor', 'generic model', 'change shape'],
    disabledReason: modelToolsOff ? MODEL_TOOLS_ON_DRAWING : parts.editBlocked,
    run: parts.editSelected,
    testId: 'ribbon-edit-part',
  }

  const modelInPlace: RibbonCommand | null = parts.modelInPlace
    ? {
        id: 'model-in-place',
        label: '就地建模',
        icon: Box,
        description: '在平面图或 3D 模型中点击一个位置，然后在部件编辑器中绘制部件；「保存」放置它，「发布」使其可复用',
        keywords: ['in place', 'in-place', 'massing', 'generic model', 'one-off', 'part editor', 'extrude'],
        disabledReason: modelToolsOff ? MODEL_TOOLS_ON_DRAWING : parts.newBlocked,
        run: parts.modelInPlace,
        testId: 'ribbon-model-in-place',
      }
    : null

  const tabs: RibbonTab[] = [
    {
      id: 'model',
      label: '模型',
      groups: [
        select,
        {
          id: 'create',
          label: '创建',
          tool: {
            value: ctx.tool === 'place' ? 'place' : ctx.tool === 'route' ? (ctx.routeAs && ctx.routeKind === 'pipe' ? 'route-pipe' : 'route') : '',
            onValueChange: (v) => (v === 'route-pipe' ? routeAs('pipe') : v === 'route' ? routeAs('duct') : ctx.chooseTool(v === 'place' ? v : 'select')),
            ariaLabel: '创建',
          },
          commands: [
            tool('place', '放置部件', PackagePlus, '添加设备、末端器件、插座、配电箱、灯具或装置', true, ['equipment', 'fixture', 'diffuser', 'insert', 'component']),
            ...(ctx.routeAs
              ? [
                  { ...tool('route', '敷设风管', Route, '在部件之间敷设风管并自动添加所需配件；可柔管收尾接入器件', true, ['duct', 'run', 'draw', 'supply', 'return', 'exhaust', 'flex', 'flexible']), run: () => routeAs('duct') },
                  { id: 'route-pipe', label: '敷设管道', icon: Spline, description: '在部件之间敷设管道（给水、排水、通风、雨污水、燃气）并自动添加所需配件', keywords: ['pipe', 'piping', 'plumbing', 'run', 'draw'], disabledReason: modelToolReason(true), run: () => routeAs('pipe'), testId: 'ribbon-tool-route-pipe' },
                ]
              : [tool('route', '敷设', Route, '在部件之间敷设风管或管道并自动添加所需配件', true, ['duct', 'pipe', 'run', 'draw'])]),
          ],
        },
        ...(ctx.ceiling ? [{ id: 'build', label: '构建', commands: [ctx.ceiling] }] : []),
        { id: 'parts', label: '部件', commands: [newPart, ...(modelInPlace ? [modelInPlace] : []), editPart] },
        {
          id: 'datum',
          label: '基准',
          commands: [
            { id: 'levels', label: '添加楼层', icon: Layers, description: '在指定标高的楼层添加一个楼层（可输入标高或拾取屋面、楼板）', keywords: ['storey', 'floor', 'datum', 'pick surface', 'roof'], disabledReason: modelToolsOff ? MODEL_TOOLS_ON_DRAWING : ctx.editBlocked, run: ctx.addLevel, testId: 'ribbon-add-level' },
            { id: 'mounting-plane', label: '安装面', icon: SquareDashed, description: '在某一楼层上方一定高度的平面，用于无天花时放置散流器和格栅；其上的部件随其移动', keywords: ['no ceiling', 'open ceiling', 'diffuser', 'register', 'datum'], disabledReason: modelToolsOff ? MODEL_TOOLS_ON_DRAWING : ctx.editBlocked, run: ctx.addMountingPlane, testId: 'ribbon-mounting-plane' },
            { id: 'levels-architect', label: '建筑师的楼层', icon: Building2, description: '按建筑师链接模型中每个楼层的标高在此处生成楼层。先预览变更；建筑师移动楼层后重新运行', keywords: ['storey', 'storeys', 'ifc', 'linked levels', 'sync levels', 'copy monitor'], disabledReason: ctx.editBlocked, run: ctx.useArchitectLevels, testId: 'ribbon-architect-levels' },
            { id: 'levels-show', label: '显示楼层', icon: Rows3, description: '在 3D 中将每个楼层绘制为带名称和标高的淡色轮廓', keywords: ['level planes', 'datum'], pressed: ctx.showLevels, disabledReason: ctx.model3dOpen ? null : '楼层绘制在 3D 模型中；剖面图以楼层线显示。', run: () => ctx.setShowLevels(!ctx.showLevels), testId: 'ribbon-show-levels' },
          ],
        },
        {
          id: 'display',
          label: '显示',
          commands: [
            { id: 'fit', label: '适应视图', icon: Maximize, description: '将全部内容缩放到视图中', shortcut: 'F', keywords: ['zoom', 'extents', 'home'], disabledReason: ctx.drawingOpen ? `${ctx.drawingOpen === 'sheet' ? '图纸' : '绘图'}的适应视图请使用绘图上方的缩放控件（0）。` : null, run: ctx.fit },
            { id: 'roof', label: '掀开屋面', icon: Eye, description: '在新增工作上方剖切模型以便查看内部', keywords: ['section box', 'hide roof'], pressed: ctx.roofOff, disabledReason: ctx.model3dOpen ? null : '在 3D 模型中使用。请从「视图与图纸」面板打开。', run: () => ctx.setRoofOff(!ctx.roofOff) },
            {
              id: 'projection',
              label: '正交投影',
              icon: Axis3d,
              description: ctx.projection?.value === 'orthographic' ? '平行视图已开启：立方体各面为真实立面，各角点为真实轴测。按此切换回透视' : '平行（正交）3D 视图，替代透视',
              shortcut: PROJECTION_SHORTCUT,
              keywords: ['perspective', 'parallel', 'isometric', 'axonometric', 'projection', 'camera'],
              pressed: ctx.projection?.value === 'orthographic',
              disabledReason: ctx.projection ? null : '在 3D 视图中使用。平面图、纸上剖面图和图纸始终为正交。',
              run: ctx.projection?.toggle,
              testId: 'ribbon-projection',
            },
            { id: 'stats', label: '性能', icon: Activity, description: '显示每秒帧数与绘制调用数', keywords: ['fps'], pressed: ctx.showStats, run: () => ctx.setShowStats(!ctx.showStats) },
            showOriginCommand(ctx),
          ],
        },
      ],
    },
    ...contributedTabs('ribbon-tab', ctx, select),
    withTextShortcut(annotateTab(ctx, select)),
    withModifySnap(modifyTab(ctx, select, modelToolReason(false)), ctx),
    {
      id: 'views',
      label: '视图',
      groups: [
        select,
        {
          id: 'create',
          label: '创建',
          commands: [
            { id: 'new', label: '新视图', icon: Plus, description: '创建平面图、剖面图、3D 视图、详图视图或图纸', disabledReason: ctx.editBlocked, children: newItems, testId: 'new-view-or-sheet' },
            {
              id: 'new-3d-view-now',
              label: '新建 3D 视图',
              icon: Box,
              description: '将当前所见保存为 3D 视图：保留此摄像机及正在裁剪它的裁剪框',
              keywords: ['isometric', 'axon', 'save view', 'camera'],
              disabledReason: ctx.editBlocked,
              run: () => ctx.request({ kind: 'new_view', viewType: 'three_d' }),
              testId: 'ribbon-new-3d-view',
            },
            {
              id: 'section-cut',
              label: '剖面切割',
              icon: Scissors,
              description: ctx.planOpen ? '在平面图上拖动剖切线以创建剖面' : '打开平面图以便绘制剖切位置',
              pressed: ctx.sectionDrawing,
              disabledReason: ctx.editBlocked,
              run: ctx.toggleSection,
              testId: 'ribbon-section-cut',
            },
          ],
        },
        {
          id: 'open',
          label: '打开',
          commands: [
            { id: 'open-3d', label: '3D 模型', icon: Box, description: '全部内容，实时 3D', run: () => ctx.openModel('3d') },
            { id: 'open-plan', label: '自上而下平面图', icon: LayoutTemplate, description: '所有楼层，向下俯视', run: () => ctx.openModel('plan') },
          ],
        },
        {
          id: 'graphics',
          label: '图形',
          commands: [
            { id: 'view-lines', label: '线条与颜色', icon: PenLine, description: '为风管、管道、墙及各链接模型设置线宽，以及当前视图的隐藏线和视觉样式', keywords: ['line weight', 'pen', 'pen weight', 'halftone', 'linework'], disabledReason: ctx.viewGraphics ? null : '打开已保存的平面图、剖面图或 3D 视图以设置其绘制方式。', run: ctx.viewGraphics?.lines, testId: 'ribbon-view-lines' },
            { id: 'view-range', label: '此视图显示内容', icon: ArrowUpDown, description: '当前平面图的顶部、剖切面、底部和深度，针对本模型和链接模型', keywords: ['cut plane', 'cut height', 'view depth', 'bottom', 'top'], disabledReason: ctx.viewGraphics?.range ? null : '打开已保存的平面图或天花平面图以设置其顶部、剖切面和底部。', run: ctx.viewGraphics?.range ?? undefined, testId: 'ribbon-view-range' },
            { id: 'view-linked', label: '链接模型外观', icon: Link2, description: '在当前视图中设置链接模型的半调、隐藏下方内容、忽略小对象及笔宽', keywords: ['halftone', 'underlay', 'linked models', 'architect', 'simplify', 'furniture'], disabledReason: ctx.viewGraphics?.linked ? null : ctx.viewGraphics ? '此项目视图中没有链接模型。' : '打开已保存的视图以设置其链接模型的绘制方式。', run: ctx.viewGraphics?.linked ?? undefined, testId: 'ribbon-view-linked' },
            snapGridCommand(ctx, 'views'),
            angleSnapCommand(ctx, 'views'),
          ],
        },
        {
          id: 'crop',
          label: '裁剪',
          commands: ctx.crop3d ? crop3dCommands(ctx.crop3d) : [
            {
              id: 'crop-view',
              label: '裁剪视图',
              icon: Crop,
              description: '仅显示裁剪框内的内容，与打印一致',
              pressed: ctx.crop?.on ?? false,
              disabledReason: ctx.crop ? ctx.editBlocked : '打开已保存的视图以裁剪它。',
              run: () => ctx.crop?.set({ cropView: !ctx.crop.on }),
            },
            {
              id: 'crop-show',
              label: '显示裁剪框',
              icon: Frame,
              description: '绘制裁剪框以便拖动其边缘',
              pressed: ctx.crop?.shown ?? false,
              disabledReason: ctx.crop ? ctx.editBlocked : '打开已保存的视图以显示其裁剪框。',
              run: () => ctx.crop?.set({ showCropBox: !ctx.crop.shown }),
            },
            { id: 'crop-3d-selection', label: '按选择裁剪', icon: Focus, description: '将 3D 裁剪框调整到所选对象所在楼层与网格开间范围', disabledReason: OPEN_3D_TO_CROP, testId: 'ribbon-crop-3d-selection' },
            { id: 'crop-3d-reset', label: '重置裁剪', icon: Expand, description: '将 3D 裁剪框恢复为包围整个模型的范围', disabledReason: OPEN_3D_TO_CROP, testId: 'ribbon-crop-3d-reset' },
            { id: 'crop-3d-align', label: '对齐裁剪框', icon: RotateCw, description: '将 3D 裁剪框旋转至工作角度或建筑边缘', disabledReason: OPEN_3D_TO_CROP, testId: 'ribbon-crop-3d-align' },
          ],
        },
      ],
    },
    {
      id: 'sheets',
      label: '图纸',
      groups: [
        select,
        {
          id: 'sheet',
          label: '图纸',
          commands: [
            { id: 'sheet-new', label: '新图纸', icon: FileText, description: '带图框、可放置视图的图纸', disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'new_sheet' }) },
            { id: 'sheet-title-block', label: '属性', icon: Pencil, description: '编辑图纸编号、名称、类别、浏览器分组和图框', keywords: ['title block', 'discipline', 'category', 'browser group'], disabledReason: ctx.sheet ? ctx.editBlocked : '打开图纸以编辑其属性。', run: ctx.sheet?.editTitleBlock },
            { id: 'sheet-arrange', label: '排列视图', icon: LayoutGrid, description: '将图纸上的视图和明细表按行或网格排列在图框内', keywords: ['layout', 'auto layout', 'viewports'], disabledReason: ctx.sheet ? ctx.editBlocked : '打开图纸以排列其视图。', run: ctx.sheet?.arrange, testId: 'ribbon-sheet-arrange' },
            { id: 'sheet-revisions', label: '修订', icon: ListOrdered, description: '编辑图纸的修订表', keywords: ['revision table', 'rev', 'title block'], disabledReason: ctx.sheet ? ctx.editBlocked : '打开图纸以编辑其修订。', run: ctx.sheet?.revisions, testId: 'ribbon-sheet-revisions' },
            { id: 'sheet-project-info', label: '项目信息', icon: ClipboardList, description: '项目的名称、编号、地址、人员、出图日期和状态，填写一次并打印在每张图纸上', keywords: ['title block', 'project parameters', 'date', 'status', 'address', 'client', 'engineer of record'], run: () => ctx.request({ kind: 'project_info' }), testId: 'ribbon-sheet-project-info' },
            { id: 'sheet-agent-make', label: '使用智能体', icon: Sparkles, description: '打开 Cmd+J 并预填脚本创建图纸、视图和明细表的请求：编辑后发送；批准前不会有任何更改', keywords: ['agent', 'script', 'sheets per level', 'drawing set', 'automate', 'views', 'schedules'], disabledReason: ctx.editBlocked, run: () => ctx.request({ kind: 'agent_make' }), testId: 'ribbon-sheet-agent-make' },
          ],
        },
        {
          id: 'figures',
          // Disabled with no sheet open: the caption says why, not only the tooltip.
          label: ctx.sheet ? '图例' : '图例 · 请先打开一张图纸',
          commands: [
            { id: 'sheet-chart', label: '图表', icon: ChartLine, description: '在图纸上放置实时图表（Hunter 曲线）：每次显示或打印时从模型重新绘制', keywords: ['hunter curve', 'graph', 'demand curve', 'figure'], disabledReason: ctx.sheet?.chart ? ctx.editBlocked : '打开图纸以放置图表：视图与图纸 › 一张图纸。', run: ctx.sheet?.chart, testId: 'ribbon-sheet-chart' },
            { id: 'sheet-picture', label: '图片', icon: ImagePlus, description: '在图纸上放置 PNG 或 JPEG（徽标、照片、位置图）；保存在项目工作区并打印在 PDF 中', keywords: ['image', 'logo', 'photo', 'png', 'jpeg', 'figure'], disabledReason: ctx.sheet?.picture ? ctx.editBlocked : '打开图纸以放置图片：视图与图纸 › 一张图纸。', run: ctx.sheet?.picture, testId: 'ribbon-sheet-picture' },
            { id: 'sheet-content-library', label: '图纸库', icon: Layers, description: '将可复用的规范图纸、实时专业图例和标准 2D 详图组合插入图纸', keywords: ['library', 'insert from library', 'spec sheet', 'legend', 'detail assembly', 'specifications', 'details'], disabledReason: ctx.sheet?.contentLibrary ? ctx.editBlocked : '打开图纸以从库中插入：视图与图纸 › 一张图纸。', run: ctx.sheet?.contentLibrary, testId: 'ribbon-sheet-content-library' },
            {
              id: 'sheet-live-table',
              label: '实时表格',
              icon: Table2,
              description: '在图纸上放置实时表格（负荷汇总、通风、正压、燃气）：随每次编辑从模型绘制，图纸集发布时冻结',
              keywords: ['table', 'schedule', 'block', 'figure'],
              // New live tables go in this menu: Figures must stay under the five-control cap with every table named, not folded under More.
              children: [
                { id: 'sheet-load-summary', label: '负荷汇总', icon: Sigma, description: '在图纸上放置实时电气负荷汇总：进线处总连接 kVA 与安培数，随每次编辑更新，图纸集发布时冻结', keywords: ['load study', 'block', 'kva', 'amps', 'service'], disabledReason: ctx.sheet?.loadSummary ? ctx.editBlocked : '打开图纸以放置负荷汇总：视图与图纸 › 一张图纸。', run: ctx.sheet?.loadSummary, testId: 'ribbon-sheet-load-summary' },
                { id: 'sheet-keynote-list', label: '标记列表', icon: KeyRound, description: '在图纸上放置标记列表：列出本图纸所放置视图中使用的每个标记及其文字，随每次编辑更新，图纸集发布时冻结', keywords: ['keynotes', 'legend', 'general notes', 'key notes'], disabledReason: ctx.sheet?.placeTable ? ctx.editBlocked : '打开图纸以放置标记列表：视图与图纸 › 一张图纸。', run: ctx.sheet?.placeTable ? () => ctx.sheet?.placeTable?.((sheet, submit) => placeKeynoteList(sheet, submit)) : undefined, testId: 'ribbon-sheet-keynote-list' },
                ...contributedCommands('sheet-live-table', ctx),
                calculationCommand(ctx.sheet?.calculation, ctx.editBlocked),
              ],
              testId: 'ribbon-sheet-live-table',
            },
          ],
        },
        {
          id: 'issue',
          label: ctx.sheet || !ctx.hasSheets ? '出图' : '出图 · 请先打开一张图纸',
          commands: [
            {
              id: 'print-pdf',
              label: '打印 PDF',
              icon: Printer,
              description: ctx.sheet ? `按比例将 ${ctx.sheet.number} 打印为矢量 PDF` : '按比例将一张图纸打印为矢量 PDF',
              keywords: ['export', 'pdf', 'issue'],
              disabledReason: ctx.sheet ? null : '从「视图与图纸」面板打开一张图纸以打印。',
              run: ctx.sheet?.print,
              testId: 'print-pdf',
            },
            { id: 'print-set', label: '打印图纸集', icon: Printer, description: '按比例将整套图纸打印为一个 PDF，每张图纸一页', keywords: ['set', 'pdf', 'plot'], disabledReason: ctx.drawingSetsUnavailableReason ?? (ctx.hasSheets ? null : '先创建一张图纸：视图与图纸 › +。'), run: () => ctx.request({ kind: 'print_set' }), testId: 'ribbon-print-set' },
            { id: 'issue-set', label: '发布图纸集', icon: Stamp, description: '对照上次打印检查整套图纸，添加修订行并发布', keywords: ['issue', 'revision', 'permit', 'transmittal'], disabledReason: ctx.drawingSetsUnavailableReason ?? (ctx.hasSheets ? ctx.editBlocked : '先创建一张图纸：视图与图纸 › +。'), run: () => ctx.request({ kind: 'issue_set' }), testId: 'ribbon-issue-set' },
            {
              id: 'print-black-only',
              label: '仅黑色',
              icon: Printer,
              description: ctx.printBlackOnly ? '图纸仅以黑色打印（如同仅黑绘图仪）：颜色打印为黑色，半调和填充保持灰色。按此恢复彩色打印' : '图纸以彩色打印。按此将本项目设为仅黑色打印（颜色为黑色，半调和填充为灰色），适用于「打印 PDF」「打印图纸集」和「发布图纸集」',
              keywords: ['black and white', 'monochrome', 'plot', 'colour', 'color', 'print'],
              pressed: ctx.printBlackOnly === true,
              disabledReason: ctx.setPrintBlackOnly ? (ctx.hasSheets ? ctx.editBlocked : '先创建一张图纸：视图与图纸 › +。') : '此处不可使用仅黑色打印。',
              run: () => ctx.setPrintBlackOnly?.(!ctx.printBlackOnly),
              testId: 'ribbon-print-black-only',
            },
            { id: 'export-ifc', label: '导出 IFC', icon: FileBox, description: '将已保存的模型写为 IFC 4.3 文件，供其他 BIM 与协调软件及承包商打开：空间、区域、系统及每个构件及其参数', keywords: ['ifc', 'export', 'bim', 'coordination', 'ifc4', 'open bim'], disabledReason: ctx.ifcExportUnavailableReason ?? null, run: () => ctx.request({ kind: 'export_ifc' }), testId: 'ribbon-export-ifc' },
            { id: 'export-3d', label: '导出 3D / DWG', icon: Box, description: '将所选对象、某一楼层、2D 视图、图纸或整个模型导出为 AutoCAD DWG/DXF 或高精度 GLB（glTF 2.0）、OBJ、STL 3D 网格', keywords: ['dwg', 'dxf', 'autocad', 'glb', 'gltf', 'obj', 'stl', '3d', 'export', 'sketchup', 'blender', 'rhino', 'cad', 'mesh', 'part'], disabledReason: null, run: () => ctx.request({ kind: 'export_3d' }), testId: 'ribbon-export-3d' },
          ],
        },
      ],
    },
    {
      id: 'manage',
      label: '管理',
      groups: [
        select,
        {
          id: 'project',
          label: '项目',
          commands: [
            ...(ctx.openManageMembers ? [{ id: 'manage-members', label: '管理成员', icon: Users, description: '查看并更改可访问模型的人员', keywords: ['people', 'role', 'access'], run: ctx.openManageMembers, testId: 'ribbon-manage-members' }] : []),
            ...(ctx.signOut ? [{ id: 'sign-out', label: '退出登录', icon: LogOut, description: '结束当前标签页的登录会话', keywords: ['account', 'session'], run: ctx.signOut, testId: 'ribbon-sign-out' }] : []),
            {
              id: 'part-types',
              label: '部件类型',
              icon: PackagePlus,
              description: '部件目录：浏览并放置部件，或绘制新的部件类型',
              keywords: ['catalog', 'library', 'types'],
              children: [
                { id: 'part-types-browse', label: '浏览并放置', icon: PackagePlus, description: '在「放置部件」中打开目录', keywords: ['catalog'], disabledReason: modelToolReason(true), run: () => ctx.chooseTool('place'), testId: 'ribbon-part-types-browse' },
                { ...newPart, id: 'part-types-new', testId: 'ribbon-part-types-new' },
                { ...editPart, id: 'part-types-edit', label: '编辑所选部件', testId: 'ribbon-part-types-edit' },
              ],
              testId: 'ribbon-part-types',
            },
            { id: 'link', label: '链接模型', icon: Link2, description: ctx.linkDescription ?? '从 Autodesk Docs 或 IFC 文件引入建筑师的模型', keywords: ['ifc', 'linked models', 'reference'], disabledReason: ctx.linkUnavailableReason ?? (ctx.canLink ? null : '链接需要对此项目模型的编辑权限；请向项目负责人申请。'), run: ctx.openLink },
            ...(ctx.openConnectAgent ? [{ id: 'connect-agent', label: '连接智能体', icon: Plug, description: '连接 Claude、Cursor、ChatGPT 或其他智能体：核心与每个包各自独立连接，并提供复制按钮', keywords: ['agent', 'mcp', 'claude', 'cursor', 'chatgpt', 'connect', 'pack', 'api'], disabledReason: null, run: ctx.openConnectAgent, testId: 'ribbon-connect-agent' }] : []),
          ],
        },
        coordinatesGroup(ctx),
        {
          id: 'groups-phases',
          label: '分组与阶段',
          commands: [
            { id: 'manage-groups', label: '分组', icon: Group, description: '创建、重命名、着色、锁定和删除分组', keywords: ['group', 'lock', 'existing', 'new work', 'demolition', 'coordination'], run: ctx.organization.openGroups, testId: 'ribbon-manage-groups' },
            { id: 'manage-phases', label: '阶段', icon: History, description: '添加、重命名和重排序阶段（现有、新建施工……）', keywords: ['phase', 'existing', 'new construction', 'demolish'], run: ctx.organization.openPhases, testId: 'ribbon-manage-phases' },
            { id: 'phase-filters', label: '阶段过滤器', icon: Filter, description: '新建、现有、拆除和临时工作在视图中的绘制方式', keywords: ['phase filter', 'show all', 'show new', 'existing', 'demo', 'halftone', 'dashed'], run: ctx.organization.openFilters, testId: 'ribbon-phase-filters' },
            ...(ctx.organization.openConstructionStages ? [{ id: 'construction-stages', label: '4D 进度与阶段', icon: History, description: '全页 4D 甘特时间线、与阶段联动的施工阶段及项目中心（Project Hub）中的分阶段算量', keywords: ['stage', 'sequence', 'gantt', '4d', 'takeoff', 'work area', 'schedule of values', 'quantities'], run: ctx.organization.openConstructionStages, testId: 'ribbon-construction-stages' }] : []),
            ...(ctx.organization.openPricing ? [{ id: 'project-pricing', label: '5D 造价与投标', icon: Calculator, description: '全页 5D 造价估算、CSI/UniFormat 价格书、投标比较及价格完整性审核（项目中心）', keywords: ['5d', 'cost', 'pricing', 'estimate', 'bid', 'leveling', 'qto', 'takeoff', 'budget', 'uniformat', 'csi'], run: ctx.organization.openPricing, testId: 'ribbon-project-pricing' }] : []),
          ],
        },
        ...(ctx.organization.openAddons
          ? [
              {
                id: 'model-settings',
                label: '模型设置',
                commands: [
                  { id: 'model-addons', label: '插件', icon: PackagePlus, description: '为此模型开启或关闭可选与按需加入的插件', keywords: ['add-on', 'opt-in', 'preview', 'pack'], run: ctx.organization.openAddons, testId: 'ribbon-model-addons' },
                  ...(ctx.organization.openCodes ? [{ id: 'model-codes', label: '规范', icon: BookOpenCheck, description: '各专业项目的现行规范及项目所在地；批准记录注明依据哪一规范审查', keywords: ['code', 'code of record', 'ibc', 'edition', 'jurisdiction', 'adoption', 'checked against'], run: ctx.organization.openCodes, testId: 'ribbon-model-codes' }] : []),
                  ...(ctx.organization.openMessageUnits ? [{ id: 'model-message-units', label: '消息单位', icon: Ruler, description: '为模型消息选择英尺英寸或毫米', keywords: ['display units', 'imperial', 'metric', 'length', 'messages'], run: ctx.organization.openMessageUnits, testId: 'ribbon-model-message-units' }] : []),
                ],
              },
            ]
          : []),
        ...(ctx.history
          ? [
              {
                id: 'versions-signoff',
                label: '版本与签署',
                commands: [
                  { id: 'manage-versions', label: '版本', icon: GitBranch, description: '已保存的版本与已发布图纸集：保存一个、从中开启分支、注明变更类型', keywords: ['version', 'branch', 'history', 'save version', 'issued set', 'option', 'what kind of change'], run: ctx.history.openVersions, testId: 'ribbon-manage-versions' },
                  { id: 'manage-responsibilities', label: '职责分工', icon: UserCheck, description: '各专业及其部分的负责人；他们接受，并批准其部分的合并', keywords: ['responsible', 'engineer of record', 'approve', 'merge', 'sign-off', 'architect of record'], run: ctx.history.openResponsibilities, testId: 'ribbon-manage-responsibilities' },
                  { id: 'manage-change-orders', label: '变更单', icon: FilePen, description: '自某版本或某分支开启的变更单，收件人为联系人或公司；他们接受、拒绝或标记为零费用', keywords: ['change order', 'co', 'refuse', 'no cost', 'owner requested', 'quantity change'], run: ctx.history.openChangeOrders, testId: 'ribbon-manage-change-orders' },
                  ...(ctx.history.openCopies ? [{ id: 'manage-copies', label: '副本', icon: Copy, description: '承包商与加工图副本：注明各副本的协作者、审核其变更、接受选定的记录返回', keywords: ['contractor', 'shop drawings', 'submittal', 'coordination', 'accept back', 'review', 'copy', 'people'], run: ctx.history.openCopies, testId: 'ribbon-manage-copies' }] : []),
                ],
              },
            ]
          : []),
        ...(ctx.coordination
          ? [
              {
                id: 'coordination',
                label: '协调',
                commands: [
                  {
                    id: 'coordination',
                    label: '协调',
                    icon: ShieldAlert,
                    description: '打开清单：规范研究指出每个房间尚缺什么、与本工作和链接模型的碰撞及待办问题；选择一项、记录决策、附理由覆盖，或附理由接受一项发现',
                    keywords: ['checklist', 'requirements', 'code study', 'what is left', 'clash', 'clash detection', 'interference', 'collision', 'lint', 'coordinated', 'outside building', 'floating', 'linked model'],
                    run: ctx.coordination.open,
                    testId: 'ribbon-manage-coordination',
                  },
                ],
              },
            ]
          : []),
      ],
    },
  ]

  const sel = ctx.selection
  if (sel?.kind === 'part') {
    tabs.push({
      id: 'selection',
      label: '部件',
      contextual: true,
      groups: [
        select,
        {
          id: 'part',
          label: sel.label,
          commands: [
            { id: 'rotate-cw', label: '旋转 90°', icon: RotateCw, description: '将部件顺时针旋转四分之一圈', disabledReason: ctx.editBlocked, run: () => ctx.rotateSelected(90) },
            { id: 'rotate-ccw', label: '旋转 −90°', icon: RotateCcw, description: '将部件逆时针旋转四分之一圈', disabledReason: ctx.editBlocked, run: () => ctx.rotateSelected(-90) },
            { id: 'move-part', label: '移动', icon: Move, description: '拖动至新位置', shortcut: TOOL_SHORTCUTS.move, disabledReason: ctx.editBlocked, run: () => ctx.chooseTool('move') },
            { id: 'edit-type', label: '编辑类型', icon: Pencil, description: '更改此类型所有部件共有的值', disabledReason: ctx.editBlocked, run: ctx.editType },
            ...createSimilarCommand(ctx, '在同一楼层、同一高度放置同类型的另一个'),
            { id: 'delete-part', label: '删除…', icon: Trash2, description: '删除它（会先询问；撤销可恢复）', shortcut: 'Del', disabledReason: ctx.editBlocked, run: ctx.deleteSelected },
          ],
        },
        { id: 'done', label: '选择', commands: [{ id: 'deselect', label: '取消选择', icon: X, description: '清除选择', shortcut: 'Esc', run: ctx.clearSelection }] },
      ],
    })
  } else if (sel?.kind === 'run') {
    tabs.push({
      id: 'selection',
      label: sel.domain === 'pipe' ? '管道管路' : '风管管路',
      contextual: true,
      groups: [
        select,
        {
          id: 'run',
          label: sel.label,
          commands: [
            { id: 'resize-run', label: '调整尺寸', icon: Maximize, description: '更改其尺寸或形状（配件随之移动；与其他尺寸交接处出现过渡件）', disabledReason: ctx.editBlocked, run: ctx.resizeSelected },
            ...(sel.fitting ? [] : [{ id: 'split-run', label: '拆分', icon: Scissors, description: '点击管路某处将其拆分（可调整两段拆分之间的区段）', shortcut: TOOL_SHORTCUTS.split, keywords: ['cut', 'break', 'divide'], pressed: ctx.tool === 'split', disabledReason: ctx.editBlocked, run: ctx.splitSelected, testId: 'ribbon-split' }]),
            ...(sel.domain === 'duct' && sel.fitting
              ? [{ id: 'fitting-type', label: '配件类型', icon: Shapes, description: '选择配件（圆弧弯头、斜切三通……）及其损失系数', keywords: ['elbow', 'tee', 'transition', 'coefficient', 'smacna', 'ashrae'], disabledReason: ctx.editBlocked, run: ctx.chooseFittingType }]
              : []),
            ...(sel.domain === 'pipe' && !sel.fitting && ctx.addElbowOnRun
              ? [{ id: 'add-elbow', label: '添加弯头', icon: CornerDownRight, description: '从此管道管路的开口端以弯头（90°、45° 或垂直升降）继续敷设', keywords: ['elbow', 'bend', 'turn', 'fitting', 'pipe elbow'], disabledReason: ctx.editBlocked, run: ctx.addElbowOnRun, testId: 'ribbon-add-elbow' }]
              : []),
            ...createSimilarCommand(ctx, `敷设另一条 ${sel.domain} 管路：系统、尺寸${sel.domain === 'pipe' ? '、材质与坡度' : '与保温'}相同，高度相同`),
            { id: 'delete-run', label: '删除…', icon: Trash2, description: '删除它，或连同其依赖项一起删除（会先询问）', shortcut: 'Del', disabledReason: ctx.editBlocked, run: ctx.deleteSelected },
          ],
        },
        ...(sel.domain === 'duct'
          ? [
              {
                id: 'duct-analysis',
                label: '风管',
                commands: [
                  {
                    id: 'duct-design',
                    label: '变径与保温',
                    icon: FlipVertical2,
                    description: '变径形状（居中，或顶/底平接）及此管路的包裹层或内衬',
                    keywords: ['eccentric', 'concentric', 'reducer', 'transition', 'wrap', 'liner', 'insulation'],
                    disabledReason: ctx.editBlocked,
                    testId: 'ribbon-duct-design',
                    children: [
                      { id: 'reducer-shape', label: '变径形状', icon: FlipVertical2, description: sel.fitting ? '使此变径居中，或顶/底平接（偏心）' : '变径居中或顶/底平接（偏心）：按 Tab 选择管路，再点选与其他尺寸交接处', keywords: ['eccentric', 'concentric', 'flat on top', 'flat on bottom', 'transition', 'reducer'], disabledReason: ctx.editBlocked, run: ctx.reducerShape, testId: 'ribbon-reducer-shape' },
                      { id: 'run-insulation', label: '保温', icon: Layers, description: '此管路的包裹层或内衬；「设为系统默认」使该系统新管路采用相同设置', keywords: ['wrap', 'liner', 'lining', 'insulation default', 'system default'], disabledReason: ctx.editBlocked, run: ctx.focusRunInsulation, testId: 'ribbon-run-insulation' },
                    ],
                  },
                  { id: 'pressure', label: '压力', icon: Gauge, description: '此处的风速、摩擦与损失，以及风机的外静压', keywords: ['static', 'esp', 'friction', 'velocity', 'critical path'], run: ctx.showPressure },
                ],
              },
            ]
          : []),
        { id: 'done', label: '选择', commands: [{ id: 'deselect', label: '取消选择', icon: X, description: '清除选择', shortcut: 'Esc', run: ctx.clearSelection }] },
      ],
    })
  } else if (sel?.kind === 'group') {
    tabs.push({
      id: 'selection',
      label: '选择',
      contextual: true,
      groups: [
        select,
        {
          id: 'group',
          label: sel.label,
          commands: [
            { id: 'move-group', label: '移动', icon: Move, description: '按距离移动所选对象（相连管路跟随；固定部件拒绝移动）', disabledReason: ctx.editBlocked ?? (sel.movable > 0 ? null : '此选择中没有可自行移动的对象。'), run: ctx.moveSelected, testId: 'ribbon-move-group' },
            { id: 'resize-group', label: '调整尺寸', icon: Maximize, description: '一次编辑为每段风管或管道赋予新的尺寸或形状，相邻处出现过渡件', disabledReason: ctx.editBlocked ?? (sel.runs > 0 ? null : '此选择中没有已敷设的风管或管道。'), run: ctx.resizeSelected, testId: 'ribbon-resize-group' },
            { id: 'reducer-shape-group', label: '变径形状', icon: FlipVertical2, description: '新尺寸与旧尺寸交接处居中，或顶/底平接（偏心）', keywords: ['eccentric', 'concentric', 'transition', 'reducer'], disabledReason: ctx.editBlocked ?? (sel.runs > 0 ? null : '此选择中没有已敷设的风管或管道。'), run: ctx.reducerShape, testId: 'ribbon-reducer-shape-group' },
            { id: 'delete-group', label: '删除…', icon: Trash2, description: `删除全部 ${sel.count} 个（会先询问；撤销可恢复）`, shortcut: 'Del', disabledReason: ctx.editBlocked, run: ctx.deleteSelected, testId: 'ribbon-delete-group' },
            { id: 'deselect', label: '取消选择', icon: X, description: '清除选择', shortcut: 'Esc', run: ctx.clearSelection },
          ],
        },
      ],
    })
  } else if (sel?.kind === 'branch') {
    tabs.push({
      id: 'selection',
      label: '分支',
      contextual: true,
      groups: [
        select,
        {
          id: 'branch',
          label: sel.label,
          commands: [
            { id: 'resize-branch', label: '调整尺寸', icon: Maximize, description: '在属性面板中更改干管尺寸', disabledReason: ctx.editBlocked, run: ctx.resizeSelected },
            { id: 'deselect', label: '取消选择', icon: X, description: '清除选择（在视图中拖动分支可滑动）', shortcut: 'Esc', run: ctx.clearSelection },
          ],
        },
      ],
    })
  }
  tabs.push(...contributedTabs('contextual-tab', ctx, select))
  const route = ctx.route
  if (route) {
    tabs.push({
      id: 'route',
      label: '敷设',
      contextual: true,
      groups: [
        select,
        {
          id: 'height',
          label: '高度',
          commands: [
            { id: 'rise', label: '升高 1 英尺', icon: ArrowUp, description: '在当前点升高（或输入新高度）', shortcut: ']', disabledReason: route.riseBlocked, run: () => route.rise(1), testId: 'ribbon-route-rise' },
            { id: 'drop', label: '降低 1 英尺', icon: ArrowDown, description: '在当前点降低', shortcut: '[', disabledReason: route.riseBlocked, run: () => route.rise(-1), testId: 'ribbon-route-drop' },
            { id: 'rise-45', label: route.riseStyle === 'vertical' || route.riseStyle === '45' ? '45° 升降' : `${riseStyleLabel(route.riseStyle).replace(' slope', '')} 升降`, icon: CornerDownRight, description: route.riseStyle !== 'vertical' ? `升降沿 ${riseStyleLabel(route.riseStyle).replace(' slope', '')} 倾斜（两个该角度弯头）；按此改为垂直升降。其他坡度：敷设 › 升降` : '升降为垂直上下（两个 90° 弯头）；按此改为 45° 升降', pressed: route.riseStyle !== 'vertical', run: () => route.setRiseStyle(route.riseStyle !== 'vertical' ? 'vertical' : '45'), testId: 'ribbon-route-45' },
          ],
        },
        {
          id: 'axis',
          label: '轴',
          commands: [
            ...(['x', 'y', 'z'] as const).map((a) => ({
              id: `lock-${a}`,
              label: a.toUpperCase(),
              ariaLabel: `锁定到 ${a.toUpperCase()}`,
              icon: a === 'z' ? ArrowUp : MoveHorizontal,
              description: a === 'z' ? '从上一点垂直向上或向下绘制（按住 Shift 效果相同）' : `仅沿${a === 'x' ? '东西' : '南北'}方向绘制`,
              shortcut: a.toUpperCase(),
              pressed: route.lock === a,
              run: () => route.setLock(a),
              testId: `ribbon-route-lock-${a}`,
            })),
            {
              id: 'lock-free',
              label: '任意角度',
              icon: Compass,
              description:
                ctx.routeKind === 'pipe'
                  ? '管道吸附到所有合法配件角度（22½°、30°、45°、90°），而非拒绝偏离轴向的点击；再次按（或切换「角度吸附」）锁定到 90°/45°。'
                  : '风管支管吸附到当前「角度」设置；按此（或按住 Alt / Option）可绘制至多 135° 的任意角度。再次按则恢复吸附。',
              shortcut: 'Alt',
              pressed: ctx.angleSnap
                ? route.lock !== 'x' && route.lock !== 'y' && route.lock !== 'z' && ctx.angleSnap.mode === 'free'
                : route.lock === 'free',
              run: () => {
                const currentAngle: AngleSnapMode = ctx.angleSnap?.mode ?? getAngleSnap()
                const isFree = ctx.angleSnap
                  ? route.lock !== 'x' && route.lock !== 'y' && route.lock !== 'z' && currentAngle === 'free'
                  : route.lock === 'free'
                if (isFree) {
                  if (route.lock === 'free') route.setLock?.('free')
                  if (ctx.angleSnap) ctx.angleSnap.set('45')
                  else setAngleSnap('45')
                } else {
                  if (route.lock !== 'free') route.setLock?.('free')
                  if (ctx.angleSnap) ctx.angleSnap.set('free')
                  else setAngleSnap('free')
                }
              },
              testId: 'ribbon-route-lock-free',
            },
            angleSnapCommand(ctx, 'route'),
          ],
        },
        {
          id: 'route-fittings',
          label: '配件',
          commands: [
            { id: 'route-elbow', label: '弯头类型', icon: Spline, description: '选择此敷设路径放置的弯头（圆弧、带导流板斜切、渐缩……）', run: route.chooseElbow, testId: 'ribbon-route-elbow' },
            { id: 'route-takeoff', label: '接出类型', icon: SquareSplitHorizontal, description: '选择分支起始的支管、三通或斜三通', run: route.chooseTakeoff },
            { id: 'route-around', label: '绕行偏移', icon: CornerDownRight, description: '拾取挡路的梁、管道或墙：支管升高越过后再降回', shortcut: 'O', pressed: route.offsetArmed, run: route.armOffset, testId: 'ribbon-route-around' },
          ],
        },
        {
          id: 'route-finish',
          label: '收尾',
          commands: [
            { id: 'route-done', label: '在此收尾', icon: Check, description: '在最后一点结束敷设', shortcut: 'Enter', disabledReason: route.finishBlocked, run: route.finish },
            { id: 'route-cancel', label: '取消', icon: X, description: '放弃正在绘制的敷设；不保存任何内容', shortcut: 'Esc', run: route.cancel },
          ],
        },
      ],
    })
  }
  const drawn = drawnItemsTab(ctx, select, modelToolReason(false))
  if (drawn) tabs.push(drawn)
  const analyze = addonTabAnalyzeCommands(ctx)
  const withAnalyze = tabs.map((tab) => (analyze[tab.id] && isTradeTab(tab) ? withTradeSectionCommands(tab, 'analyze', analyze[tab.id] ?? []) : tab))
  return withPlanGroups(withScheduleGroups(withAnalyze, ctx.schedules), ctx.plan, { ...addonTabPlanCommands(ctx), model: contributedCommands('model-plan', ctx) })
}

function originOff(ctx: BuildingModelRibbonContext): boolean {
  return ctx.drawingOpen !== null && !ctx.liveViewOnDrawing
}

function showOriginCommand(ctx: BuildingModelRibbonContext): RibbonCommand {
  return {
    id: 'show-origin',
    label: '显示原点与坐标轴',
    icon: Axis3d,
    description: '显示原点标记及其伸向视图边缘的 X、Y、Z 轴，以及其场地坐标',
    keywords: ['origin', 'axes', 'base point', 'triad', 'coordinates'],
    pressed: ctx.coordinates.showOrigin,
    disabledReason: originOff(ctx) ? OPEN_MODEL_FOR_ORIGIN : null,
    run: () => {
      if (ctx.liveViewOnDrawing) ctx.showLiveModel()
      ctx.coordinates.setShowOrigin(ctx.liveViewOnDrawing ? true : !ctx.coordinates.showOrigin)
    },
    testId: 'ribbon-show-origin',
  }
}

function coordinatesGroup(ctx: BuildingModelRibbonContext): RibbonGroup {
  const c = ctx.coordinates
  const orientationOff = c.orientation ? ctx.editBlocked : OPEN_A_PLAN_FOR_ORIENTATION
  return {
    id: 'coordinates',
    label: '坐标',
    commands: [
      {
        id: 'move-origin',
        label: '移动原点',
        icon: Move3d,
        description: '原点标记跟随指针（吸附到部件与管路端点）；点击放置，然后说明仅移动标记还是建筑随场地移动。在标记上：右键或双击',
        keywords: ['project origin', 'project base point', 'relocate', 'shared coordinates'],
        pressed: c.moving,
        disabledReason: originOff(ctx) ? OPEN_MODEL_FOR_ORIGIN : ctx.editBlocked,
        run: () => {
          if (ctx.liveViewOnDrawing) ctx.showLiveModel()
          c.toggleMove()
        },
        testId: 'ribbon-move-origin',
      },
      {
        id: 'coordinates-dialog',
        label: '坐标',
        icon: Compass,
        description: '查看或设置项目原点、场地测量点、真北和工作角度，并附各概念的图示',
        keywords: ['project base point', 'survey point', 'true north', 'working angle', 'site coordinates'],
        children: [
          { id: 'coord-origin', label: '项目原点…', icon: Move3d, description: '图纸与场地坐标以此为基准测量', run: c.openOrigin, testId: 'ribbon-coord-origin' },
          {
            id: 'survey-point',
            label: '场地测量点…',
            icon: MapPinned,
            description: '在标记上显示场地测量点（测绘制图留下的固定标记），并查看或设置其场地坐标',
            keywords: ['survey point', 'shared site', 'site coordinates', 'northing', 'easting'],
            run: c.openSurveyPoint,
            testId: 'ribbon-survey-point',
          },
          {
            id: 'true-north',
            label: '真北…',
            icon: Compass,
            description: '输入图纸北到真北的夹角，或沿其选取两点',
            keywords: ['north', 'rotate', 'bearing', 'angle'],
            disabledReason: ctx.editBlocked,
            run: c.openTrueNorth,
            testId: 'ribbon-true-north',
          },
          { id: 'working-angle', label: '工作角度…', icon: Axis3d, description: '输入建筑旋转的角度，或将其恢复为正交', keywords: ['rotate project north', 'skewed', 'grid angle'], run: c.openWorkingAngle, testId: 'ribbon-working-angle' },
        ],
        testId: 'ribbon-coordinates',
      },
      {
        id: 'align-axes',
        label: '将坐标轴对齐到边缘',
        icon: Ruler,
        description: '点击一面墙，或沿建筑边缘选取两点：敷设吸附、放置网格、绘图正交和新裁剪框随之转动。建筑不移动',
        keywords: ['rotate project north', 'skewed building', 'working angle', 'user coordinate system', 'align grid'],
        pressed: c.aligningAxes,
        disabledReason: ctx.editBlocked,
        run: () => {
          if (ctx.liveViewOnDrawing) ctx.showLiveModel()
          c.alignAxes()
        },
        testId: 'ribbon-align-axes',
      },
      {
        id: 'view-orientation',
        label: '视图方向',
        icon: Navigation2,
        description: c.orientation ? (c.orientation.value === 'working_angle' ? '此平面图已旋转至工作角度' : `此平面图以${c.orientation.value === 'true_north' ? '真北' : '图纸北'}朝上绘制`) : '旋转平面图使其图纸北、真北或工作角度朝上',
        keywords: ['true north', 'plan north', 'working angle', 'rotate view'],
        disabledReason: orientationOff,
        children: (['plan_north', 'true_north', 'working_angle'] as const).map((value) => ({
          id: `orientation-${value}`,
          label: ORIENTATION_LABEL[value],
          icon: c.orientation?.value === value ? Check : Square,
          description: ORIENTATION_HELP[value],
          pressed: c.orientation?.value === value,
          disabledReason: orientationOff,
          run: () => c.orientation?.set(value),
          testId: `ribbon-orientation-${value}`,
        })),
        testId: 'ribbon-view-orientation',
      },
    ],
  }
}

/** The Create similar button for a selection tab; absent when the surface doesn't offer it. */
function createSimilarCommand(ctx: BuildingModelRibbonContext, description: string): RibbonCommand[] {
  const run = ctx.createSimilar
  return run ? [{ id: 'create-similar', label: '创建类似', icon: CopyPlus, description, shortcut: 'C S', keywords: ['cs', 'copy', 'same', 'another like this', 'duplicate'], disabledReason: ctx.editBlocked, run, testId: 'ribbon-create-similar' }] : []
}

/** Snap grid increment picker surfaced directly in the Views and Modify ribbon tabs. */
function snapGridCommand(ctx: BuildingModelRibbonContext, tabId: 'views' | 'modify'): RibbonCommand {
  const currentMm = ctx.snapGrid?.mm ?? getSnapGridMm()
  const apply = (mm: number) => (ctx.snapGrid ? ctx.snapGrid.set(mm) : setSnapGridMm(mm))
  const labelNow = snapGridLabel(currentMm)
  return {
    id: `snap-grid-${tabId}`,
    label: `吸附：${labelNow}`,
    icon: Grid2x2,
    description: `当前吸附增量（${labelNow}）。拖动或敷设时按住 Alt 可自由移动（1 mm）。`,
    keywords: ['snap', 'grid', 'increment', 'free', 'off', 'alt', '1"', 'precision'],
    pressed: currentMm <= 0,
    children: SNAP_GRID_OPTIONS.map((opt) => {
      const active = Math.abs(opt.mm - currentMm) < 0.05
      return {
        id: `snap-grid-${tabId}-${opt.shortLabel}`,
        label: opt.label,
        icon: active ? Check : Square,
        description: opt.mm <= 0 ? '关闭吸附网格（1 mm 自由移动）' : `将拖动、放置和敷设吸附到 ${opt.label}`,
        pressed: active,
        run: () => apply(opt.mm),
        testId: `ribbon-snap-${tabId}-${opt.shortLabel}`,
      }
    }),
    testId: `ribbon-snap-grid-${tabId}`,
  }
}

/** Angle snap selector (`90°` / `45°` / `Free`) surfaced in the Route and Views ribbon tabs. */
function angleSnapCommand(ctx: BuildingModelRibbonContext, tabId: 'views' | 'route'): RibbonCommand {
  const currentMode: AngleSnapMode = ctx.angleSnap?.mode ?? getAngleSnap()
  const apply = (mode: AngleSnapMode) => (ctx.angleSnap ? ctx.angleSnap.set(mode) : setAngleSnap(mode))
  const labelNow = angleSnapLabel(currentMode)
  return {
    id: `angle-snap-${tabId}`,
    label: `角度：${labelNow}`,
    icon: Compass,
    description: `当前角度吸附（${labelNow}）。在 90°、45° 与自由（任意角度）之间切换。`,
    keywords: ['angle', 'angle snap', 'snap', '90', '45', 'free', 'ortho', 'orthogonal', 'polar'],
    pressed: currentMode === 'free',
    children: ANGLE_SNAP_OPTIONS.map((opt) => {
      const active = opt.mode === currentMode
      return {
        id: `angle-snap-${tabId}-${opt.mode}`,
        label: opt.label,
        icon: active ? Check : Square,
        description: opt.mode === 'free' ? '敷设时不进行角度吸附，任意角度' : `将敷设方向吸附到 ${opt.shortLabel} 增量`,
        pressed: active,
        run: () => {
          apply(opt.mode)
          if (tabId === 'route' && ctx.route) {
            if (opt.mode !== 'free' && ctx.route.lock === 'free') ctx.route.setLock?.('free')
            else if (opt.mode === 'free' && ctx.route.lock !== 'free') ctx.route.setLock?.('free')
          }
        },
        testId: `ribbon-angle-${tabId}-${opt.mode}`,
      }
    }),
    testId: `ribbon-angle-snap-${tabId}`,
  }
}

/** Attach the `T` keyboard shortcut badge to Annotate › Text › Text. */
function withTextShortcut(tab: RibbonTab): RibbonTab {
  return {
    ...tab,
    groups: tab.groups.map((g) =>
      g.id !== 'text'
        ? g
        : {
            ...g,
            commands: g.commands.map((c) => (c.id === 'draw-text' ? { ...c, shortcut: 'T' } : c)),
          },
    ),
  }
}

/** Expose the Snap increment selector in Modify › Edit so engineers find it directly on the Modify tab. */
function withModifySnap(tab: RibbonTab, ctx: BuildingModelRibbonContext): RibbonTab {
  return {
    ...tab,
    groups: tab.groups.map((g) => (g.id === 'edit' ? { ...g, commands: [...g.commands, snapGridCommand(ctx, 'modify')] } : g)),
  }
}
