'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { renderFieldBlock, type DrawingItem, type FieldBlockSpec, type ModelState, type SheetTableGraphics } from '@permitzip/bim-kernel'
import { calcSheetTemplate } from '@permitzip/bim-kernel/calc-sheets'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui/alert-dialog'
import { Button } from '../../ui/button'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { SheetTableGraphicsSection } from '../views-sheets/SheetTableGraphicsSection'
import { CalcSheetTable } from './CalcSheetTable'

const WATER_CURVE_CHOICES = [
  { id: 'model', label: '模型默认（IPC E103.3 / Hunter）' },
  { id: 'ipc_e_valve', label: 'IPC 表 E103.3（冲洗阀）' },
  { id: 'ipc_e_tank', label: 'IPC 表 E103.3（冲洗水箱）' },
  { id: 'ashrae_a', label: 'ASHRAE 曲线 A（餐厅）' },
  { id: 'ashrae_b', label: 'ASHRAE 曲线 B（医院 / 酒店）' },
  { id: 'ashrae_c', label: 'ASHRAE 曲线 C（公寓）' },
  { id: 'ashrae_d', label: 'ASHRAE 曲线 D（办公 / 学校）' },
] as const

/**
 * Properties of a calculation on a sheet: which calculation it is, its
 * freshness (Live / Matches SD issue / Changed since SD issue), configurable
 * calculation inputs when supported, and the sheet as it prints now with the
 * governing cell marked. Removing it confirms first; undo brings it back.
 */
export function CalcBlockProperties({
  item,
  block,
  model,
  canEdit,
  blockedReason,
  freshness,
  onEditOptions,
  onEditGraphics,
  onDelete,
}: {
  readonly item: DrawingItem
  readonly block: FieldBlockSpec
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly freshness: ReactNode
  readonly onEditOptions?: (nextOptions: Readonly<Record<string, string | number | boolean>>, label: string) => void
  readonly onEditGraphics?: (next: SheetTableGraphics | undefined, label: string) => void
  readonly onDelete: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const rendered = useMemo(() => renderFieldBlock(model, block), [model, block])
  const template = block.calc ? calcSheetTemplate(block.calc.template) : null
  const name = block.title ?? template?.label ?? '计算'
  const opts = (block.calc?.options ?? {}) as Readonly<Record<string, string | number | boolean>>
  const isWaterPressureLoss = block.calc?.template === 'water_pressure_loss'
  const updateOpt = (key: string, value: string | number | boolean | undefined, label: string) => {
    if (!onEditOptions) return
    const next: Record<string, string | number | boolean> = { ...opts }
    if (value === undefined || value === '' || value === 'model') delete next[key]
    else next[key] = value
    onEditOptions(next, label)
  }
  const parseOptionalPositive = (raw: string): number | undefined => {
    const trimmed = raw.trim()
    if (!trimmed) return undefined
    const n = Number(trimmed)
    return Number.isFinite(n) && n > 0 ? n : undefined
  }
  const remove = (
    <Button variant="outline" size="sm" disabled={!canEdit} onClick={() => setConfirm(true)} data-testid="calc-block-delete">
      <Trash2 data-icon="inline-start" />
      移除
    </Button>
  )
  return (
    <div className="flex flex-col gap-3" data-testid="calc-block-properties" data-item-id={item.id}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-medium">{name}</span>
          <span className="text-xs text-muted-foreground">{template ? `计算：${template.label}` : `本模型没有提供 ${block.calc?.template ?? ''} 计算的插件；它显示的是它上次能显示的内容。`}</span>
        </div>
        {freshness}
      </div>
      {isWaterPressureLoss && onEditOptions && (
        <div className="flex flex-col gap-2 rounded-md border p-2.5" data-testid="water-calc-inputs">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">计算输入</span>
          <Field>
            <FieldLabel htmlFor="calc-hunter-curve">需求曲线</FieldLabel>
            <Select
              value={typeof opts.hunterCurve === 'string' && opts.hunterCurve ? opts.hunterCurve : 'model'}
              onValueChange={(v) => updateOpt('hunterCurve', v, `设置 ${name} 的 Hunter 需求曲线`)}
              disabled={!canEdit}
            >
              <SelectTrigger id="calc-hunter-curve" size="sm" data-testid="calc-hunter-curve">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {WATER_CURVE_CHOICES.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-3 gap-1.5">
            <Field>
              <FieldLabel htmlFor="calc-supply-psi">静压（psi）</FieldLabel>
              <Input
                id="calc-supply-psi"
                type="number"
                step="1"
                placeholder="模型"
                disabled={!canEdit}
                defaultValue={typeof opts.supplyPsi === 'number' ? String(opts.supplyPsi) : ''}
                onBlur={(e) => updateOpt('supplyPsi', parseOptionalPositive(e.target.value), `设置 ${name} 的静压`)}
                className="h-7 text-xs"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="calc-max-vel">流速限值（fps）</FieldLabel>
              <Input
                id="calc-max-vel"
                type="number"
                step="0.5"
                placeholder="8"
                disabled={!canEdit}
                defaultValue={typeof opts.maxVelocityFps === 'number' ? String(opts.maxVelocityFps) : ''}
                onBlur={(e) => updateOpt('maxVelocityFps', parseOptionalPositive(e.target.value), `设置 ${name} 的流速限值`)}
                className="h-7 text-xs"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="calc-max-fric">损失上限（psi）</FieldLabel>
              <Input
                id="calc-max-fric"
                type="number"
                step="1"
                placeholder="15"
                disabled={!canEdit}
                defaultValue={typeof opts.maxFrictionPsi === 'number' ? String(opts.maxFrictionPsi) : ''}
                onBlur={(e) => updateOpt('maxFrictionPsi', parseOptionalPositive(e.target.value), `设置 ${name} 的摩擦损失上限`)}
                className="h-7 text-xs"
              />
            </Field>
          </div>
        </div>
      )}
      {onEditGraphics && (
        <SheetTableGraphicsSection
          graphics={block.graphics}
          canEdit={canEdit}
          defaults={{
            border: 'box',
            rowDivider: 'hairline',
            columnDivider: 'hairline',
            headerFill: 'light',
            zebraStripe: true,
            titleAlign: 'left',
            textSizeMm: 1.9,
            cellPaddingMm: 1.6,
          }}
          onChange={onEditGraphics}
        />
      )}
      <CalcSheetTable text={rendered.text} caption={`${name}：输入、查表与步骤`} />
      <div className="flex justify-end">
        {canEdit ? (
          remove
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span>{remove}</span>
            </TooltipTrigger>
            <TooltipContent>{blockedReason}</TooltipContent>
          </Tooltip>
        )}
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>从本图纸移除{name}？</AlertDialogTitle>
            <AlertDialogDescription>已发布的副本保留其原有内容。撤销可将其恢复。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirm(false)
                onDelete()
              }}
              data-testid="calc-block-delete-confirm"
            >
              移除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
