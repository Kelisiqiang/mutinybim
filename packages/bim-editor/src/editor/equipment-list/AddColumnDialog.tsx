'use client'

import { useState } from 'react'
import { Columns3, Plus } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../ui/select'
import { Separator } from '../../ui/separator'
import { Spinner } from '../../ui/spinner'
import { NEW_FIELD_UNITS, type EquipmentLibrary, type NewFieldType } from './library-fields'
import type { EquipmentParameter, ParameterSource } from './parameters'

const SOURCE_LABELS: Readonly<Record<ParameterSource, string>> = { builtin: '内置', firm: '事务所库', project: '本项目' }

interface Props {
  readonly library: EquipmentLibrary
  /** Parameter names the list already shows. */
  readonly shown: ReadonlySet<string>
  /** Null when this person may change the model; otherwise why not. */
  readonly editBlocked: string | null
  readonly onClose: () => void
  /** Show the column (in the Equipment list schedule and the paste grid); null when shown, else why not. */
  readonly onAdd: (parameter: EquipmentParameter) => string | null
}

/**
 * Equipment list › Add column (decision 3): show a column the library
 * already has (the baseline, the firm's, this project's), or make a new
 * column for this project. Firm columns are made in Settings › MutinyBIM
 * library by a library editor; they appear here with no code change.
 */
export function AddColumnDialog({ library, shown, editBlocked, onClose, onAdd }: Props) {
  const available = library.parameters.filter((p) => !shown.has(p.name))
  const [pick, setPick] = useState('')
  const [label, setLabel] = useState('')
  const [type, setType] = useState<NewFieldType>('text')
  const [unit, setUnit] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const show = (p: EquipmentParameter | undefined) => {
    if (!p) return
    const refused = onAdd(p)
    if (refused) setProblem(refused)
    else onClose()
  }

  const create = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const made = await library.addProjectField({ label, type, ...(type === 'number' ? { unit } : {}) })
      if (!made.ok) {
        setProblem(made.message)
        return
      }
      show(made.parameter)
    } finally {
      setBusy(false)
    }
  }

  const newBlocked = editBlocked ?? (library.project.allowed ? null : (library.project.reason ?? "您无法为该项目的库添加列。"))
  const createWhy = newBlocked ?? (label.trim() === '' ? '请先为列命名。' : type === 'number' && unit === '' ? '请先选择单位。' : null)
  const bySource = (['project', 'firm', 'builtin'] as const).map((s) => ({ source: s, items: available.filter((p) => p.source === s) })).filter((g) => g.items.length > 0)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="equipment-add-column-dialog">
        <DialogHeader>
          <DialogTitle>为设备清单添加一列</DialogTitle>
          <DialogDescription>列即参数：添加后，其值会显示在明细表、检查器和标记中，粘贴的明细表也可以填充它。</DialogDescription>
        </DialogHeader>
        {library.status === 'loading' && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner data-icon="inline-start" />
            正在加载事务所库与本项目库的列…
          </p>
        )}
        {library.error && (
          <Alert variant="destructive" data-testid="equipment-columns-error">
            <AlertTitle>部分列缺失</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              {library.error}
              <Button size="sm" variant="outline" onClick={library.retry}>
                重试
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <FieldSet>
          <FieldLegend variant="label">来自库</FieldLegend>
          <FieldGroup className="gap-2">
            <Field>
              <FieldLabel htmlFor="bm-add-column-pick">列</FieldLabel>
              <Select value={pick || undefined} onValueChange={setPick} disabled={editBlocked !== null || available.length === 0}>
                <SelectTrigger id="bm-add-column-pick" data-testid="equipment-add-column-pick">
                  <SelectValue placeholder={available.length === 0 ? '库中每一列均已显示' : '选择列'} />
                </SelectTrigger>
                <SelectContent>
                  {bySource.map((g) => (
                    <SelectGroup key={g.source}>
                      <SelectLabel>{SOURCE_LABELS[g.source]}</SelectLabel>
                      {g.items.map((p) => (
                        <SelectItem key={p.name} value={p.name}>
                          {p.label}
                          {p.unit && p.unit !== '1' ? ` (${p.unit})` : ''}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>事务所库的列由库编辑者在「设置 › MutinyBIM 库」中添加。</FieldDescription>
            </Field>
            <Button size="sm" onClick={() => show(available.find((p) => p.name === pick))} disabled={editBlocked !== null || pick === ''} title={editBlocked ?? (pick === '' ? '请先选择列。' : undefined)} data-testid="equipment-add-column-show">
              <Columns3 data-icon="inline-start" />
              显示此列
            </Button>
          </FieldGroup>
        </FieldSet>
        <Separator />
        <FieldSet>
          <FieldLegend variant="label">为本项目新建列</FieldLegend>
          <FieldGroup className="gap-2">
            <Field>
              <FieldLabel htmlFor="bm-add-column-label">名称</FieldLabel>
              <Input id="bm-add-column-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="排风罩编号" disabled={newBlocked !== null} data-testid="equipment-add-column-label" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field>
                <FieldLabel htmlFor="bm-add-column-type">容纳</FieldLabel>
                <Select value={type} onValueChange={(v) => setType(v === 'number' || v === 'yes_no' ? v : 'text')} disabled={newBlocked !== null}>
                  <SelectTrigger id="bm-add-column-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="text">文本</SelectItem>
                      <SelectItem value="number">数字</SelectItem>
                      <SelectItem value="yes_no">是或否</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              {type === 'number' && (
                <Field>
                  <FieldLabel htmlFor="bm-add-column-unit">单位</FieldLabel>
                  <Select value={unit || undefined} onValueChange={setUnit} disabled={newBlocked !== null}>
                    <SelectTrigger id="bm-add-column-unit">
                      <SelectValue placeholder="选择" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {NEW_FIELD_UNITS.map((u) => (
                          <SelectItem key={u.unit} value={u.unit}>
                            {u.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            {newBlocked && (
              <FieldDescription data-testid="equipment-add-column-blocked">{newBlocked}</FieldDescription>
            )}
            <Button size="sm" variant="outline" onClick={() => void create()} disabled={createWhy !== null || busy} title={createWhy ?? undefined} data-testid="equipment-add-column-create">
              {busy ? <Spinner data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {busy ? '保存中…' : '创建此列'}
            </Button>
          </FieldGroup>
        </FieldSet>
        {problem && (
          <Alert variant="destructive" data-testid="equipment-add-column-problem">
            <AlertTitle>列未添加</AlertTitle>
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
