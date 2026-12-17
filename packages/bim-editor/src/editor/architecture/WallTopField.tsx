'use client'

import { editableLinePlacement, elementsOfKind, topLevelOf, unitSystemOf, type UnitSystem, type BimElement, type Command, type LinePlacement, type ModelState, type SurfaceBinding } from '@permitzip/bim-kernel'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '../../ui/select'
import { parseFeet, parseLengthMm } from '../parse-feet'
import { feetInches } from '../placement'
import type { SubmitCommand } from '../views-sheets/types'

const UNCONNECTED = '__unconnected__'
const ON_LEVEL = '__level__'
const FT_MM = 304.8

/** The surfaces a wall's top can run to, as the Top list says them. */
const TOP_SURFACES = [
  { to: 'structure', label: '上方板底', words: '上方楼板的板底', follows: '该楼层的标高和厚度' },
  { to: 'ceiling', label: '到天花', words: '天花', follows: '天花的高度' },
  { to: 'roof', label: '到屋面', words: '屋面的板底', follows: '屋面，屋面处带坡度' },
] as const
type TopSurface = (typeof TOP_SURFACES)[number]['to']

const surfaceValue = (to: string) => `surface:${to}`

type Props = {
  readonly model: ModelState
  readonly el: BimElement
  readonly submit: SubmitCommand
  readonly editBlocked: string | null
  readonly notify: (message: string, kind?: 'info' | 'error') => void
  /** The model server stores wall tops tied to a level; absent: it does. */
  readonly tiesStored?: boolean
  /** The model server stores tops and bases bound to surfaces (`walls:surface_binding`); absent: it does. */
  readonly surfacesStored?: boolean
}

const OLD_SERVER = '吸附到楼层需要更新的模型服务器；当前服务器只保存固定高度。请在下方输入高度。'
const OLD_SURFACE_SERVER = '吸附到楼板、天花或屋面需要更新的模型服务器；当前服务器只保存楼层或固定高度。'

export type WallTopChoice = { readonly topLevelId: string; readonly offsetMm?: number } | { readonly surface: TopSurface; readonly offsetMm?: number } | { readonly heightMm: number }
export type WallBaseChoice = { readonly on: 'level' | 'floor'; readonly offsetMm?: number }

/** The placement less its top, and the top offset the person set (kept when they pick another top). */
function splitTop(p: LinePlacement): { readonly untied: LinePlacement; readonly offsetMm: number | undefined } {
  const { topLevelId: _top, topOffsetMm, topSurface, ...untied } = p
  return { untied, offsetMm: topOffsetMm ?? topSurface?.offsetMm }
}

/**
 * What a wall's top does: run up to a level above or to a surface over it
 * (the slab above's underside, a ceiling, a roof), its height following it,
 * or stay at a set height. The offset already set is kept when the person
 * picks another top. The command for each choice; a string says why it can't
 * be made.
 */
export function wallTopCommand(model: ModelState, el: BimElement, choice: WallTopChoice): Command | string {
  const p = editableLinePlacement(el, model.elements)
  if (!p) return '此墙体没有可用于测量顶边的楼层；请先将其移动到楼层上'
  const { untied, offsetMm: kept } = splitTop(p)
  if ('heightMm' in choice) {
    if (!(choice.heightMm > 0)) return '墙体高度必须大于零'
    return { type: 'set_element_placement', elementId: el.id, placement: untied, heightMm: Math.round(choice.heightMm) }
  }
  const offsetMm = Math.round(choice.offsetMm ?? kept ?? 0)
  if ('topLevelId' in choice) return { type: 'set_element_placement', elementId: el.id, placement: { ...untied, topLevelId: choice.topLevelId, ...(offsetMm ? { topOffsetMm: offsetMm } : {}) } }
  const topSurface: SurfaceBinding = { to: choice.surface, ...(offsetMm ? { offsetMm } : {}) }
  return { type: 'set_element_placement', elementId: el.id, placement: { ...untied, topSurface } }
}

/** What a wall's base does: stand on its level (raised by the offset) or on the top of the floor under it. */
export function wallBaseCommand(model: ModelState, el: BimElement, choice: WallBaseChoice): Command | string {
  const p = editableLinePlacement(el, model.elements)
  if (!p) return '此墙体没有可站立的楼层；请先将其移动到楼层上'
  const { baseSurface, ...rest } = p
  const offsetMm = Math.round(choice.offsetMm ?? baseSurface?.offsetMm ?? (baseSurface ? 0 : p.startOffsetMm))
  if (choice.on === 'floor') return { type: 'set_element_placement', elementId: el.id, placement: { ...rest, baseSurface: { to: 'floor', ...(offsetMm ? { offsetMm } : {}) } } }
  return { type: 'set_element_placement', elementId: el.id, placement: { ...rest, startOffsetMm: offsetMm, endOffsetMm: offsetMm } }
}

/** A wall height as typed (10'-0", 9 ft 6 in, 108", 9.5; in a metric model 3000, 2.4 m), in mm; or why it doesn't read as one. */
export function parseWallHeight(text: string, units: UnitSystem = 'imperial'): { readonly mm: number } | { readonly why: string } {
  if (units === 'metric') {
    const mm = parseLengthMm(text, units)
    if (mm === null || mm <= 0) return { why: `「${text.trim()}」无法识别为高度。请输入毫米或米：3000、2.4 m。` }
    return { mm: Math.round(mm * 10) / 10 }
  }
  // 10'-0": the dash between feet and inches is how heights are written, not a minus.
  const ft = parseFeet(text.replace(/'\s*-\s*/, "' "))
  if (ft === null || ft <= 0) return { why: `「${text.trim()}」无法识别为高度。请输入英尺英寸：10'-0"、9 ft 6 in、108"。` }
  return { mm: Math.round(ft * FT_MM * 10) / 10 }
}

/** A typed offset in feet and inches (millimetres in a metric model) as mm, or null. A leading minus is below; the dash between feet and inches is not. */
function typedMm(text: string, units: UnitSystem): number | null {
  if (units === 'metric') return parseLengthMm(text.trim(), units)
  const ft = parseFeet(text.trim().replace(/'\s*-\s*/, "' "))
  return ft === null ? null : ft * FT_MM
}

/** How tall a wall is, in words: one height, or the range a sloped or stepped top gives. */
function tallWords(el: BimElement, units: UnitSystem): string {
  if (el.kind !== 'wall') return ''
  const profile = el.bodyProfile
  if (!profile || profile.length < 2) return `${feetInches(el.height, units)} 高`
  const spans = profile.map((q) => q.topMm - q.baseMm)
  return `${feetInches(Math.min(...spans), units)} 至 ${feetInches(Math.max(...spans), units)} 高`
}

const offsetWords = (mm: number | undefined, from: string, units: UnitSystem): string => (mm ? `，距 ${from} ${feetInches(Math.abs(mm), units)}（${mm > 0 ? '上方' : '下方'}）` : '')

/** How to type an offset, in the model's units. */
const offsetHint = (units: UnitSystem, example: string): string => (units === 'metric' ? '请输入毫米，下方用负号：-150、0.3 m。' : `请输入英尺英寸，下方用负号：${example}。`)

/** A length box in the model's units that writes on Enter or when it loses focus; Esc puts back what is stored. */
function LengthBox({ id, label, testId, mm, units, disabled, onCommit }: { readonly id: string; readonly label: string; readonly testId: string; readonly mm: number; readonly units: UnitSystem; readonly disabled: boolean; readonly onCommit: (text: string) => void }): ReactNode {
  const shown = feetInches(mm, units)
  const [text, setText] = useState(shown)
  const [synced, setSynced] = useState(shown)
  if (synced !== shown) {
    setSynced(shown)
    setText(shown)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      onCommit(text)
    } else if (e.key === 'Escape') setText(shown)
  }
  return (
    <Input
      id={id}
      className="h-8 w-28"
      aria-label={label}
      data-testid={testId}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim() !== shown) onCommit(text)
      }}
      onKeyDown={onKey}
    />
  )
}

export function WallTopField({ model, el, submit, editBlocked, notify, tiesStored = true, surfacesStored = true }: Props): ReactNode {
  const [why, setWhy] = useState<string | null>(null)
  const units = unitSystemOf(model)
  const p = editableLinePlacement(el, model.elements)
  if (el.kind !== 'wall') return null
  const height = el.height
  const base = p ? model.elements[p.levelId] : undefined
  const baseZ = base?.kind === 'level' ? base.elevationMm : null
  const above = baseZ === null ? [] : elementsOfKind(model.elements, 'level').filter((l) => l.elevationMm > baseZ + 1).sort((a, b) => a.elevationMm - b.elevationMm)
  const top = topLevelOf(el, model.elements)
  const surface = p?.topSurface ? TOP_SURFACES.find((s) => s.to === p.topSurface?.to) : undefined
  const offsetMm = p?.topOffsetMm ?? p?.topSurface?.offsetMm ?? 0
  const blocked = editBlocked ?? (p ? null : '此墙体没有可用于测量顶边的楼层；请先将其移动到楼层上')
  const value = surface ? surfaceValue(surface.to) : top ? top.id : UNCONNECTED

  const send = (choice: WallTopChoice, label: string): void => {
    const command = wallTopCommand(model, el, choice)
    if (typeof command === 'string') {
      setWhy(command)
      return
    }
    const err = submit(command, label)
    if (err) {
      console.error('[WallTopField] wall top change refused', { elementId: el.id, err })
      setWhy(err)
      notify(err, 'error')
      return
    }
    setWhy(null)
  }
  const commitHeight = (text: string) => {
    const parsed = parseWallHeight(text, units)
    if ('why' in parsed) return setWhy(parsed.why)
    send({ heightMm: parsed.mm }, '设置墙高')
  }
  const commitOffset = (text: string) => {
    const mm = typedMm(text, units)
    if (mm === null) return setWhy(`「${text.trim()}」无法识别为偏移量。${offsetHint(units, `0'-6", 1 ft`)}`)
    if (surface) send({ surface: surface.to, offsetMm: mm }, '设置墙顶偏移')
    else if (top) send({ topLevelId: top.id, offsetMm: mm }, '设置墙顶偏移')
  }

  const words = why ??
    blocked ??
    (!tiesStored && !top
      ? OLD_SERVER
      : surface
        ? `延伸至${surface.words}${offsetWords(offsetMm, '它', units)}：${tallWords(el, units)}。将跟随${surface.follows}。`
        : top
          ? `延伸至${top.name}${offsetWords(offsetMm, top.name, units)}：${tallWords(el, units)}。当楼层或其自身移动时跟随${top.name}。`
          : above.length > 0
            ? `${tallWords(el, units)}，不绑定到楼层。选择「升至 ${above[0]?.name ?? '上方楼层'}」使其跟随该楼层${surfacesStored ? '，或延伸到上方楼板、天花或屋面' : ''}。`
            : `${tallWords(el, units)}。此楼层上方没有可延伸到的楼层。`) +
      (!surfacesStored && !why && !blocked ? ` ${OLD_SURFACE_SERVER}` : '')

  return (
    <Field data-testid="architecture-wall-top" data-top-level={top?.name ?? ''} data-top={surface ? surface.to : top ? 'level' : 'height'}>
      <FieldLabel htmlFor="architecture-wall-top">墙顶</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={value}
          disabled={blocked !== null}
          onValueChange={(v) => {
            setWhy(null)
            if (v === UNCONNECTED) send({ heightMm: height }, '解除墙体顶边绑定')
            else if (v.startsWith('surface:')) {
              const to = TOP_SURFACES.find((s) => surfaceValue(s.to) === v)
              if (to) send({ surface: to.to }, `将墙体延伸至${to.words}`)
            } else send({ topLevelId: v }, '将墙体延伸至楼层')
          }}
        >
          <SelectTrigger id="architecture-wall-top" aria-label="墙顶位置">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {above.length > 0 ? (
              <SelectGroup>
                {above.map((l) => (
                  <SelectItem key={l.id} value={l.id} disabled={!tiesStored}>
                    吸附到 {l.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null}
            <SelectSeparator />
            <SelectGroup>
              {TOP_SURFACES.map((s) => (
                <SelectItem key={s.to} value={surfaceValue(s.to)} disabled={!surfacesStored} data-testid={`architecture-wall-top-${s.to}`}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectSeparator />
            <SelectGroup>
              <SelectItem value={UNCONNECTED}>不连接（固定高度）</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        {top || surface ? (
          <LengthBox id="architecture-wall-top-offset" label="墙顶偏移" testId="architecture-wall-top-offset" mm={offsetMm} units={units} disabled={blocked !== null} onCommit={commitOffset} />
        ) : (
          <LengthBox id="architecture-wall-height" label="墙高" testId="architecture-wall-height" mm={height} units={units} disabled={blocked !== null} onCommit={commitHeight} />
        )}
      </div>
      <FieldDescription data-testid="architecture-wall-top-words">{words}</FieldDescription>
    </Field>
  )
}

export function WallBaseField({ model, el, submit, editBlocked, notify, surfacesStored = true }: Props): ReactNode {
  const [why, setWhy] = useState<string | null>(null)
  const units = unitSystemOf(model)
  const p = editableLinePlacement(el, model.elements)
  if (el.kind !== 'wall') return null
  const level = p ? model.elements[p.levelId] : undefined
  const levelName = level?.kind === 'level' ? level.name : '所在楼层'
  const onFloor = p?.baseSurface?.to === 'floor'
  const offsetMm = onFloor ? (p?.baseSurface?.offsetMm ?? 0) : (p?.startOffsetMm ?? 0)
  const blocked = editBlocked ?? (p ? null : '此墙体没有可站立的楼层；请先将其移动到楼层上')

  const send = (choice: WallBaseChoice, label: string): void => {
    const command = wallBaseCommand(model, el, choice)
    if (typeof command === 'string') {
      setWhy(command)
      return
    }
    const err = submit(command, label)
    if (err) {
      console.error('[WallBaseField] wall base change refused', { elementId: el.id, err })
      setWhy(err)
      notify(err, 'error')
      return
    }
    setWhy(null)
  }
  const commitOffset = (text: string) => {
    const mm = typedMm(text, units)
    if (mm === null) return setWhy(`「${text.trim()}」无法识别为偏移量。${offsetHint(units, `0'-6", -1 ft`)}`)
    send({ on: onFloor ? 'floor' : 'level', offsetMm: mm }, '设置墙底偏移')
  }
  const words =
    why ??
    blocked ??
    (onFloor
      ? `立于其下方楼板的顶面${offsetWords(offsetMm, '它', units)}，并随该楼板变化。`
      : `立于${levelName}${offsetWords(offsetMm, levelName, units)}。${surfacesStored ? '' : ` ${OLD_SURFACE_SERVER}`}`)

  return (
    <Field data-testid="architecture-wall-base" data-base={onFloor ? 'floor' : 'level'}>
      <FieldLabel htmlFor="architecture-wall-base">墙底</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={onFloor ? 'floor' : ON_LEVEL}
          disabled={blocked !== null}
          onValueChange={(v) => {
            setWhy(null)
            send({ on: v === 'floor' ? 'floor' : 'level' }, v === 'floor' ? '让墙体立于下方楼板顶面' : `让墙体立于 ${levelName}`)
          }}
        >
          <SelectTrigger id="architecture-wall-base" aria-label="墙的底边位置">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={ON_LEVEL}>立于 {levelName}</SelectItem>
              <SelectItem value="floor" disabled={!surfacesStored} data-testid="architecture-wall-base-floor">
                下方楼板顶面
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <LengthBox id="architecture-wall-base-offset" label="墙底偏移" testId="architecture-wall-base-offset" mm={offsetMm} units={units} disabled={blocked !== null} onCommit={commitOffset} />
      </div>
      <FieldDescription data-testid="architecture-wall-base-words">{words}</FieldDescription>
    </Field>
  )
}
