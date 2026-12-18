/**
 * What a model tool still needs before a click in the view can do anything,
 * in the person's words, with the one-click fixes the notice offers. A tool
 * that is selected but can't act shows this at the tool and keeps showing it
 * until the cause is gone: pointer moves never clear it (fail-loud, Nielsen 1 and 9).
 * The same answer in every view: the 3D model, a live plan, a printed drawing
 * and a sheet (review video, Nov 6: routing on a printed plan with no level
 * did nothing, and "Add a level first" only showed in 3D).
 */

export type ToolFixId = 'add-first-level' | 'add-level' | 'use-architect-levels' | 'retry-now'

export interface ToolFix {
  readonly id: ToolFixId
  readonly label: string
}

export interface ToolBlocker {
  readonly id: 'no-level' | 'no-part' | 'route-size' | 'no-system' | 'read-only' | 'paused' | 'no-model-view'
  readonly title: string
  readonly message: string
  readonly fixes: readonly ToolFix[]
}

export interface ToolReadinessInput {
  readonly tool: string
  readonly canEdit: boolean
  /** Why editing is off, when it is (shown as is). */
  readonly blockedReason: string | null
  /** Why pointer edits are paused while the live connection is down (`ModelSession.editPausedReason`), or null. */
  readonly editPaused?: string | null
  readonly levelCount: number
  readonly partChosen: boolean
  /** The route panel's size problem ("Width must be a number"), or null when the size is good. */
  readonly routeSizeProblem: string | null
  readonly routeSystemKnown: boolean
  /** A sheet is open and none of its plans or sections is being worked in, so model clicks have nowhere to land. */
  readonly modelToolsOff?: boolean
  /** The sheet's number, for the no-view message. */
  readonly sheetLabel?: string | null
  /** A linked model has storeys the model could take as its levels (offers "Use the architect's levels"). */
  readonly architectLevelsAvailable?: boolean
}

/** The first level a fresh project gets with one click: at grade. */
export const FIRST_LEVEL = { name: '1 层', elevationMm: 0 } as const

const TOOL_WORDS: Readonly<Record<string, string>> = { place: '放置构件', route: '敷设', move: '移动', split: '分割' }

export function toolBlocker(input: ToolReadinessInput): ToolBlocker | null {
  const doing = TOOL_WORDS[input.tool]
  if (!doing) return null
  if (!input.canEdit) {
    return { id: 'read-only', title: `此处无法${doing}`, message: input.blockedReason ?? '实时编辑未连接，因此无法添加任何内容。', fixes: [] }
  }
  if (input.editPaused) {
    return { id: 'paused', title: `重新连接期间无法${doing}`, message: input.editPaused, fixes: [{ id: 'retry-now', label: '立即重试' }] }
  }
  if (input.modelToolsOff) {
    return {
      id: 'no-model-view',
      title: '请先打开本图纸上的平面图',
      message: `双击 ${input.sheetLabel ?? '本图纸'} 上的平面图或剖面图以进入其中编辑。在那之前，您的点击无法${doing}任何内容。`,
      fixes: [],
    }
  }
  if (input.tool !== 'place' && input.tool !== 'route') return null
  if (input.levelCount === 0) {
    return {
      id: 'no-level',
      title: '请先添加楼层',
      message: `${input.tool === 'place' ? '构件' : '风管和管道'}需要放置在楼层上，而此模型尚无楼层。在添加楼层之前，您的点击不会添加任何内容。关联模型的楼层在将其添加之前不计入。`,
      fixes: [
        ...(input.architectLevelsAvailable ? [{ id: 'use-architect-levels' as const, label: '使用建筑师的楼层' }] : []),
        { id: 'add-first-level', label: `在 0'-0" 处添加 ${FIRST_LEVEL.name}` },
        { id: 'add-level', label: '添加楼层…' },
      ],
    }
  }
  if (input.tool === 'place' && !input.partChosen) {
    return { id: 'no-part', title: '请选择构件', message: '请在左侧选择构件类型，然后点击楼板、屋顶或模型以放置。', fixes: [] }
  }
  if (input.tool === 'route' && input.routeSizeProblem) {
    return { id: 'route-size', title: '请先修正尺寸', message: `${input.routeSizeProblem} 左侧尺寸有效之前，点击不会绘制管路。`, fixes: [] }
  }
  if (input.tool === 'route' && !input.routeSystemKnown) {
    return { id: 'no-system', title: '请选择系统', message: '请在左侧选择此管路所属的系统（或新建一个），然后点击开始。', fixes: [] }
  }
  return null
}
