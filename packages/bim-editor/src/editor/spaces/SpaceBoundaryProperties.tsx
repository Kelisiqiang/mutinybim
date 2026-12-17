'use client'

import { useState } from 'react'
import {
  areaText,
  BOUNDARY_CONDITION_OVERRIDES,
  BOUNDARY_QUANTITY_KEYS,
  SPACE_EDGE_BOUNDARIES_KEY,
  SPACE_ROLE_KEY,
  SPACE_ROLES,
  boundingElementWords,
  encodeEdgeBoundaryOverrides,
  lengthText,
  measuredValue,
  parseEdgeBoundaryOverrides,
  resolveEdgeBoundaryOverride,
  spaceBoundaryFacts,
  spaceRoleOf,
  unitSystemOf,
  type BoundaryConditionOverride,
  type BoundaryFact,
  type Command,
  type ElementId,
  type ModelState,
  type Space,
  type SpaceRole,
  type UnitSystem,
} from '@permitzip/bim-kernel'
import { isPackRefusal } from '@permitzip/bim-kernel/packs'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableRow } from '../../ui/table'

const FT2_PER_M2 = 10.7639104
const AUTO_OVERRIDE = 'auto' as const

export const SPACE_ROLE_LABELS: Readonly<Record<SpaceRole, string>> = {
  occupied: '使用房间',
  void_open_to_below: '通空（向下通空）',
  plenum: '静压箱',
  shaft: '竖井',
  unconditioned: '非空调区',
}

export const BOUNDARY_OVERRIDE_LABELS: Readonly<Record<BoundaryConditionOverride | typeof AUTO_OVERRIDE, string>> = {
  auto: '自动（推断）',
  exterior: '外部',
  adiabatic: '绝热',
  air_boundary: '空气边界',
  interior_virtual: '内部虚拟',
}

/** Build the kernel command that updates `space.role` on a space element. */
export function buildSpaceRoleCommand(spaceId: ElementId, role: SpaceRole): Command {
  return {
    type: 'set_element_values',
    elementIds: [spaceId],
    values: { [SPACE_ROLE_KEY]: role },
  }
}

/**
 * Build the kernel command that sets or clears a single edge's explicit
 * `BoundaryConditionOverride` in `space.values[SPACE_EDGE_BOUNDARIES_KEY]`.
 */
export function buildEdgeBoundaryOverrideCommand(
  space: Pick<Space, 'id' | 'values'>,
  edgeKey: string,
  override: BoundaryConditionOverride | typeof AUTO_OVERRIDE,
  altKeysToClear: readonly string[] = [],
): Command {
  const next = new Map(parseEdgeBoundaryOverrides(space))
  for (const k of altKeysToClear) next.delete(k)
  if (override === AUTO_OVERRIDE) {
    next.delete(edgeKey)
  } else {
    next.set(edgeKey, override)
  }
  return {
    type: 'set_element_values',
    elementIds: [space.id],
    values: { [SPACE_EDGE_BOUNDARIES_KEY]: encodeEdgeBoundaryOverrides(next) },
  }
}

/** A length given in m, in the model's units: feet and inches, or millimetres in a metric model. */
export const boundaryLengthText = (m: number, units: UnitSystem = 'imperial'): string => lengthText(m * 1000, units)
/** An area given in m²: whole square feet, or m² in a metric model. */
export const boundaryAreaText = (m2: number, units: UnitSystem = 'imperial'): string => (units === 'metric' ? areaText(m2 * 1e6, units) : `${Math.round(m2 * FT2_PER_M2).toLocaleString('en-US')} sq ft`)

/** The boundary quantities in the order a person reads them, with their units. */
const QUANTITIES: ReadonlyArray<{ readonly key: string; readonly label: string; readonly show: (v: number, units: UnitSystem) => string }> = [
  { key: BOUNDARY_QUANTITY_KEYS.exteriorLength, label: '外墙长度', show: boundaryLengthText },
  { key: BOUNDARY_QUANTITY_KEYS.exteriorWallArea, label: '外墙面积（不含门窗）', show: boundaryAreaText },
  { key: BOUNDARY_QUANTITY_KEYS.interiorWallArea, label: '内墙面积（不含门）', show: boundaryAreaText },
  { key: BOUNDARY_QUANTITY_KEYS.windowArea, label: '窗面积', show: boundaryAreaText },
  { key: BOUNDARY_QUANTITY_KEYS.doorCount, label: '门数量', show: (v) => String(Math.round(v)) },
  { key: BOUNDARY_QUANTITY_KEYS.ratedLength, label: '防火等级墙长度', show: boundaryLengthText },
]

function beyondWords(model: ModelState, f: BoundaryFact): string {
  if (f.otherSide.kind === 'outside') return '外部'
  if (f.otherSide.kind === 'unknown') return '未知'
  if (f.otherSide.kind === 'adiabatic') return '绝热（无热传递）'
  if (f.otherSide.kind === 'air_boundary') return '空气边界'
  const s = model.elements[f.otherSide.spaceId]
  return s?.kind === 'space' ? [s.name, s.number].filter((t) => t.trim() !== '').join(' ') || '另一个空间' : '另一个空间'
}

export interface SpaceBoundaryPropertiesProps {
  readonly model: ModelState
  readonly spaceId: ElementId
  readonly onSelectElement?: (id: ElementId) => void
  /** Optional command dispatcher; when provided, space role and per-edge boundary overrides become editable. */
  readonly onDispatch?: (command: Command, label?: string) => string | null | void
  readonly canEdit?: boolean
  readonly blockedReason?: string
}

/**
 * A space's spatial role and "Bounded by walls" section: space role selector,
 * each edge with what bounds it, how long it is, what is beyond it, optional
 * per-edge boundary-condition override (`auto` / `exterior` / `adiabatic` /
 * `air_boundary` / `interior_virtual`), doors/windows in it (each row selects
 * its wall), and the boundary quantities. Stays cleanly read-only when
 * `onDispatch` is omitted.
 */
export function SpaceBoundaryProperties({
  model,
  spaceId,
  onSelectElement,
  onDispatch,
  canEdit,
  blockedReason,
}: SpaceBoundaryPropertiesProps) {
  const [error, setError] = useState<string | null>(null)
  const space = model.elements[spaceId]
  if (space?.kind !== 'space') return null

  const units = unitSystemOf(model)
  const role = spaceRoleOf(space)
  const editable = Boolean(onDispatch) && canEdit !== false
  const disabledReason = !editable ? (blockedReason ?? (onDispatch ? '无法编辑。' : undefined)) : undefined

  const dispatch = (command: Command, label: string) => {
    if (!onDispatch || !editable) return
    const refusal = onDispatch(command, label)
    setError(typeof refusal === 'string' && refusal.length > 0 ? refusal : null)
  }

  const roleSection = (
    <div className="flex flex-col gap-1" data-testid="space-role-section">
      {onDispatch ? (
        <Field>
          <FieldLabel htmlFor={`space-role-${spaceId}`}>空间用途</FieldLabel>
          <Select
            value={role}
            disabled={!editable}
            onValueChange={(next) => {
              const matched = SPACE_ROLES.find((r) => r === next)
              if (matched && matched !== role) {
                dispatch(buildSpaceRoleCommand(spaceId, matched), `设置空间用途为 ${SPACE_ROLE_LABELS[matched]}`)
              }
            }}
          >
            <SelectTrigger
              id={`space-role-${spaceId}`}
              size="sm"
              title={disabledReason}
              data-testid="space-role-select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {SPACE_ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {SPACE_ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {role === 'void_open_to_below' ? (
            <FieldDescription>
              不计入使用面积；与下方空间以空气边界垂直相连。
            </FieldDescription>
          ) : null}
        </Field>
      ) : (
        <div className="flex items-center justify-between gap-2 text-xs" data-testid="space-role-readout">
          <span className="text-muted-foreground">空间用途</span>
          <Badge variant="outline" className="text-[11px] font-normal">
            {SPACE_ROLE_LABELS[role]}
          </Badge>
        </div>
      )}
    </div>
  )

  if (space.bounds.kind !== 'bounded') {
    const how = space.bounds.kind === 'none' ? '尚未绘制' : space.origin.kind === 'traced' ? '在图纸上描图' : space.origin.kind === 'from_room' ? '来自房间' : '绘制'
    return (
      <section className="flex flex-col gap-2" aria-label="空间用途与边界">
        {roleSection}
        <p className="text-xs text-muted-foreground" data-testid="space-made-how">
          {how}。其轮廓不沿墙体生成；请用"由墙体生成房间"来列出围成它的构件。
        </p>
        {error ? (
          <p className="text-xs text-danger-600" role="alert" data-testid="space-boundary-error">
            {error}
          </p>
        ) : null}
      </section>
    )
  }

  const facts = spaceBoundaryFacts(model, spaceId)
  const list = isPackRefusal(facts) ? [] : facts
  const parsedOverrides = parseEdgeBoundaryOverrides(space)
  const elementCounts = new Map<string, number>()
  for (const f of list) {
    elementCounts.set(f.elementId, (elementCounts.get(f.elementId) ?? 0) + 1)
  }

  return (
    <section className="flex flex-col gap-2" aria-label="由墙体围成" data-testid="space-bounded-by">
      {roleSection}
      <h4 className="text-xs font-medium">由墙体围成{space.bounds.open ? '（不再封闭：请检查其墙体）' : ''}</h4>
      <ItemGroup>
        {list.map((f, i) => {
          const duplicateHost = (elementCounts.get(f.elementId) ?? 0) > 1
          const primaryKey = duplicateHost ? String(i) : f.elementId
          const altKeys = duplicateHost ? [f.elementId] : [String(i)]
          const explicitOverride = resolveEdgeBoundaryOverride(space, i, {
            segmentId: f.elementId,
            host: model.elements[f.elementId],
            parsedOverrides,
          })
          const currentValue: BoundaryConditionOverride | typeof AUTO_OVERRIDE = explicitOverride ?? AUTO_OVERRIDE
          return (
            <Item key={`${f.elementId}:${i}`} size="sm" variant="outline" data-testid="space-bounded-by-row" data-element={f.elementId}>
              <ItemContent className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ItemTitle>{f.virtual ? `分隔线 ${f.elementId}` : boundingElementWords(model.elements, f.elementId)}</ItemTitle>
                  {explicitOverride ? (
                    <Badge variant="secondary" className="h-4 px-1 text-[10px]" data-testid={`space-edge-override-badge-${i}`}>
                      {BOUNDARY_OVERRIDE_LABELS[explicitOverride]}
                    </Badge>
                  ) : null}
                </div>
                <ItemDescription>
                  {lengthText(f.lengthMm, units)} · 外侧: {beyondWords(model, f)}
                  {f.openings.length > 0 ? ` · ${f.openings.map((o) => o.label.toLowerCase()).join(', ')}` : ''}
                </ItemDescription>
                {onDispatch ? (
                  <div className="pt-1">
                    <Select
                      value={currentValue}
                      disabled={!editable}
                      onValueChange={(next) => {
                        const nextOverride: BoundaryConditionOverride | typeof AUTO_OVERRIDE =
                          next === AUTO_OVERRIDE
                            ? AUTO_OVERRIDE
                            : (BOUNDARY_CONDITION_OVERRIDES.find((o) => o === next) ?? AUTO_OVERRIDE)
                        if (nextOverride === currentValue) return
                        dispatch(
                          buildEdgeBoundaryOverrideCommand(space, primaryKey, nextOverride, altKeys),
                          `设置 ${f.elementId} 的边界条件为 ${BOUNDARY_OVERRIDE_LABELS[nextOverride]}`,
                        )
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        className="h-7 w-full text-xs"
                        aria-label={`第 ${i + 1} 条边的边界条件`}
                        title={disabledReason}
                        data-testid={`space-edge-override-${i}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={AUTO_OVERRIDE}>{BOUNDARY_OVERRIDE_LABELS.auto}</SelectItem>
                          {BOUNDARY_CONDITION_OVERRIDES.map((ov) => (
                            <SelectItem key={ov} value={ov}>
                              {BOUNDARY_OVERRIDE_LABELS[ov]}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
              </ItemContent>
              {onSelectElement ? (
                <ItemActions>
                  <Button size="sm" variant="ghost" onClick={() => onSelectElement(f.elementId)} aria-label={`选择 ${boundingElementWords(model.elements, f.elementId)}`}>
                    选择
                  </Button>
                </ItemActions>
              ) : null}
            </Item>
          )
        })}
      </ItemGroup>
      {error ? (
        <p className="text-xs text-danger-600" role="alert" data-testid="space-boundary-error">
          {error}
        </p>
      ) : null}
      <Table data-testid="space-boundary-quantities">
        <TableCaption className="sr-only">空间四周由墙体围合的部分</TableCaption>
        <TableBody>
          {QUANTITIES.map((q) => {
            const v = measuredValue(model.elements, spaceId, q.key)
            return (
              <TableRow key={q.key}>
                <TableCell className="text-xs">{q.label}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">{v === null ? '—' : q.show(v, units)}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </section>
  )
}
