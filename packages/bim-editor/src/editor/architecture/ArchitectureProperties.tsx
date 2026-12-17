'use client'

import { boundsRooms, elementsOfKind, elementValueSource, ROOM_BOUNDING_INSTANCE_KEY, starterElementTypes, unitSystemOf, type BimElement, type ElementTypeElement, type ModelState, type ParamValue } from '@permitzip/bim-kernel'
import { GLAZED_LEAF_KEY, resolveDoorOperation } from '@permitzip/bim-pack-architecture'
import { formatRating, ratingKindRow, ratingOf, ratingSourceOf } from '@permitzip/bim-kernel/rated-routes'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '../../ui/select'
import { Switch } from '../../ui/switch'
import type { SubmitCommand } from '../views-sheets/types'
import { EditTypeDialog, type NewTypeRequest } from './EditTypeDialog'
import { MaterialFinishPanel } from './MaterialFinishPanel'
import { instanceRatingField } from './type-fields'
import { doorFlipCommand } from './tools/door-flips'
import { typeDescription } from './tools/tool-types'
import { WallBaseField, WallTopField } from './WallTopField'
import { OpeningSillField } from './OpeningSillField'
import { feetText } from '../placement'

const TYPED_KINDS: ReadonlySet<string> = new Set(['wall', 'opening', 'slab', 'ceiling', 'column', 'beam'])
const ARCH_ADDON_KINDS: ReadonlySet<string> = new Set(['architecture.roof', 'architecture.stair', 'architecture.railing'])
const NO_TYPE = '__none__'
const NEW_TYPE = '__new__'
const DUPLICATE_TYPE = '__duplicate__'
const FIRE = 'fire_resistance'

/** What one selected wall, door, window or floor is called here. */
function noun(el: BimElement): string {
  if (el.kind === 'opening') {
    if (el.openingType === 'door') return '门'
    if (el.openingType === 'window') return '窗'
    return '洞口'
  }
  if (el.kind === 'slab') return '楼板'
  if (el.kind === 'wall') return '墙体'
  if (el.kind === 'column') return '柱'
  if (el.kind === 'beam') return '梁'
  if (el.kind === 'ceiling') return '天花'
  return el.kind
}

function typeIdOf(el: BimElement): string | null {
  return 'typeId' in el && typeof el.typeId === 'string' ? el.typeId : null
}

type Props = {
  readonly model: ModelState | null
  readonly selectedIds: readonly string[]
  readonly submit: SubmitCommand
  readonly editBlocked: string | null
  readonly notify: (message: string, kind?: 'info' | 'error') => void
  /** The model server stores wall tops tied to a level; absent: it does. */
  readonly tiesStored?: boolean
  /** The model server stores tops and bases bound to surfaces (`walls:surface_binding`); absent: it does. */
  readonly surfacesStored?: boolean
}

/**
 * The Architecture section of the properties panel for one selected wall,
 * door, window, floor or ceiling: its type (pick another, or make one with
 * New type… / Duplicate type…), its own fire rating over its type's, and,
 * for walls, whether it bounds rooms.
 */
export function ArchitectureProperties({ model, selectedIds, submit, editBlocked, notify, tiesStored = true, surfacesStored = true }: Props): ReactNode {
  const [making, setMaking] = useState<NewTypeRequest | null>(null)
  const el = model && selectedIds.length === 1 ? model.elements[selectedIds[0] ?? ''] : undefined
  if (!model || !el) return null
  if (ARCH_ADDON_KINDS.has(el.kind)) {
    return <ArchAddonInspector model={model} el={el} submit={submit} editBlocked={editBlocked} notify={notify} />
  }
  if (!TYPED_KINDS.has(el.kind)) return null
  const types = elementsOfKind(model.elements, 'element_type').filter((t) => !t.forKinds || t.forKinds.includes(el.kind))
  // Starter types the add-ons ship that the model doesn't have yet: picking one adds it with the change.
  const variant = el.kind === 'opening' ? el.openingType : undefined
  const starters = starterElementTypes().filter((r) => r.forKinds.includes(el.kind) && (r.variant === undefined || r.variant === variant) && !model.elements[r.id])
  const current = typeIdOf(el)
  const currentType = current ? model.elements[current] : undefined
  const ownType: ElementTypeElement | null = currentType?.kind === 'element_type' ? currentType : null
  const bounding = el.kind === 'wall' ? boundsRooms(el, model.elements) : null
  const what = noun(el)
  const blocked = editBlocked !== null
  return (
    <FieldGroup data-testid="architecture-properties">
      <Field>
        <FieldLabel htmlFor="architecture-type">类型</FieldLabel>
        <Select
          value={current ?? NO_TYPE}
          disabled={blocked}
          onValueChange={(v) => {
            if (v === NEW_TYPE || v === DUPLICATE_TYPE) {
              setMaking({ kind: el.kind, noun: what, from: v === DUPLICATE_TYPE ? ownType : null, assignTo: el.id })
              return
            }
            const err = submit({ type: 'set_element_type', elementIds: [el.id], typeId: v === NO_TYPE ? null : v }, `更改${what}的类型`)
            if (err) {
              console.error('[ArchitectureProperties] type change refused', { elementId: el.id, err })
              notify(err, 'error')
            }
          }}
        >
          <SelectTrigger id="architecture-type" aria-label={`${what}的类型`}>
            <SelectValue placeholder="无类型" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_TYPE}>无类型</SelectItem>
            {types.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
            {starters.map((r) => (
              <SelectItem key={r.id} value={r.id} data-testid="architecture-starter-type">
                {r.name}
              </SelectItem>
            ))}
            <SelectSeparator />
            <SelectItem value={NEW_TYPE} data-testid="architecture-new-type">
              新建类型…
            </SelectItem>
            {ownType ? (
              <SelectItem value={DUPLICATE_TYPE} data-testid="architecture-duplicate-type">
                复制类型…
              </SelectItem>
            ) : null}
          </SelectContent>
        </Select>
        {blocked ? (
          <FieldDescription>{editBlocked}</FieldDescription>
        ) : ownType ? (
          <FieldDescription data-testid="architecture-type-words">{typeDescription(ownType.id) ?? `${ownType.name}：本模型中创建的类型。点「编辑类型…」查看其构成。`}</FieldDescription>
        ) : types.length === 0 && starters.length === 0 ? (
          <FieldDescription>本模型中还没有{what}类型。类型是{what}的构成依据（耐火等级等）；在此菜单中选择「新建类型…」即可创建。</FieldDescription>
        ) : (
          <FieldDescription data-testid="architecture-type-words">尚无类型。类型是{what}的构成依据：可选择起始类型，或在此菜单中选择「新建类型…」创建自己的类型。</FieldDescription>
        )}
      </Field>
      {el.kind === 'wall' ? <WallTopField key={`top-${el.id}`} model={model} el={el} submit={submit} editBlocked={editBlocked} notify={notify} tiesStored={tiesStored} surfacesStored={surfacesStored} /> : null}
      {el.kind === 'wall' ? <WallBaseField key={`base-${el.id}`} model={model} el={el} submit={submit} editBlocked={editBlocked} notify={notify} surfacesStored={surfacesStored} /> : null}
      <MaterialField key={`mat-${el.id}`} model={model} el={el} what={what} submit={submit} editBlocked={editBlocked} notify={notify} />
      <FireRatingField key={el.id} model={model} el={el} type={ownType} what={what} submit={submit} editBlocked={editBlocked} notify={notify} />
      {bounding !== null ? (
        <Field orientation="horizontal">
          <Switch
            id="architecture-room-bounding"
            checked={bounding}
            disabled={blocked}
            onCheckedChange={(on) => {
              const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { [ROOM_BOUNDING_INSTANCE_KEY]: on } }, on ? '让墙体围合房间' : '停止墙体围合房间')
              if (err) {
                console.error('[ArchitectureProperties] room bounding refused', { elementId: el.id, err })
                notify(err, 'error')
              }
            }}
          />
          <FieldLabel htmlFor="architecture-room-bounding">围合房间</FieldLabel>
        </Field>
      ) : null}
      {el.kind === 'opening' && (el.openingType === 'door' || el.openingType === 'window') ? <OpeningSillField key={`sill-${el.id}`} model={model} el={el} submit={submit} editBlocked={editBlocked} notify={notify} /> : null}
      {el.kind === 'opening' && el.openingType === 'door' ? <DoorFlips model={model} el={el} submit={submit} editBlocked={editBlocked} notify={notify} /> : null}
      {making ? <EditTypeDialog model={model} create={making} submit={submit} editBlocked={editBlocked} onClose={() => setMaking(null)} /> : null}
    </FieldGroup>
  )
}

/**
 * The element's own fire rating: empty reads its type's; a value set here
 * wins over the type and says so, with a way back to the type's.
 */
function FireRatingField({ model, el, type, what, submit, editBlocked, notify }: { readonly model: ModelState; readonly el: BimElement; readonly type: ElementTypeElement | null; readonly what: string; readonly submit: SubmitCommand; readonly editBlocked: string | null; readonly notify: Props['notify'] }): ReactNode {
  const row = ratingKindRow(FIRE)
  const source = ratingSourceOf(model.elements, el, FIRE)
  const field = instanceRatingField(el, type)
  const ownKey = field?.key
  const own = ownKey ? elementValueSource(model.elements, el, ownKey) : null
  const ownValue = own?.from === 'instance' ? own.value : undefined
  const shown = ownValue === undefined || ownValue === null ? '' : String(ownValue)
  const [text, setText] = useState(shown)
  const [why, setWhy] = useState<string | null>(null)
  // Undo, another person's edit or the reset button changes the stored value: the box follows it.
  const [synced, setSynced] = useState(shown)
  if (synced !== shown) {
    setSynced(shown)
    setText(shown)
  }
  if (!row || !source || !field || !ownKey) {
    return (
      <Field orientation="horizontal">
        <FieldLabel>耐火等级</FieldLabel>
        <Badge variant="outline" data-testid="architecture-fire-rating">
          未评级
        </Badge>
      </Field>
    )
  }
  const words = (v: number | null) => (v === null ? '未评级' : formatRating(row, v))
  const typeWords = type ? `${type.name}：${words(source.typeValue)}` : null

  const write = (values: Record<string, ParamValue | null>, label: string): boolean => {
    const err = submit({ type: 'set_element_values', elementIds: [el.id], values }, label)
    if (err) {
      console.error('[ArchitectureProperties] fire rating refused', { elementId: el.id, err })
      notify(err, 'error')
      return false
    }
    return true
  }
  // Clearing every rating key the element sets puts its type's rating back.
  const clearOwn = (): Record<string, null> => Object.fromEntries(source.ownKeys.map((k) => [k, null]))

  const commit = () => {
    const t = text.trim()
    if (t === shown) return setWhy(null)
    if (t === '') {
      setWhy(null)
      if (source.ownKeys.length > 0) write(clearOwn(), `改用${what}类型的耐火等级`)
      return
    }
    let value: ParamValue
    if (field.control === 'number') {
      const n = Number(t)
      if (!Number.isFinite(n) || n < 0) return setWhy(`耐火等级需要输入小时数；"${t}" 不是有效数值。`)
      value = n
    } else value = t
    // Read it the way every check will before writing it, so a typo never lands as "not rated".
    const trial = { ...el, values: { ...('values' in el ? el.values : {}), [ownKey]: value } } as BimElement
    if (ratingOf(model.elements, trial, FIRE) === null && t !== '0') return setWhy(`"${t}" 无法识别为耐火等级。请输入小时或分钟，如：1、1 hr、90 min。`)
    setWhy(null)
    write({ ...clearOwn(), [ownKey]: value }, `设置${what}的耐火等级`)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    } else if (e.key === 'Escape') {
      setText(shown)
      setWhy(null)
    }
  }

  return (
    <Field data-testid="architecture-fire-rating-field" data-overrides-type={source.differsFromType ? 'true' : 'false'}>
      <FieldLabel htmlFor="architecture-fire-rating-input">耐火等级</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          id="architecture-fire-rating-input"
          className="h-8 w-28"
          value={text}
          disabled={editBlocked !== null}
          placeholder={source.typeValue !== null ? words(source.typeValue) : '未评级'}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={onKey}
          aria-describedby="architecture-fire-rating-words"
        />
        <Badge variant={source.value === null ? 'outline' : 'secondary'} data-testid="architecture-fire-rating">
          {words(source.value)}
        </Badge>
      </div>
      <FieldDescription id="architecture-fire-rating-words" data-testid="architecture-fire-rating-source">
        {why ??
          (source.differsFromType
            ? `与其类型不同${typeWords ? `（${typeWords}）` : ''}：此${what}的耐火等级优先。`
            : source.ownKeys.length > 0
              ? `此${what}自身的耐火等级。`
              : typeWords
                ? `来自其类型（${typeWords}）。输入耐火等级可设置此${what}自身的等级。`
                : `输入小时或分钟（1、1 hr、90 min）为此${what}评级。`)}
      </FieldDescription>
      {source.ownKeys.length > 0 && type ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="self-start"
          data-testid="architecture-fire-rating-reset"
          disabled={editBlocked !== null}
          onClick={() => {
            write(clearOwn(), `改用${what}类型的耐火等级`)
          }}
        >
          改用类型的耐火等级
        </Button>
      ) : null}
    </Field>
  )
}

/** Flip hinge (to the other jamb) and Flip swing (to the other side of the wall), as in Revit's flip arrows; the plan and 3D redraw from the edit. */
function DoorFlips({ model, el, submit, editBlocked, notify }: { readonly model: ModelState; readonly el: BimElement; readonly submit: SubmitCommand; readonly editBlocked: string | null; readonly notify: Props['notify'] }): ReactNode {
  const flip = (which: 'hinge' | 'swing') => {
    const command = doorFlipCommand(model.elements, el, which)
    if (typeof command === 'string') {
      notify(command, 'error')
      return
    }
    const err = submit(command, which === 'hinge' ? '翻转门的铰链' : '翻转门的开启方向')
    if (err) {
      console.error('[ArchitectureProperties] door flip refused', { elementId: el.id, which, err })
      notify(err, 'error')
    }
  }
  const op = resolveDoorOperation(el, model.elements)
  const glazing = elementValueSource(model.elements, el, GLAZED_LEAF_KEY)
  const setGlazing = (value: boolean | null) => {
    const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { [GLAZED_LEAF_KEY]: value } }, '更改门扇玻璃')
    if (err) notify(err, 'error')
  }
  const hingeWhy = typeof doorFlipCommand(model.elements, el, 'hinge') === 'string' ? '此门两侧门框均有门扇或为推拉门：没有可翻转的合页侧' : null
  return (
    <Field data-testid="architecture-door-flips">
      <FieldLabel>门</FieldLabel>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" data-testid="architecture-flip-hinge" disabled={editBlocked !== null || hingeWhy !== null} title={hingeWhy ?? undefined} onClick={() => flip('hinge')}>
          翻转合页
        </Button>
        <Button type="button" size="sm" variant="outline" data-testid="architecture-flip-swing" disabled={editBlocked !== null} onClick={() => flip('swing')}>
          翻转开启方向
        </Button>
      </div>
      {op === 'SINGLE_SWING_LEFT' || op === 'SINGLE_SWING_RIGHT' ? (
        <div className="flex items-center gap-2">
          <Switch id="architecture-glazed-leaf" disabled={editBlocked !== null} checked={glazing.value === true} onCheckedChange={setGlazing} />
          <FieldLabel htmlFor="architecture-glazed-leaf">玻璃门扇</FieldLabel>
          {glazing.from === 'instance' ? (
            <Button type="button" size="sm" variant="ghost" disabled={editBlocked !== null} onClick={() => setGlazing(null)}>重置</Button>
          ) : null}
        </div>
      ) : null}
      <FieldDescription>{editBlocked ?? hingeWhy ?? '合页：门扇悬挂的门框一侧。开启方向：门扇向墙体哪一侧开启。'}</FieldDescription>
    </Field>
  )
}

/** Material & assembly finish picker for walls, slabs, ceilings, roofs, columns, and openings. */
function MaterialField({ model, el, what, submit, editBlocked, notify }: { readonly model: ModelState; readonly el: BimElement; readonly what: string; readonly submit: SubmitCommand; readonly editBlocked: string | null; readonly notify: Props['notify'] }): ReactNode {
  return (
    <div data-testid="architecture-material" className="space-y-2">
      <MaterialFinishPanel
        model={model}
        el={el}
        what={what}
        submit={submit}
        editBlocked={editBlocked}
        notify={notify}
      />
      {el.kind === 'ceiling' ? (
        <FieldDescription>
          形式：<strong className="capitalize">{((el as { readonly form?: string }).form ?? 'flat').replace(/_/g, ' ')}</strong> —— 在 ACT 矿棉天花、涂装石膏或木格栅之间切换（上方）。
        </FieldDescription>
      ) : null}
    </div>
  )
}

/** Readout, live material picker & guidance for architectural add-on kinds (`architecture.roof`, `architecture.stair`, `architecture.railing`). */
function ArchAddonInspector({ model, el, submit, editBlocked, notify }: { readonly model: ModelState; readonly el: BimElement; readonly submit: SubmitCommand; readonly editBlocked: string | null; readonly notify: Props['notify'] }): ReactNode {
  if (String(el.kind) === 'architecture.railing') {
    const r = el as unknown as {
      readonly start?: { x: number; y: number }
      readonly end?: { x: number; y: number }
      readonly points?: readonly { x: number; y: number }[]
      readonly heightMm?: number
      readonly style?: string
      readonly handrail?: boolean
      readonly values?: Readonly<Record<string, unknown>>
    }
    const rawPath = r.values?.['architecture.railing_path']
    const parsedPath = typeof rawPath === 'string' && rawPath.includes(';')
      ? rawPath.split(';').map((s) => { const [xs, ys] = s.split(','); return { x: Number(xs), y: Number(ys) } }).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
      : null
    const pts = parsedPath && parsedPath.length >= 2 ? parsedPath : r.points && r.points.length >= 2 ? r.points : r.start && r.end ? [r.start, r.end] : []
    let lenMm = 0
    for (let i = 0; i < pts.length - 1; i++) lenMm += Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y)
    const currentStyle = String(r.values?.['architecture.railing_style'] ?? r.style ?? 'picket').toLowerCase()
    const heightMm = typeof r.values?.['architecture.railing_height_mm'] === 'number' ? Number(r.values['architecture.railing_height_mm']) : typeof r.heightMm === 'number' ? r.heightMm : 1067
    const heightPreset = heightMm >= 1040 ? '1067' : '914'
    const hasHandrail = typeof r.values?.['architecture.rail_handrail'] === 'boolean' ? Boolean(r.values['architecture.rail_handrail']) : r.handrail === true
    const blocked = editBlocked !== null
    const ibcGuardOk = heightMm >= 1065
    return (
      <FieldGroup data-testid="architecture-railing-properties">
        <Field>
          <FieldLabel htmlFor="architecture-railing-style">栏杆样式</FieldLabel>
          <Select
            value={currentStyle}
            disabled={blocked}
            onValueChange={(v) => {
              const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { 'architecture.railing_style': v } }, '更改栏杆样式')
              if (err) notify(err, 'error')
            }}
          >
            <SelectTrigger id="architecture-railing-style" aria-label="栏杆样式">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="glass">玻璃栏板（钢化 Low-E）</SelectItem>
              <SelectItem value="picket">金属竖杆（4&quot; 球体）</SelectItem>
              <SelectItem value="cable">水平不锈钢缆</SelectItem>
              <SelectItem value="horizontal_bar">水平横杆</SelectItem>
              <SelectItem value="solid">实体矮墙护栏</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="architecture-railing-height">防护栏高度</FieldLabel>
          <Select
            value={heightPreset}
            disabled={blocked}
            onValueChange={(v) => {
              const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { 'architecture.railing_height_mm': Number(v) } }, '更改栏杆高度')
              if (err) notify(err, 'error')
            }}
          >
            <SelectTrigger id="architecture-railing-height" aria-label="防护栏高度">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1067">42&quot; —— IBC 商业防护栏</SelectItem>
              <SelectItem value="914">36&quot; —— 住宅 / 楼梯扶手</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field orientation="horizontal">
          <FieldLabel htmlFor="architecture-railing-handrail">ADA 辅助扶手（36&quot;）</FieldLabel>
          <Switch
            id="architecture-railing-handrail"
            checked={hasHandrail}
            disabled={blocked}
            onCheckedChange={(checked) => {
              const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { 'architecture.rail_handrail': checked } }, '切换辅助扶手')
              if (err) notify(err, 'error')
            }}
          />
        </Field>
        <Field orientation="horizontal">
          <FieldLabel>总长度</FieldLabel>
          <Badge variant="outline">{feetText(lenMm, unitSystemOf(model))}</Badge>
        </Field>
        <Field orientation="horizontal">
          <FieldLabel>IBC 1015.3</FieldLabel>
          <Badge variant={ibcGuardOk ? 'outline' : 'destructive'}>{ibcGuardOk ? '42&quot; 商业防护达标' : '低于 42&quot; 商业标准'}</Badge>
        </Field>
        <MaterialField key={`mat-${el.id}`} model={model} el={el} what="栏杆" submit={submit} editBlocked={editBlocked} notify={notify} />
        <FieldDescription>
          栏杆在 2D 平面图、建筑剖面和 3D 视图中渲染立柱、扶手和填充，并以 <code>IfcRailing</code> 导出。
        </FieldDescription>
      </FieldGroup>
    )
  }
  if (String(el.kind) === 'architecture.roof') {
    const r = el as unknown as { readonly form?: string; readonly slopeRise?: number; readonly thicknessMm?: number; readonly baseOffsetMm?: number }
    const form = r.form ?? ((r.slopeRise ?? 0) > 0 ? 'shed' : 'flat')
    const pitch = typeof r.slopeRise === 'number' && r.slopeRise > 0 ? `${(Math.round(r.slopeRise * 120) / 10)} in 12` : '平顶（0 in 12）'
    return (
      <FieldGroup data-testid="architecture-roof-properties">
        <Field orientation="horizontal">
          <FieldLabel>屋顶形式</FieldLabel>
          <Badge variant="outline" className="capitalize">{form}</Badge>
        </Field>
        <Field orientation="horizontal">
          <FieldLabel>坡度</FieldLabel>
          <Badge variant="outline">{pitch}</Badge>
        </Field>
        <MaterialField key={`mat-${el.id}`} model={model} el={el} what="屋顶" submit={submit} editBlocked={editBlocked} notify={notify} />
        <FieldDescription>
          要将外墙干净地修剪至本屋顶底面，请选择任一墙体并设置 <strong>墙顶 → 屋顶</strong>。
        </FieldDescription>
      </FieldGroup>
    )
  }
  const s = el as unknown as {
    readonly start?: { x: number; y: number }
    readonly end?: { x: number; y: number }
    readonly widthMm?: number
    readonly form?: string
    readonly turn?: string
    readonly values?: Readonly<Record<string, unknown>>
  }
  const runMm = s.start && s.end ? Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y) : 0
  const currentForm = String(s.values?.['architecture.stair_form'] ?? s.form ?? 'straight').toLowerCase()
  const currentTurn = String(s.values?.['architecture.stair_turn'] ?? s.turn ?? 'right').toLowerCase()
  const blocked = editBlocked !== null
  return (
    <FieldGroup data-testid="architecture-stair-properties">
      <Field>
        <FieldLabel htmlFor="architecture-stair-form">梯段形式</FieldLabel>
        <Select
          value={currentForm}
          disabled={blocked}
          onValueChange={(v) => {
            const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { 'architecture.stair_form': v } }, '更改楼梯形式')
            if (err) notify(err, 'error')
          }}
        >
          <SelectTrigger id="architecture-stair-form" aria-label="楼梯形式">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="straight">直跑梯段</SelectItem>
            <SelectItem value="l_shape">L 形（90° 转角 + 平台）</SelectItem>
            <SelectItem value="u_shape">U 形（180° 折返 + 平台）</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      {currentForm !== 'straight' ? (
        <Field>
          <FieldLabel htmlFor="architecture-stair-turn">转向方向</FieldLabel>
          <Select
            value={currentTurn}
            disabled={blocked}
            onValueChange={(v) => {
              const err = submit({ type: 'set_element_values', elementIds: [el.id], values: { 'architecture.stair_turn': v } }, '更改楼梯转向')
              if (err) notify(err, 'error')
            }}
          >
            <SelectTrigger id="architecture-stair-turn" aria-label="楼梯转向方向">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="right">右转（顺时针）</SelectItem>
              <SelectItem value="left">左转（逆时针）</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      <Field orientation="horizontal">
        <FieldLabel>梯段长度</FieldLabel>
        <Badge variant="outline">{feetText(runMm, unitSystemOf(model))}</Badge>
      </Field>
      {typeof s.widthMm === 'number' ? (
        <Field orientation="horizontal">
          <FieldLabel>净宽</FieldLabel>
          <Badge variant="outline">{feetText(s.widthMm, unitSystemOf(model))}</Badge>
        </Field>
      ) : null}
      <MaterialField key={`mat-${el.id}`} model={model} el={el} what="楼梯" submit={submit} editBlocked={editBlocked} notify={notify} />
      <FieldDescription>
        符合 IBC/IRC 规范的楼梯（踏步不小于 11&quot;，收腰 3D 梯段 + 钢质护栏，中间楼梯平台，AIA 断线式平面图）。
      </FieldDescription>
    </FieldGroup>
  )
}
