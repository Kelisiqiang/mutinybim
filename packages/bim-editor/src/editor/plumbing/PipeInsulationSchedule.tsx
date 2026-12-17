'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { pipeInsulationPlan, STARTER_PIPE_INSULATION, STARTER_PIPE_INSULATION_SOURCE, type PipeInsulationRow, type PlumbingSettingsEntry } from '@permitzip/bim-pack-plumbing'
import { serviceLabel, type Command, type MepSystem, type ModelState, type SystemKind } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { FieldDescription } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'

/** The pipe systems an insulation schedule usually covers; any pipe kind can have a row. */
const INSULATED_KINDS: readonly SystemKind[] = ['domestic_hot_water', 'domestic_hot_water_return', 'domestic_cold_water', 'hydronic_supply', 'hydronic_return', 'storm', 'condensate']

const sizeWord = (v: number) => (v >= 48 ? '及以上' : `小于 ${v}"`)

interface Props {
  readonly model: ModelState
  readonly settings: PlumbingSettingsEntry
  readonly systems: readonly MepSystem[]
  readonly canEdit: boolean
  readonly send: (command: Command, label: string) => void
  /** Save the schedule (and its source; null clears it, absent keeps it). */
  readonly saveSchedule: (rows: readonly PipeInsulationRow[], label: string, source?: string | null) => void
}

/**
 * Plumbing › Systems › Insulation: the project's pipe insulation schedule
 * (thickness by system and pipe size), and one button per system that puts
 * it on every pipe of that system (one undo). The adopted energy code's
 * table isn't in the code library, so the rows are the project's own; a
 * starter from PermitZIP's issued schedule is offered, marked to verify.
 */
export function PipeInsulationSchedule({ model, settings, systems, canEdit, send, saveSchedule: save }: Props) {
  const rows = settings.pipeInsulation ?? []
  const [kind, setKind] = useState<SystemKind>('domestic_hot_water')
  const edit = (i: number, patch: Partial<PipeInsulationRow>) => save(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)), '更改管道保温明细表')
  const blocked = canEdit ? undefined : '仅查看：此模型无法在此编辑'
  if (rows.length === 0) {
    return (
      <Empty className="border py-4" data-testid="pipe-insulation-empty">
        <EmptyHeader>
          <EmptyTitle>暂无管道保温明细表</EmptyTitle>
          <EmptyDescription>能源规范的管道保温表不在规范库中。可从 PermitZIP 的已发布明细表开始（105–140 °F 热水：小于 1-1/2&quot; 用 1&quot;，1-1/2&quot; 及以上用 1-1/2&quot;），并对照所采用的能源规范核对，或添加自己的行。</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" disabled={!canEdit} title={blocked} onClick={() => save(STARTER_PIPE_INSULATION, '开始管道保温明细表', STARTER_PIPE_INSULATION_SOURCE)} data-testid="pipe-insulation-starter">
            从 PermitZIP 的明细表开始
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <div className="flex flex-col gap-3" data-testid="pipe-insulation-schedule">
      {settings.pipeInsulationSource && <FieldDescription>来源：{settings.pipeInsulationSource}</FieldDescription>}
      <Table>
        <TableCaption className="sr-only">管道保温明细表</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>系统</TableHead>
            <TableHead>管径</TableHead>
            <TableHead>保温厚度（英寸）</TableHead>
            <TableHead>材料</TableHead>
            <TableHead>
              <span className="sr-only">移除</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={`${r.systemKinds.join(',')}:${r.belowNominalIn}:${i}`} data-testid="pipe-insulation-row">
              <TableCell className="text-xs">{r.systemKinds.map((k) => serviceLabel(k)).join(', ')}</TableCell>
              <TableCell>
                <Input aria-label="小于此管径的管（英寸）" inputMode="decimal" className="h-8 w-20" defaultValue={String(r.belowNominalIn)} disabled={!canEdit} onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== r.belowNominalIn && edit(i, { belowNominalIn: Number(e.target.value) })} />
                <span className="ml-1 text-xs text-muted-foreground">{sizeWord(r.belowNominalIn)}</span>
              </TableCell>
              <TableCell>
                <Input aria-label="保温厚度（英寸）" inputMode="decimal" className="h-8 w-20" defaultValue={String(r.thicknessIn)} disabled={!canEdit} onBlur={(e) => Number(e.target.value) >= 0 && Number(e.target.value) !== r.thicknessIn && edit(i, { thicknessIn: Number(e.target.value) })} data-testid="pipe-insulation-thickness" />
              </TableCell>
              <TableCell className="text-xs">{r.material ?? '—'}</TableCell>
              <TableCell>
                <Button variant="ghost" size="icon-sm" aria-label="移除此行" disabled={!canEdit} onClick={() => save(rows.filter((_r, k) => k !== i), '移除管道保温行')}>
                  <Trash2 />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex items-center gap-2">
        <Select value={kind} onValueChange={(v) => setKind(v as SystemKind)} disabled={!canEdit}>
          <SelectTrigger size="sm" aria-label="新行的系统">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {INSULATED_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {serviceLabel(k)}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" disabled={!canEdit} title={blocked} onClick={() => save([...rows, { systemKinds: [kind], belowNominalIn: 48, thicknessIn: 1 }], '添加管道保温行')}>
          <Plus data-icon="inline-start" />
          添加行
        </Button>
      </div>
      <ItemGroup className="gap-1">
        {systems.map((s) => {
          const plan = pipeInsulationPlan(model, s.id)
          const why = 'reason' in plan ? plan.reason : plan.pieces.length === 0 ? '每根管已按明细表保温' : null
          return (
            <Item key={s.id} size="sm" variant="outline" data-testid={`pipe-insulation-system-${s.id}`}>
              <ItemContent>
                <ItemTitle className="text-sm">{s.name}</ItemTitle>
                <ItemDescription className="text-xs">{'reason' in plan ? '此系统无对应行' : plan.pieces.length === 0 ? '已是最新' : `${plan.pieces.length} 根管待更改`}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canEdit || why !== null}
                  title={blocked ?? why ?? undefined}
                  onClick={() => {
                    if ('reason' in plan) return
                    send({ type: 'set_pipe_insulation', systemId: s.id, label: `按明细表为 ${s.name} 的 ${plan.pieces.length} 根管设置保温`.slice(0, 160), pieces: plan.pieces.map((p) => ({ segmentId: p.segmentId, insulation: p.insulation })) }, `为 ${s.name} 设置保温`)
                  }}
                  data-testid="pipe-insulation-apply"
                >
                  应用
                </Button>
              </ItemActions>
            </Item>
          )
        })}
      </ItemGroup>
      <FieldDescription className="text-xs">「应用」将该明细表一次性应用到该系统的每根管上；撤销会移除它。单根管仍可在其属性中手动设置。</FieldDescription>
    </div>
  )
}
