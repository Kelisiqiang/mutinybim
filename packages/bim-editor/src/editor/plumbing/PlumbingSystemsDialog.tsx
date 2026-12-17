'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, RotateCcw } from 'lucide-react'
import {
  SYSTEM_LINE_PATTERNS,
  SYSTEM_LINE_WEIGHTS,
  SYSTEM_PATTERN_LABEL,
  SYSTEM_WEIGHT_LABEL,
  elementsOfKind,
  serviceLabel,
  systemStyle,
  type Command,
  type MepSystem,
  type ModelState,
  type PipeSizingMode,
  type SystemLinePattern,
  type SystemLineWeight,
} from '@permitzip/bim-kernel'
import { BUILDING_TYPE_LABEL, DEMAND_CURVE_LABEL, PLUMBING_BUILDING_TYPES, PLUMBING_DEMAND_CURVES, type PlumbingBuildingType, type PlumbingDemandCurve, type PipeInsulationRow, type PlumbingSettingsEntry, GAS_FUEL_LABEL, gasFuelOf, projectPlumbingSettings } from '@permitzip/bim-pack-plumbing'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Switch } from '../../ui/switch'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui/tabs'
import type { SubmitCommand } from '../views-sheets/types'
import { PipeInsulationSchedule } from './PipeInsulationSchedule'

export type PlumbingSystemsTab = 'systems' | 'project' | 'insulation'

interface Props {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly tab: PlumbingSystemsTab
  readonly model: ModelState
  readonly editBlocked: string | null
  readonly submit: SubmitCommand
}

const PROJECT = '__project'
const BY_BUILDING = '__building'

/** The pipe systems in the model, by name. */
export function pipeSystems(model: Pick<ModelState, 'elements'>): readonly MepSystem[] {
  return elementsOfKind(model.elements, 'mep_system')
    .filter((s) => s.domain === 'pipe')
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** The command that saves the project's plumbing settings with `patch` applied. */
export function projectSettingsCommand(
  current: PlumbingSettingsEntry,
  patch: { readonly sizingMode?: PipeSizingMode; readonly buildingType?: PlumbingBuildingType | null; readonly demandCurve?: PlumbingDemandCurve | null; readonly pipeInsulation?: readonly PipeInsulationRow[] | null; readonly pipeInsulationSource?: string | null },
): Command {
  const buildingType = patch.buildingType === undefined ? current.buildingType : (patch.buildingType ?? undefined)
  const demandCurve = patch.demandCurve === undefined ? current.demandCurve : (patch.demandCurve ?? undefined)
  const pipeInsulation = patch.pipeInsulation === undefined ? current.pipeInsulation : (patch.pipeInsulation ?? undefined)
  const pipeInsulationSource = patch.pipeInsulationSource === undefined ? current.pipeInsulationSource : (patch.pipeInsulationSource ?? undefined)
  return {
    type: 'save_catalog_entry',
    entry: {
      type: 'plumbing_settings',
      name: 'Project',
      sizingMode: patch.sizingMode ?? current.sizingMode,
      ...(buildingType ? { buildingType } : {}),
      ...(demandCurve ? { demandCurve } : {}),
      ...(pipeInsulation && pipeInsulation.length > 0 ? { pipeInsulation: [...pipeInsulation] } : {}),
      ...(pipeInsulationSource ? { pipeInsulationSource } : {}),
    },
  }
}

/** Plumbing › Systems: each pipe system's look and sizing, and the project's auto-sizing and demand curve. */
export function PlumbingSystemsDialog({ open, onOpenChange, tab, model, editBlocked, submit }: Props) {
  const [current, setCurrent] = useState<PlumbingSystemsTab>(tab)
  const [error, setError] = useState<string | null>(null)
  const systems = useMemo(() => pipeSystems(model), [model])
  const settings = projectPlumbingSettings(model.elements)
  const send = (command: Command, label: string) => setError(submit(command, label))
  const canEdit = editBlocked === null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="plumbing-systems-dialog">
        <DialogHeader>
          <DialogTitle>管道系统</DialogTitle>
          <DialogDescription>每个管道系统在屏幕和图纸上的显示方式，以及管径是仅检查还是建模时自动应用。</DialogDescription>
        </DialogHeader>
        {editBlocked && (
          <Alert>
            <CircleAlert />
            <AlertTitle>仅查看</AlertTitle>
            <AlertDescription>{editBlocked}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" data-testid="plumbing-systems-error">
            <CircleAlert />
            <AlertTitle>未保存</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Tabs value={current} onValueChange={(v) => (v === 'systems' || v === 'project' || v === 'insulation') && setCurrent(v)}>
          <TabsList>
            <TabsTrigger value="systems">系统</TabsTrigger>
            <TabsTrigger value="project">项目</TabsTrigger>
            <TabsTrigger value="insulation" data-testid="plumbing-insulation-tab">
              保温
            </TabsTrigger>
          </TabsList>
          <TabsContent value="systems">
            {systems.length === 0 ? (
              <Empty className="border py-4">
                <EmptyHeader>
                  <EmptyTitle>暂无管道系统</EmptyTitle>
                  <EmptyDescription>路由管道（管道 › 路由管道）后，其系统会出现在这里，采用其标准样式：冷水蓝点划线、通风虚线、燃气长划线。</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table data-testid="plumbing-systems-table">
                <TableCaption className="sr-only">管道系统</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>系统</TableHead>
                    <TableHead>颜色</TableHead>
                    <TableHead>线型</TableHead>
                    <TableHead>线宽</TableHead>
                    <TableHead>自动计算</TableHead>
                    <TableHead>
                      <span className="sr-only">标准样式</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {systems.map((s) => (
                    <SystemRow key={s.id} system={s} projectMode={settings.sizingMode} canEdit={canEdit} send={send} />
                  ))}
                </TableBody>
              </Table>
            )}
          </TabsContent>
          <TabsContent value="project">
            <FieldGroup>
              <Field orientation="horizontal">
                <Switch id="plumbing-auto-size" checked={settings.sizingMode === 'auto'} disabled={!canEdit} onCheckedChange={(on) => send(projectSettingsCommand(settings, { sizingMode: on ? 'auto' : 'check' }), on ? '开启自动计算' : '关闭自动计算')} data-testid="plumbing-project-auto-size" />
                <FieldLabel htmlFor="plumbing-auto-size">管道自动计算</FieldLabel>
                <FieldDescription>{settings.sizingMode === 'auto' ? '开启：建议尺寸随建模应用，设定为「仅检查」的系统除外。' : '关闭：每根管都被检查并给出建议尺寸；在您接受之前不会有任何更改。'}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="plumbing-building-type">建筑类型</FieldLabel>
                <Select value={settings.buildingType ?? ''} disabled={!canEdit} onValueChange={(v) => (PLUMBING_BUILDING_TYPES as readonly string[]).includes(v) && send(projectSettingsCommand(settings, { buildingType: v as PlumbingBuildingType }), '设置建筑类型')}>
                  <SelectTrigger id="plumbing-building-type" size="sm" data-testid="plumbing-building-type">
                    <SelectValue placeholder="选择（餐厅、办公楼…）" />
                  </SelectTrigger>
                  <SelectContent>
                    {PLUMBING_BUILDING_TYPES.map((b) => (
                      <SelectItem key={b} value={b}>
                        {BUILDING_TYPE_LABEL[b]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>除非您另行选择，否则会据此选定需求曲线：餐厅 → ASHRAE 曲线 A，医院或酒店 → B，公寓 → C，办公楼或学校 → D。</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="plumbing-demand-curve">需求曲线</FieldLabel>
                <Select value={settings.demandCurve ?? BY_BUILDING} disabled={!canEdit} onValueChange={(v) => send(projectSettingsCommand(settings, { demandCurve: v === BY_BUILDING ? null : (v as PlumbingDemandCurve) }), '设置需求曲线')}>
                  <SelectTrigger id="plumbing-demand-curve" size="sm" data-testid="plumbing-project-demand-curve">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={BY_BUILDING}>按建筑类型</SelectItem>
                    {PLUMBING_DEMAND_CURVES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {DEMAND_CURVE_LABEL[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>给水管道计算时水供给洁具当量如何转为 gpm。系统可使用自己的（系统选项卡）。</FieldDescription>
              </Field>
            </FieldGroup>
          </TabsContent>
          <TabsContent value="insulation">
            <PipeInsulationSchedule
              model={model}
              settings={settings}
              systems={systems}
              canEdit={canEdit}
              send={send}
              saveSchedule={(rows, label, source) => send(projectSettingsCommand(settings, { pipeInsulation: rows, ...(source !== undefined ? { pipeInsulationSource: source } : {}) }), label)}
            />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

function SystemRow({ system, projectMode, canEdit, send }: { system: MepSystem; projectMode: PipeSizingMode; canEdit: boolean; send: (command: Command, label: string) => void }) {
  const style = systemStyle(system)
  const own = system.design?.pipe?.sizingMode
  const graphics = (patch: { colour?: string | null; pattern?: SystemLinePattern | null; weight?: SystemLineWeight | null }, label: string) => send({ type: 'set_system_graphics', systemId: system.id, ...patch }, `${label}：${system.name}`)
  const custom = style.overridden.colour || style.overridden.pattern || style.overridden.weight
  const fuel = gasFuelOf(system)
  return (
    <TableRow data-testid={`plumbing-system-${system.id}`}>
      <TableCell>
        <div className="font-medium">{system.name}</div>
        {fuel ? (
          <Select
            value={fuel}
            disabled={!canEdit}
            onValueChange={(v) => {
              if (v !== 'natural' && v !== 'propane') return
              send({ type: 'set_system_design', systemId: system.id, design: { pipe: { gasType: v } } }, `将 ${system.name} 设为${GAS_FUEL_LABEL[v].toLowerCase()}`)
            }}
          >
            <SelectTrigger size="sm" className="mt-1" aria-label={`${system.name} 的燃气类型`} title="设置计算此系统所用的燃气表，以及其标签、标记和明细表打印所用的词" data-testid="plumbing-system-fuel">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="natural">{GAS_FUEL_LABEL.natural}</SelectItem>
              <SelectItem value="propane">{GAS_FUEL_LABEL.propane}</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <div className="text-xs text-muted-foreground">{serviceLabel(system.systemKind)}</div>
        )}
      </TableCell>
      <TableCell>
        <Input type="color" aria-label={`${system.name} 的颜色`} className="h-8 w-12 p-1" value={style.colour} disabled={!canEdit} onChange={(e) => graphics({ colour: e.target.value }, '更改颜色')} data-testid="plumbing-system-colour" />
      </TableCell>
      <TableCell>
        <Select value={style.pattern} disabled={!canEdit} onValueChange={(v) => (SYSTEM_LINE_PATTERNS as readonly string[]).includes(v) && graphics({ pattern: v as SystemLinePattern }, 'change the line pattern')}>
          <SelectTrigger size="sm" aria-label={`${system.name} 的线型`} data-testid="plumbing-system-pattern">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SYSTEM_LINE_PATTERNS.map((p) => (
              <SelectItem key={p} value={p}>
                {SYSTEM_PATTERN_LABEL[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        <Select value={style.weight ?? 'standard'} disabled={!canEdit} onValueChange={(v) => graphics({ weight: v === 'standard' ? null : (v as SystemLineWeight) }, 'change the line weight')}>
          <SelectTrigger size="sm" aria-label={`${system.name} 的线宽`} data-testid="plumbing-system-weight">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="standard">标准</SelectItem>
            {SYSTEM_LINE_WEIGHTS.map((w) => (
              <SelectItem key={w} value={w}>
                {SYSTEM_WEIGHT_LABEL[w]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        <Select
          value={own ?? PROJECT}
          disabled={!canEdit}
          onValueChange={(v) => {
            if (v !== PROJECT && v !== 'check' && v !== 'auto') return
            const sizingMode: PipeSizingMode | null = v === PROJECT ? null : v
            const design = { pipe: { sizingMode } }
            send({ type: 'set_system_design', systemId: system.id, design }, `自动计算 ${system.name}`)
          }}
        >
          <SelectTrigger size="sm" aria-label={`自动计算 ${system.name}`} data-testid="plumbing-system-sizing">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={PROJECT}>按项目（{projectMode === 'auto' ? '开启' : '关闭'}）</SelectItem>
            <SelectItem value="check">关闭：仅检查</SelectItem>
            <SelectItem value="auto">开启：应用尺寸</SelectItem>
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        <Button variant="ghost" size="icon-sm" aria-label={`${system.name} 的标准样式`} title={custom ? '恢复为该类型系统的标准样式' : '已是标准样式'} disabled={!canEdit || !custom} onClick={() => graphics({ colour: null, pattern: null, weight: null }, '重置样式')}>
          <RotateCcw />
        </Button>
      </TableCell>
    </TableRow>
  )
}
