import { Check, Circle, Cloud, Eraser, FileText, Hexagon, KeyRound, Minus, MoveHorizontal, PaintBucket, Palette, PenTool, Puzzle, Rainbow, Repeat, Spline, Square, SquareDashed, SquareRoundCorner, Tag, Tags, Type, Waves, Waypoints } from 'lucide-react'
import { DIMENSION_KINDS, detailComponents, type DimensionKind } from '@permitzip/bim-kernel'
import { STANDARD_NOTE_SETS } from '@permitzip/bim-library'
import type { RibbonCommand, RibbonGroup, RibbonTab } from './types'
import type { DrawingTool } from '../views-sheets/DrawingCanvas'
import type { DraftController } from '../views-sheets/draft/useDraftController'
import type { BuildingModelRibbonContext } from '../building-model-ribbon'

/**
 * The Annotate tab: everything drawn on a view or a sheet, in one place.
 * Dimension, Detail (detail lines in every shape, revision clouds), Region,
 * Text, Tag and Symbol (detail components, repeating details, insulation).
 * The drawing aids (snaps, Ortho, polar) sit in the options bar above the
 * drawing; the edit verbs are on Modify. Each command says why it is off.
 */

/** The shapes one Detail line draws; the split button remembers the last one. */
export const DETAIL_SHAPES = ['line', 'rect', 'polygon', 'arc', 'arc_radius', 'arc_tangent', 'circle', 'polyline', 'spline'] as const satisfies readonly DrawingTool[]
export type DetailShape = (typeof DETAIL_SHAPES)[number]
export function isDetailShape(tool: DrawingTool): tool is DetailShape {
  return (DETAIL_SHAPES as readonly string[]).includes(tool)
}

export const OPEN_A_DRAWING = '打开图纸面板中的图纸、平面、剖面或详图视图来进行标注。'

export function drawingReason(ctx: BuildingModelRibbonContext, tool: DrawingTool): string | null {
  if (!ctx.drawingOpen) return OPEN_A_DRAWING
  if (tool !== 'select' && ctx.editBlocked) return ctx.editBlocked
  if (ctx.drawingTools.includes(tool)) return null
  if (tool === 'dimension') return '尺寸标注用于视图。打开平面、剖面或详图视图，或在图纸上双击打开一个。'
  if (tool === 'tag') return '标签标注模型。打开平面或剖面视图，或在图纸上双击打开一个。'
  if (tool === 'keynote') return '索引标注视图中的构件。打开平面或剖面视图，或在图纸上双击打开一个。'
  if (tool === 'markup') return '标记笔直接在图纸上绘制批注。打开图纸（或退出原地视图编辑）即可圈画。'
  return '三维视图或明细表无法标注。在图纸上绘制，或在平面、剖面或详图视图上绘制。'
}

export function drawingCommand(ctx: BuildingModelRibbonContext, tool: DrawingTool, label: string, icon: RibbonCommand['icon'], description: string, keywords: readonly string[], shortcut?: string): RibbonCommand {
  return {
    id: `draw-${tool}`,
    label,
    icon,
    description,
    keywords,
    ...(shortcut ? { shortcut } : {}),
    disabledReason: drawingReason(ctx, tool),
    pressed: ctx.drawingOpen !== null && ctx.drawingTool === tool,
    run: () => ctx.setDrawingTool(tool),
    testId: `ribbon-draw-${tool}`,
    // The drawing takes the keyboard once a tool is picked (Enter finishes a chain); Select leaves it where it is.
    ...(tool !== 'select' ? { handsOffKeyboard: true } : {}),
  }
}

const SHAPE: Record<DetailShape, { readonly label: string; readonly icon: RibbonCommand['icon']; readonly description: string; readonly keywords: readonly string[] }> = {
  line: { label: '直线', icon: Minus, description: '拖出详图线；在绘图上方的栏中选择线型', keywords: ['detail line'] },
  rect: { label: '矩形', icon: Square, description: '拖出矩形：四条在角部相接的详图线，可对其做圆角、修剪或偏移', keywords: ['box', 'joined lines'] },
  arc: { label: '弧（圆心）', icon: Rainbow, description: '依次点击圆心、起点和终点', keywords: ['curve', 'center arc'] },
  arc_radius: { label: '弧（起点-终点-凸度）', icon: Rainbow, description: '点击起点、终点和弧上一点', keywords: ['curve', '3 point arc', 'radius arc'] },
  arc_tangent: { label: '弧（切线）', icon: Rainbow, description: '点击起点、切线上一片和终点', keywords: ['curve', 'tangent arc'] },
  circle: { label: '圆', icon: Circle, description: '点击圆心及其上一点', keywords: ['round'] },
  polygon: { label: '多边形', icon: Hexagon, description: '点击圆心和一角点：相接的详图线，内接或外接，边数在栏中输入', keywords: ['hexagon', 'octagon', 'joined lines'] },
  polyline: { label: '折线', icon: Waypoints, description: '逐点点击：每段一条详图线，尾接首。点击第一个点闭合；回车结束', keywords: ['chain', 'polyline', 'path', 'joined lines'] },
  spline: { label: '样条曲线', icon: Spline, description: '经过所点击各点的光滑曲线', keywords: ['curve', 'smooth', 'flex'] },
}

/** Detail line ▾: the face draws the last shape used (when it fits here), the arrow lists every shape. */
function detailLine(ctx: BuildingModelRibbonContext): RibbonCommand {
  const last = ctx.lastDetailShape ?? 'line'
  const face: DetailShape = drawingReason(ctx, last) === null ? last : 'line'
  const shapes = DETAIL_SHAPES.map((shape) => drawingCommand(ctx, shape, SHAPE[shape].label, SHAPE[shape].icon, SHAPE[shape].description, SHAPE[shape].keywords))
  return {
    id: 'detail-line',
    label: '详图线',
    icon: SHAPE[face].icon,
    description: `在当前图纸上绘制${SHAPE[face].label}；箭头可切换其他形状（直线、矩形、多边形、弧、圆、折线、样条曲线）`,
    keywords: ['line', 'detail line', 'draw', 'linework', 'shape'],
    disabledReason: drawingReason(ctx, face),
    pressed: ctx.drawingOpen !== null && isDetailShape(ctx.drawingTool),
    run: () => ctx.setDrawingTool(face),
    split: true,
    children: shapes,
    testId: 'ribbon-detail-line',
    handsOffKeyboard: true,
  }
}

const DIM_KIND_LABEL: Record<DimensionKind, string> = { linear: '线性（水平或垂直）', aligned: '对齐', angular: '角度', radial: '半径', diameter: '直径', arc_length: '弧长', spot_elevation: '标高', spot_coordinate: '坐标' }

/** Dimension kinds: every kind people draw, plus strings of dimensions end to end or from one baseline. */
function dimensionKinds(ctx: BuildingModelRibbonContext, draft: DraftController): RibbonCommand {
  const s = draft.settings
  const reason = drawingReason(ctx, 'dimension')
  const pick = (dimKind: DimensionKind, dimChain: 'single' | 'continuous' | 'baseline') => () => {
    draft.setSettings({ ...s, dimKind, dimChain })
    ctx.setDrawingTool('dimension')
  }
  const on = (k: DimensionKind, c: 'single' | 'continuous' | 'baseline') => ctx.drawingTool === 'dimension' && s.dimKind === k && s.dimChain === c
  return {
    id: 'dimension-kinds',
    label: '尺寸标注种类',
    icon: MoveHorizontal,
    description: `当前：${DIM_KIND_LABEL[s.dimKind]}${s.dimChain === 'single' ? '' : `，${s.dimChain === 'continuous' ? '首尾相连' : '自基线'}`}`,
    keywords: ['angular', 'radius', 'diameter', 'arc length', 'spot elevation', 'chain', 'baseline', 'continuous'],
    children: [
      ...DIMENSION_KINDS.map((k) => ({ id: `dimension-kind-${k}`, label: DIM_KIND_LABEL[k], icon: on(k, 'single') ? Check : MoveHorizontal, description: `绘制${DIM_KIND_LABEL[k]}尺寸标注`, disabledReason: reason, pressed: on(k, 'single'), run: pick(k, 'single'), testId: `ribbon-dimension-${k}`, handsOffKeyboard: true })),
      { id: 'dimension-kind-continuous', label: '连续标注', icon: on('linear', 'continuous') ? Check : MoveHorizontal, description: '逐点点击；按回车结束一整串尺寸标注', disabledReason: reason, pressed: on('linear', 'continuous'), run: pick('linear', 'continuous'), testId: 'ribbon-dimension-continuous', handsOffKeyboard: true },
      { id: 'dimension-kind-baseline', label: '基线标注', icon: on('linear', 'baseline') ? Check : MoveHorizontal, description: '每条尺寸标注自第一个点起测量', disabledReason: reason, pressed: on('linear', 'baseline'), run: pick('linear', 'baseline'), testId: 'ribbon-dimension-baseline', handsOffKeyboard: true },
    ],
    testId: 'ribbon-dimension-kinds',
  }
}

/** Fillet Arc: a draw tool that picks two lines and rounds their corner with the radius typed in the bar. */
function filletArc(ctx: BuildingModelRibbonContext, draft: DraftController): RibbonCommand {
  const on = draft.pending?.kind === 'modify' && draft.pending.op === 'fillet_arc'
  return {
    id: 'draw-fillet-arc',
    label: '圆角弧',
    icon: SquareRoundCorner,
    description: '点击两条详图线：按栏中半径绘制弧线圆化其角，且两条线修剪至弧线',
    keywords: ['fillet', 'round corner', 'radius'],
    disabledReason: ctx.drawingOpen ? ctx.editBlocked : OPEN_A_DRAWING,
    pressed: on,
    run: () => {
      ctx.setDrawingTool('select')
      draft.setPending(on ? null : { kind: 'modify', op: 'fillet_arc' })
    },
    testId: 'ribbon-draw-fillet-arc',
    handsOffKeyboard: true,
  }
}

function region(ctx: BuildingModelRibbonContext, draft: DraftController, masking: boolean): RibbonCommand {
  return {
    ...drawingCommand(ctx, 'region', masking ? '遮蔽区域' : '填充区域', masking ? Eraser : PaintBucket, masking ? '白色区域，遮盖其下线型；点击其角点' : '带剖面线或实心的区域；点击其角点，回车闭合', masking ? ['mask', 'wipeout', 'cover'] : ['hatch', 'fill', 'poche']),
    id: masking ? 'draft-masking' : 'draft-region',
    pressed: ctx.drawingTool === 'region' && draft.settings.masking === masking,
    run: () => {
      draft.setSettings({ ...draft.settings, masking })
      ctx.setDrawingTool('region')
    },
    testId: masking ? 'ribbon-draft-masking' : 'ribbon-draft-region',
  }
}

function component(ctx: BuildingModelRibbonContext, draft: DraftController): RibbonCommand {
  const base = drawingCommand(ctx, 'component', '详图构件', Puzzle, '放置二维详图构件：风管、管、吊架、阀门、锚件、型钢', ['symbol', 'library', 'hanger', 'valve', 'anchor', 'strut'])
  return {
    ...base,
    children: detailComponents().map((c) => ({
      id: `draft-component-${c.id}`,
      label: c.name,
      icon: draft.settings.symbolId === c.id && ctx.drawingTool === 'component' ? Check : Puzzle,
      description: `Place a ${c.name.toLowerCase()}`,
      disabledReason: base.disabledReason,
      run: () => {
        draft.setSettings({ ...draft.settings, symbolId: c.id })
        ctx.setDrawingTool('component')
      },
      testId: `ribbon-component-${c.id}`,
      handsOffKeyboard: true,
    })),
  }
}

export function annotateTab(ctx: BuildingModelRibbonContext, leading: RibbonGroup): RibbonTab {
  const draft = ctx.draft
  const groups: RibbonGroup[] = [
    leading,
    {
      id: 'dimension',
      label: '尺寸标注',
      commands: [drawingCommand(ctx, 'dimension', '尺寸标注', MoveHorizontal, '在两点评标；落在构件上的端点随构件移动', ['measure', 'annotation', 'associative', 'aligned', 'linear']), ...(draft ? [dimensionKinds(ctx, draft)] : [])],
    },
    { id: 'detail', label: '详图', commands: [detailLine(ctx), ...(draft ? [filletArc(ctx, draft)] : []), drawingCommand(ctx, 'cloud', '修订云线', Cloud, '在图纸上圈画修改', ['revision'])] },
    ...(draft ? [{ id: 'region', label: '区域', commands: [region(ctx, draft, false), region(ctx, draft, true)] }] : []),
    {
      id: 'text',
      label: '文字',
      commands: [
        drawingCommand(ctx, 'text', '文字', Type, '添加注释；拖动控制点以重排换行', ['note', 'label', 'leader']),
        {
          id: 'standard-notes',
          label: '标准注释',
          icon: FileText,
          description: '将可复用的专业通用注释块投放到本图纸或视图（脚本库同源）',
          keywords: ['general notes', 'notes library', 'specifications', 'code notes', 'boilerplate'],
          disabledReason: ctx.placeStandardNotes ? ctx.placeStandardNotes.disabledReason : OPEN_A_DRAWING,
          children: STANDARD_NOTE_SETS.map((set) => ({
            id: `standard-notes-${set.id}`,
            label: set.title,
            icon: FileText,
            description: `${set.codeBasis} — ${set.notes.length} notes`,
            disabledReason: ctx.placeStandardNotes ? ctx.placeStandardNotes.disabledReason : OPEN_A_DRAWING,
            run: () => ctx.placeStandardNotes?.run(set.id),
            testId: `ribbon-standard-notes-${set.id}`,
          })),
          testId: 'ribbon-standard-notes',
        },
      ],
    },
    {
      id: 'tag',
      label: '标签',
      commands: [
        drawingCommand(ctx, 'tag', '标签', Tag, '点击构件，用其尺寸、编号或风量为其贴标签', ['label', 'mark', 'size', 'cfm']),
        drawingCommand(ctx, 'keynote', '索引标注', KeyRound, '选取索引标注（或输入键号），然后点击构件：每个构件都带上键号和索引标注标签，且该图纸的索引标注表（图纸 › 实时表 › 索引标注列表）会显示其文字', ['keynote', 'key note', 'note number', 'general note', 'legend']),
        drawingCommand(ctx, 'callout', '视图框', SquareDashed, '框选平面的一部分，然后选取它所指向的放大视图：其头部显示该视图的编号和图纸，并跟随它转到其他图纸', ['enlarged plan', 'view reference', 'detail callout', 'reference bubble']),
        {
          id: 'tag-all',
          label: '标注全部',
          icon: Tags,
          description: '为此处所有未标注的风管、管、末端、洁具和设备贴标签，各置于清晰的位置（撤销可全部移除）',
          keywords: ['auto tag', 'tag all untagged', 'label everything'],
          disabledReason: ctx.tagAll ? ctx.tagAll.disabledReason : '打开平面或剖面视图，为其显示的内容贴标签。',
          run: ctx.tagAll?.run,
          testId: 'ribbon-tag-all',
        },
        {
          id: 'tag-styles',
          label: '标签样式',
          icon: Palette,
          description: '命名标签外观：标签显示什么（任意字段，也含构件参数）、其大小、框与引线，以及各类构件的默认样式',
          keywords: ['tag type', 'label style', 'tag parameters', 'custom tag', 'insulation tag'],
          disabledReason: null,
          run: ctx.organization.openTagStyles,
          testId: 'ribbon-tag-styles',
        },
      ],
    },
    ...(draft
      ? [
          {
            id: 'symbol',
            label: '符号',
            commands: [
              component(ctx, draft),
              drawingCommand(ctx, 'repeat', '重复详图', Repeat, '沿一条线重复的构件（螺纹杆、软风管、砖）', ['repeat', 'array along']),
              drawingCommand(ctx, 'batt', '保温', Waves, '两点间按输入厚度绘制的棉絮保温', ['batt', 'insulation', 'wrap']),
            ],
          },
        ]
      : []),
    {
      id: 'review',
      label: '批注',
      commands: [
        drawingCommand(
          ctx,
          'markup',
          '标记笔',
          PenTool,
          '直接在图纸上手绘批注线或荧光笔痕迹，供代理审阅（默认不打印）',
          ['markup', 'redline', 'pen', 'marker', 'highlighter', 'sketch', 'review', 'stylus'],
          'M',
        ),
      ],
    },
  ]
  return { id: 'annotate', label: '标注', groups }
}
