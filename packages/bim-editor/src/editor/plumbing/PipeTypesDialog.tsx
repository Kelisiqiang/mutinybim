'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, Copy, Save, Trash2 } from 'lucide-react'
import {
  fittingFamilies,
  PIPE_MATERIALS,
  pipeProducts,
  SYSTEM_KINDS,
  pipeFamilyOf,
  serviceLabel,
  type Command,
  type FittingSlot,
  type ModelState,
  type PipeMaterial,
  type SystemKind,
} from '@permitzip/bim-kernel'
import { pipeTypeFittings, pipeTypeMismatch, pipeTypeSchema, pipeTypeSummary, type PipeTypeEntry, projectPipeTypes } from '@permitzip/bim-pack-plumbing'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../ui/alert-dialog'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import type { SubmitCommand } from '../views-sheets/types'

interface Props {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly model: ModelState
  readonly editBlocked: string | null
  readonly submit: SubmitCommand
}

const MATERIAL_LABEL: Readonly<Record<PipeMaterial, string>> = {
  copper: '铜',
  pex: 'PEX',
  cpvc: 'CPVC',
  cast_iron: '铸铁',
  pvc: 'PVC',
  abs: 'ABS',
  steel: '钢',
  black_steel: '黑钢',
  galvanized: '镀锌钢',
  pp_r: 'PP-R',
  csst: 'CSST',
  pe: '聚乙烯（PE）',
}

/** Every piped system the service registry in force sizes (water, drainage, gas, vent), grease and indirect waste included; read when asked, after the host installs its add-ons. */
function pipedKinds(): readonly SystemKind[] {
  return SYSTEM_KINDS.filter((k) => pipeFamilyOf(k) !== null)
}

interface Form {
  readonly name: string
  readonly description: string
  readonly material: PipeMaterial
  readonly spec: string
  readonly minIn: string
  readonly maxIn: string
  readonly systemKinds: readonly SystemKind[]
  readonly fittings: Partial<Record<FittingSlot, string>>
  readonly note: string
}

function formOf(t: PipeTypeEntry): Form {
  return { name: t.name, description: t.description, material: t.material, spec: t.spec ?? '', minIn: t.minIn === undefined ? '' : String(t.minIn), maxIn: t.maxIn === undefined ? '' : String(t.maxIn), systemKinds: t.systemKinds, fittings: t.fittings, note: t.note }
}

/** The record a form saves, or why it can't (the kernel's schema says what's wrong). */
export function pipeTypeFromForm(f: Form): PipeTypeEntry | string {
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v))
  const parsed = pipeTypeSchema.safeParse({
    type: 'pipe_type',
    name: f.name,
    description: f.description,
    material: f.material,
    ...(f.spec ? { spec: f.spec } : {}),
    ...(num(f.minIn) !== undefined ? { minIn: num(f.minIn) } : {}),
    ...(num(f.maxIn) !== undefined ? { maxIn: num(f.maxIn) } : {}),
    systemKinds: f.systemKinds,
    fittings: f.fittings,
    note: f.note,
  })
  if (parsed.success) return parsed.data
  const i = parsed.error.issues[0]
  return i ? `${String(i.path[i.path.length - 1] ?? '值')}：${i.message}` : '缺少内容。'
}

/** Plumbing › Pipe types: the firm's types and this project's, each with the fittings its material takes. */
export function PipeTypesDialog({ open, onOpenChange, model, editBlocked, submit }: Props) {
  const records = useMemo(() => projectPipeTypes(model), [model])
  const [selected, setSelected] = useState<string | null>(records[0]?.entry.name ?? null)
  const record = records.find((r) => r.entry.name === selected) ?? null
  const [form, setForm] = useState<Form | null>(record ? formOf(record.entry) : null)
  const [replaces, setReplaces] = useState<string | null>(record?.entry.name ?? null)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const pick = (name: string) => {
    const r = records.find((x) => x.entry.name === name)
    if (!r) return
    setSelected(name)
    setForm(formOf(r.entry))
    setReplaces(r.saved ? r.entry.name : null)
    setError(null)
  }
  const send = (command: Command, label: string) => {
    const refusal = submit(command, label)
    setError(refusal)
    return refusal === null
  }
  const entry = form ? pipeTypeFromForm(form) : null
  const saveBlocked = editBlocked ?? (form && form.name.trim() === '' ? 'Give it a name (DW-PEX).' : typeof entry === 'string' ? entry : null)
  const fittingKind: SystemKind | null = typeof entry === 'string' || !entry ? null : (entry.systemKinds[0] ?? pipedKinds().find((k) => pipeTypeMismatch(entry, k) === null) ?? null)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl" data-testid="pipe-types-dialog">
        <DialogHeader>
          <DialogTitle>管道类型</DialogTitle>
          <DialogDescription>每根管道的材质、它所涵盖的管径及其可接受的管件。除非另行选择，管件跟随材质。</DialogDescription>
        </DialogHeader>
        {error && (
          <Alert variant="destructive" data-testid="pipe-types-error">
            <CircleAlert />
            <AlertTitle>未保存</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <Table data-testid="pipe-types-table">
            <TableCaption className="sr-only">管道类型</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>类型</TableHead>
                <TableHead>材质</TableHead>
                <TableHead>来源</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((r) => (
                <TableRow key={r.entry.name} data-state={r.entry.name === selected ? 'selected' : undefined} className="cursor-pointer" onClick={() => pick(r.entry.name)} data-testid={`pipe-type-${r.entry.name}`}>
                  <TableCell className="font-medium">{r.entry.name}</TableCell>
                  <TableCell>{MATERIAL_LABEL[r.entry.material]}</TableCell>
                  <TableCell>{r.saved ? <Badge variant="secondary">本工程</Badge> : <Badge variant="outline">企业库</Badge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {form && (
            <div className="flex flex-col gap-3">
              <FieldGroup>
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel htmlFor="pipe-type-name">名称</FieldLabel>
                    <Input id="pipe-type-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="pipe-type-name" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pipe-type-material">材质</FieldLabel>
                    <Select value={form.material} onValueChange={(v) => (PIPE_MATERIALS as readonly string[]).includes(v) && setForm({ ...form, material: v as PipeMaterial, spec: '', fittings: {} })}>
                      <SelectTrigger id="pipe-type-material" size="sm" data-testid="pipe-type-material">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PIPE_MATERIALS.map((m) => (
                          <SelectItem key={m} value={m}>
                            {MATERIAL_LABEL[m]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="pipe-type-description">描述</FieldLabel>
                  <Input id="pipe-type-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </Field>
                <div className="grid grid-cols-3 gap-3">
                  <Field>
                    <FieldLabel htmlFor="pipe-type-spec">产品标准</FieldLabel>
                    <Select value={form.spec || 'usual'} onValueChange={(v) => setForm({ ...form, spec: v === 'usual' ? '' : v })}>
                      <SelectTrigger id="pipe-type-spec" size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="usual">材质常用规格</SelectItem>
                        {pipeProducts().filter((s) => s.materialId === form.material).map((s) => (
                          <SelectItem key={s.id} value={s.spec}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pipe-type-min">最小（英寸）</FieldLabel>
                    <Input id="pipe-type-min" inputMode="decimal" value={form.minIn} onChange={(e) => setForm({ ...form, minIn: e.target.value })} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pipe-type-max">最大（英寸）</FieldLabel>
                    <Input id="pipe-type-max" inputMode="decimal" value={form.maxIn} onChange={(e) => setForm({ ...form, maxIn: e.target.value })} />
                  </Field>
                </div>
                <FieldSet>
                  <FieldLegend variant="label">承载</FieldLegend>
                  <FieldDescription>不勾选任何项：材质适配的任何系统。</FieldDescription>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                    {pipedKinds().map((k) => (
                      <Field key={k} orientation="horizontal">
                        <Checkbox id={`pipe-type-kind-${k}`} checked={form.systemKinds.includes(k)} onCheckedChange={(on) => setForm({ ...form, systemKinds: on === true ? [...form.systemKinds, k] : form.systemKinds.filter((x) => x !== k) })} />
                        <FieldLabel htmlFor={`pipe-type-kind-${k}`} className="font-normal">
                          {serviceLabel(k)}
                        </FieldLabel>
                      </Field>
                    ))}
                  </div>
                </FieldSet>
              </FieldGroup>
              {typeof entry !== 'string' && entry && fittingKind && <FittingsTable entry={entry} kind={fittingKind} onPick={(slot, family) => setForm({ ...form, fittings: family ? { ...form.fittings, [slot]: family } : Object.fromEntries(Object.entries(form.fittings).filter(([s]) => s !== slot)) })} />}
              {typeof entry !== 'string' && entry && <p className="text-xs text-muted-foreground">{pipeTypeSummary(entry)}</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {record?.saved && (
                  <Button variant="ghost" disabled={editBlocked !== null} title={editBlocked ?? undefined} onClick={() => setConfirmDelete(true)} data-testid="pipe-type-delete">
                    <Trash2 />
                    {record.overridesBuiltin ? '恢复为企业库类型' : '删除'}
                  </Button>
                )}
                <Button variant="outline" disabled={editBlocked !== null} title={editBlocked ?? '由此类型创建新类型'} onClick={() => { setForm({ ...form, name: `${form.name} 副本` }); setReplaces(null) }}>
                  <Copy />
                  复制
                </Button>
                <Button
                  disabled={saveBlocked !== null}
                  title={saveBlocked ?? undefined}
                  onClick={() => {
                    if (typeof entry === 'string' || !entry) return
                    if (send({ type: 'save_catalog_entry', entry, ...(replaces && replaces.toUpperCase() !== entry.name.toUpperCase() ? { replaces } : {}) }, `保存管道类型 ${entry.name}`)) {
                      setSelected(entry.name)
                      setReplaces(entry.name)
                    }
                  }}
                  data-testid="pipe-type-save"
                >
                  <Save />
                  {record?.saved ? '保存' : '保存为本工程'}
                </Button>
              </div>
              {saveBlocked && editBlocked === null && <p className="text-right text-xs text-muted-foreground">{saveBlocked}</p>}
            </div>
          )}
        </div>
        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{record?.overridesBuiltin ? `恢复为企业库的 ${record.entry.name}？` : `删除 ${record?.entry.name ?? '此类型'}？`}</AlertDialogTitle>
              <AlertDialogDescription>本工程对它的更改会消失。可以撤销此操作。</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>保留</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (!record) return
                  if (send({ type: 'delete_catalog_entry', entryType: 'pipe_type', name: record.entry.name }, `删除管道类型 ${record.entry.name}`)) setReplaces(null)
                }}
              >
                {record?.overridesBuiltin ? '恢复' : '删除'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}

function FittingsTable({ entry, kind, onPick }: { entry: PipeTypeEntry; kind: SystemKind; onPick: (slot: FittingSlot, family: string | null) => void }) {
  const rows = pipeTypeFittings(entry, kind)
  const byMaterial = pipeTypeFittings({ ...entry, fittings: {} }, kind)
  const service = pipeFamilyOf(kind)
  const candidates = fittingFamilies().filter((f) => f.pipe && f.pipe.materials.includes(entry.material) && service !== null && f.pipe.services.includes(service))
  return (
    <Table data-testid="pipe-type-fittings">
      <TableCaption className="text-left text-xs">{serviceLabel(kind).toLowerCase()} 在 {MATERIAL_LABEL[entry.material]} 中的管件</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>位置</TableHead>
          <TableHead>管件</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.slot}>
            <TableCell className="text-xs">{r.label}</TableCell>
            <TableCell>
              <Select value={r.picked ? r.familyId : 'material'} onValueChange={(v) => onPick(r.slot, v === 'material' ? null : v)}>
                <SelectTrigger size="sm" aria-label={`${r.label} 的管件`} data-testid={`pipe-type-fitting-${r.slot}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="material">{`${byMaterial.find((x) => x.slot === r.slot)?.familyName ?? r.familyName}（跟随材质）`}</SelectItem>
                  {candidates.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
