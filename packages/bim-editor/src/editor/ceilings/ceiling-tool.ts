import { LampCeiling } from 'lucide-react'
import { containsPoint, planeHeightAt, spaceAt, spaceLabel, spaceOutlines, type CeilingSlope, type Command, type ElementId, type ModelState, type Vec2 } from '@permitzip/bim-kernel'
import { feetInches } from '../placement'
import { parseFeet } from '../parse-feet'
import type { RibbonCommand } from '../ribbon/types'

/**
 * The ceiling plan's Ceiling tool, without React: what the person typed, read
 * into a height and a slope; the command a drawn outline or a clicked space
 * makes; and why the tool is off. Every write goes through the model's one
 * undoable edit path (`create_ceiling`, `make_ceiling_from_space_height`).
 */

const MM_PER_FT = 304.8

export const CEILING_TOOL_FORMS = [
  { id: 'flat', label: '平顶' },
  { id: 'sloped', label: '坡顶' },
  { id: 'cloud', label: '云形顶' },
  { id: 'soffit', label: '吊顶' },
  { id: 'open_to_structure', label: '敞开至结构' },
] as const

export type CeilingToolForm = (typeof CEILING_TOOL_FORMS)[number]['id']

/** How the tool makes a ceiling: draw its outline, or click a space to fill it. */
export type CeilingToolHow = 'outline' | 'space'

/** What the person typed in the tool bar, as typed. */
export interface CeilingToolSettings {
  readonly how: CeilingToolHow
  readonly form: CeilingToolForm
  /** Height above the floor, feet as typed (`9`, `9'6"`). */
  readonly height: string
  /** Rise in inches per 12 of run, for a sloped or tilted ceiling. */
  readonly rise: string
  /** Direction it rises toward, degrees counter-clockwise from east (0 east, 90 north). */
  readonly towardDeg: string
}

export const DEFAULT_CEILING_SETTINGS: CeilingToolSettings = { how: 'outline', form: 'flat', height: '9', rise: '3', towardDeg: '90' }

/** Forms whose plane may slope (the kernel refuses a slope on the others). */
export function formSlopes(form: CeilingToolForm): boolean {
  return form === 'sloped' || form === 'cloud'
}

/** Forms that show their height at the cursor while drawing. */
export function showsHeightAtCursor(form: CeilingToolForm): boolean {
  return form === 'sloped' || form === 'cloud'
}

export type ParsedCeilingSettings =
  | { readonly ok: true; readonly heightMm: number; readonly slope: CeilingSlope | null }
  | { readonly ok: false; readonly message: string }

/** The typed values as a height and a slope, or what to fix in words. A cloud slopes only when a rise is typed; a sloped ceiling must have one. */
export function parseCeilingSettings(s: CeilingToolSettings): ParsedCeilingSettings {
  const ft = parseFeet(s.height)
  if (ft === null || ft <= 0) return { ok: false, message: '请输入高于楼面的吊顶高度，以英尺计，如 9 或 9\'6"。' }
  const heightMm = Math.round(ft * MM_PER_FT)
  if (!formSlopes(s.form)) return { ok: true, heightMm, slope: null }
  const riseText = s.rise.trim()
  if (riseText === '' && s.form === 'cloud') return { ok: true, heightMm, slope: null }
  const rise = Number(riseText)
  if (!Number.isFinite(rise) || rise === 0) {
    return { ok: false, message: s.form === 'sloped' ? '坡顶需要输入每英尺进深的升坡值（英寸），如 3（3/12）。不要坡度请选「平顶」。' : '请输入云形顶的升坡值（每 12 英寸，如 2），或清空以表示水平云形顶。' }
  }
  const toward = Number(s.towardDeg.trim() === '' ? '0' : s.towardDeg)
  if (!Number.isFinite(toward)) return { ok: false, message: '请以角度输入升坡方向：0 东，90 北，180 西，270 南。' }
  return { ok: true, heightMm, slope: { directionDeg: toward, pitch: rise / 12 } }
}

/** The height at the cursor while drawing, in words (`9'-6"`): the first corner is where the typed height is. */
export function heightAtCursorText(parsed: ParsedCeilingSettings, firstCorner: Vec2 | undefined, cursor: Vec2): string | null {
  if (!parsed.ok) return null
  return feetInches(planeHeightAt(parsed.heightMm, firstCorner ?? cursor, parsed.slope, cursor))
}

/** Why the Ceiling tool is off, in words; null when it can be used. */
export function ceilingToolReason(o: { readonly ceilingPlanOpen: boolean; readonly levelId: ElementId | null; readonly editBlocked: string | null }): string | null {
  if (!o.ceilingPlanOpen) return '请打开吊顶平面图以绘制吊顶：「视图 › 新建 › 吊顶平面图」，或从「视图与图纸」面板中打开一个。'
  if (!o.levelId) return '此吊顶平面图尚未指定楼层。请先在视图属性中选择其楼层。'
  return o.editBlocked
}

/** A drawn outline as one new ceiling at the typed height and slope (the height is at the first corner). */
export function outlineCeilingCommand(o: { readonly ceilingId: string; readonly levelId: ElementId; readonly outline: readonly Vec2[]; readonly form: CeilingToolForm; readonly parsed: Extract<ParsedCeilingSettings, { ok: true }>; readonly spaceId?: ElementId }): Command {
  const outline = o.outline.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }))
  const first = outline[0]
  return {
    type: 'create_ceiling',
    ceilings: [
      {
        ceilingId: o.ceilingId,
        levelId: o.levelId,
        ...(o.spaceId ? { spaceId: o.spaceId } : {}),
        outline,
        form: o.form,
        heightMm: o.parsed.heightMm,
        ...(o.parsed.slope && first ? { slope: o.parsed.slope, reference: first } : {}),
      },
    ],
  }
}

export type FillSpace = { readonly ok: true; readonly command: Command; readonly label: string; readonly spaceName: string } | { readonly ok: false; readonly message: string }

/** Clicking a space fills the part of it under the click (a space of several rooms fills one room) with a ceiling at the typed height. */
export function fillSpaceCommand(o: { readonly model: ModelState; readonly levelId: ElementId; readonly point: Vec2; readonly ceilingId: string; readonly form: CeilingToolForm; readonly parsed: Extract<ParsedCeilingSettings, { ok: true }> }): FillSpace {
  const space = spaceAt(o.model.elements, o.levelId, o.point)
  if (!space) return { ok: false, message: '此处没有空间。请点击空间内部，或选择「绘制轮廓」。' }
  const outline = spaceOutlines(o.model.elements, space).find((poly) => poly.length >= 3 && containsPoint(poly, o.point))
  if (!outline) return { ok: false, message: `${spaceLabel(space)} 在此处没有可填充的轮廓。请在「空间」面板中重绘，或选择「绘制轮廓」。` }
  return { ok: true, command: outlineCeilingCommand({ ceilingId: o.ceilingId, levelId: o.levelId, outline, form: o.form, parsed: o.parsed, spaceId: space.id }), label: '填充空间生成吊顶', spaceName: spaceLabel(space) }
}

/** The Model tab's Build › Ceiling command: on while the tool is, and greyed with the reason when no ceiling plan is open. */
export function ceilingRibbonCommand(o: { readonly active: boolean; readonly disabledReason: string | null; readonly toggle: () => void }): RibbonCommand {
  return {
    id: 'ceiling',
    label: '吊顶',
    icon: LampCeiling,
    description: '在此吊顶平面图上绘制吊顶（平顶、坡顶、云形顶、吊顶或敞开至结构），或点击空间填充。按 Esc 停止',
    keywords: ['ceiling', 'rcp', 'reflected ceiling', 'cloud', 'soffit', 'sloped ceiling', 'open to structure', 'ceiling height'],
    pressed: o.active,
    disabledReason: o.disabledReason,
    run: o.toggle,
    testId: 'ribbon-ceiling',
  }
}