'use client'

import { useMemo, useState, type ChangeEvent } from 'react'
import { CircleAlert, Gauge, ListRestart, Network } from 'lucide-react'
import { LOAD_CLASSES, modelLoadListText, modelLoadRows, parseEquipmentList, serviceCushionReading, serviceSize, type LoadClass, type ParsedEquipment } from '@permitzip/bim-pack-electrical'
import type { ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { Textarea } from '../../ui/textarea'
import type { NecRules } from './use-nec-rules'
import type { ServiceLayoutSeed } from './ServiceLayoutDialog'
import { CapacityTargetLine } from './CapacityTargetLine'
import type { CapacityTargets } from './use-capacity-targets'

const SYSTEMS = {
  '208-3': { voltage: 208, phases: 3, label: '120/208 V 3-phase', service: '208Y/120' },
  '480-3': { voltage: 480, phases: 3, label: '277/480 V 3-phase', service: '480Y/277' },
  '240-1': { voltage: 240, phases: 1, label: '120/240 V single-phase', service: '120/240' },
} as const
type SystemKey = keyof typeof SYSTEMS
const SYSTEM_KEYS: readonly SystemKey[] = ['208-3', '480-3', '240-1']
const isSystem = (v: string): v is SystemKey => SYSTEM_KEYS.some((k) => k === v)

const CLASS_WORD: Record<LoadClass, string> = { lighting: '照明', receptacle: '插座', kitchen: '厨房（220.56）', motor: '电机', hvac: '暖通空调', heating: '供暖', cooling: '制冷', other: '其他（100%）' }

/**
 * Electrical › Service size: before any layout, paste the kitchen
 * consultant's equipment schedule and the mechanical list (from a
 * spreadsheet, a CSV, or text copied out of a PDF). Each row shows its load
 * in VA, how it was read, and a suggested NEC load class from its words;
 * change any class that's wrong. The service size and the Article 220 trail
 * update as you do. Nothing in the model changes until you press Start a
 * service layout. The agent's bim_service_from_equipment_list gives the same answer.
 *
 * Fill from the model writes the planned equipment (the Equipment list, rooftop
 * units) and the electrical estimates on spaces into the list as rows, so the
 * connected total here is the one the service's Load summary shows once they
 * are circuited (82 kW = 342 A at 240 V on 7303).
 */
export function ServiceSizeDialog({ nec, model, onClose, onStartLayout, capacityTargets, canEdit = false }: { readonly nec: NecRules; readonly model?: ModelState | null; readonly onClose: () => void; readonly onStartLayout?: (seed: ServiceLayoutSeed) => void; readonly capacityTargets?: CapacityTargets; readonly canEdit?: boolean }) {
  const [textIn, setTextIn] = useState('')
  const [system, setSystem] = useState<SystemKey>('208-3')
  const [spare, setSpare] = useState('0')
  const [classes, setClasses] = useState<ReadonlyMap<number, LoadClass>>(new Map())
  const [fileError, setFileError] = useState<string | null>(null)
  const [fillNote, setFillNote] = useState<string | null>(null)
  const sys = SYSTEMS[system]
  const fromModel = useMemo(() => (model ? modelLoadRows(model) : []), [model])
  const fill = () => {
    setTextIn(modelLoadListText(fromModel))
    setClasses(new Map())
    const planned = fromModel.filter((r) => r.from === 'planned item').length
    setFillNote(`已从模型填充：${planned} 项计划设备${planned === 1 ? '' : '与'} ${fromModel.length - planned} 项估算${fromModel.length - planned === 1 ? '' : '。'}。可编辑任何行；模型不会改变。`)
  }
  const rows = useMemo<ParsedEquipment[]>(() => (nec.necEdition && textIn.trim() ? parseEquipmentList(nec.necEdition, textIn, { voltageV: sys.voltage, phases: sys.phases }) : []), [nec.necEdition, textIn, sys])
  const sparePct = Math.min(100, Math.max(0, Number(spare) || 0))
  const usable = rows.filter((r) => r.va !== null && r.va > 0)
  const result = useMemo(() => {
    if (!nec.necEdition || usable.length === 0) return null
    return serviceSize(nec.necEdition, { voltage_v: sys.voltage, phases: sys.phases, occupancy: 'other', spare_pct: sparePct, items: usable.map((r) => ({ label: [r.tag, r.description].filter(Boolean).join(' '), class: classes.get(r.line) ?? r.suggestedClass, va: r.va ?? 0, quantity: r.quantity })) })
  }, [nec.necEdition, usable, sys, sparePct, classes])
  const problems = rows.filter((r) => r.problem)

  const openFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFileError(null)
    file
      .text()
      .then((t) => setTextIn(t))
      .catch((err: unknown) => {
        console.error('[ServiceSizeDialog] reading the file failed', { name: file.name, err })
        setFileError(`无法读取 ${file.name}：${err instanceof Error ? err.message : String(err)}`)
      })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-4xl" data-testid="service-size-dialog">
        <DialogHeader>
          <DialogTitle>由设备清单确定供电容量</DialogTitle>
          <DialogDescription>粘贴厨房与机电设备清单（来自电子表格、CSV，或从 PDF 复制的文本）。核对每行的负荷类别；容量遵循 NEC 第 220 条。模型不会改变。</DialogDescription>
        </DialogHeader>
        {!nec.necEdition && (
          <Alert>
            <CircleAlert />
            <AlertTitle>无 NEC 版本</AlertTitle>
            <AlertDescription>{nec.label}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-3">
          <Field className="min-w-48 flex-1">
            <FieldLabel htmlFor="bm-service-system">供电系统</FieldLabel>
            <Select value={system} onValueChange={(v) => isSystem(v) && setSystem(v)}>
              <SelectTrigger id="bm-service-system" data-testid="service-system">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {SYSTEM_KEYS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {SYSTEMS[k].label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field className="w-36">
            <FieldLabel htmlFor="bm-service-spare">备用容量 (%)</FieldLabel>
            <Input id="bm-service-spare" type="number" min={0} max={100} value={spare} onChange={(e) => setSpare(e.target.value)} data-testid="service-spare" />
          </Field>
          <Field className="min-w-56 flex-1">
            <FieldLabel htmlFor="bm-service-file">或打开 CSV 或文本文件</FieldLabel>
            <Input id="bm-service-file" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" onChange={openFile} data-testid="service-file" />
            {fileError && (
              <FieldDescription className="text-danger-600" role="alert">
                {fileError}
              </FieldDescription>
            )}
          </Field>
        </div>
        {model !== undefined && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={fill} disabled={fromModel.length === 0} title={fromModel.length === 0 ? '暂无可填充内容：请先添加计划设备（设备清单）或空间上的估算。' : '用模型中已有的计划设备与估算替换清单'} data-testid="service-fill-from-model">
              <ListRestart data-icon="inline-start" />
              从模型填充{fromModel.length > 0 ? ` (${fromModel.length})` : ''}
            </Button>
            {fromModel.length === 0 ? (
              <FieldDescription>模型中尚无计划或估算：请先添加计划设备（设备清单）或空间上的估算。</FieldDescription>
            ) : (
              fillNote && <FieldDescription data-testid="service-fill-note">{fillNote}</FieldDescription>
            )}
          </div>
        )}
        <Field>
          <FieldLabel htmlFor="bm-service-text">设备清单</FieldLabel>
          <Textarea id="bm-service-text" rows={5} value={textIn} onChange={(e) => setTextIn(e.target.value)} placeholder={'K-10\tSandwich prep refrigerator\t1\t120\t1\t4.2 A\nK-14\tFryer, electric\t2\t208\t3\t17 kW'} data-testid="service-text" />
        </Field>
        {rows.length > 0 && (
          <div className="max-h-64 overflow-auto rounded-md border">
            <Table data-testid="service-rows">
              <TableCaption className="sr-only">从清单读取的设备</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>项目</TableHead>
                  <TableHead>数量</TableHead>
                  <TableHead>负荷</TableHead>
                  <TableHead>类别</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.line} data-testid="service-row">
                    <TableCell className="text-xs">
                      {r.tag && <span className="font-medium">{r.tag} </span>}
                      {r.description}
                      {r.problem && <span className="block text-danger-600">{r.problem}</span>}
                    </TableCell>
                    <TableCell className="text-xs">{r.quantity}</TableCell>
                    <TableCell className="text-xs">
                      {r.va === null ? '—' : `${r.va.toLocaleString('en-US')} VA`}
                      <span className="block text-muted-foreground">{r.vaBasis}</span>
                    </TableCell>
                    <TableCell className="text-xs">
                      <Select value={classes.get(r.line) ?? r.suggestedClass} onValueChange={(v) => { const c = LOAD_CLASSES.find((x) => x === v); if (c) setClasses(new Map([...classes, [r.line, c]])) }}>
                        <SelectTrigger size="sm" aria-label={`${r.tag || r.description} 的负荷类别`} data-testid={`service-class-${r.line}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {LOAD_CLASSES.map((c) => (
                              <SelectItem key={c} value={c}>
                                {CLASS_WORD[c]}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <span className="block text-muted-foreground">{classes.has(r.line) ? '您所选' : r.classBasis}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {problems.length > 0 && <FieldDescription className="text-warning-700">{problems.length} 行无法读取，已排除；请在清单中修正。</FieldDescription>}
        {result && (
          <Alert data-testid="service-result">
            <Gauge />
            <AlertTitle>
              供电：{result.detail.label}（需 {Math.round(result.detail.requiredA)} A）
            </AlertTitle>
            <AlertDescription>
              <p className="font-medium" data-testid="service-connected">
                连接负荷（所有负荷按 100%）：{(result.detail.connectedVa / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} kW = {Math.round(result.detail.connectedA)} A（{sys.voltage} V{sys.phases === 1 ? ' 单相' : ' 三相'}）
              </p>
              <CapacityTargetLine reading={serviceCushionReading({ demandA: result.detail.demand.sizingA, serviceA: result.detail.serviceA }, capacityTargets?.sources)} targets={capacityTargets} canEdit={canEdit} testId="service-cushion" />
              <ol className="list-decimal pl-4" data-testid="service-trail">
                {result.steps.map((s, i) => (
                  <li key={`${s.label}-${i}`}>
                    <span className="font-medium">{s.label}：</span> {s.detail}
                    {s.cite.length > 0 && <span className="text-muted-foreground">（{s.cite.map((c) => c.text).join('；')}）</span>}
                  </li>
                ))}
              </ol>
              <p className="text-muted-foreground">这是早期估算：请与公用事业公司确认，并在设计有了配电箱后进行完整计算。</p>
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            关闭
          </Button>
          {onStartLayout && result?.detail.serviceA && (
            <Button onClick={() => result.detail.serviceA && onStartLayout({ serviceA: result.detail.serviceA, system: sys.service })} data-testid="service-start-layout">
              <Network data-icon="inline-start" />
              开始 {result.detail.serviceA} A 供电布置
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
