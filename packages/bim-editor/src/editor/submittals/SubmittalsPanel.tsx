'use client'

import { useMemo, useState } from 'react'
import { FilePlus2, FileStack, RefreshCw } from 'lucide-react'
import { isSubmittalRecord, SUBMITTAL_REVIEW_LABELS, SUBMITTAL_REVIEW_STATES, type ElementId, type ModelState, type SubmittalCommand } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Skeleton } from '../../ui/skeleton'
import { Textarea } from '../../ui/textarea'
import { submittalRows, type SubmittalItemRow, type SubmittalRow } from './submittal-rows'

export interface SubmittalsPanelProps {
  readonly model: ModelState | null
  readonly error?: string | null
  readonly onRetry?: () => void
  readonly canEdit: boolean
  readonly blockedReason: string
  /** The session's one edit path: the model's refusal in words, or null. */
  readonly submit: (command: SubmittalCommand, undoLabel: string) => string | null
  readonly selection: readonly ElementId[]
  readonly selectionLabel: string
}

type Reviewable = (typeof SUBMITTAL_REVIEW_STATES)[number]

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Building Model › rail › Submittals: product data and shop drawings offered
 * for elements or a type, reviewed item by item, beside the design. An
 * approved substitution is recorded as a difference from the design; the
 * design itself changes only through a branch (the element's Inspector badge
 * offers "Update design to match"). No dates, no prices.
 */
export function SubmittalsPanel({ model, error, onRetry, canEdit, blockedReason, submit, selection, selectionLabel }: SubmittalsPanelProps) {
  const rows = useMemo(() => (model ? submittalRows(model) : []), [model])
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [items, setItems] = useState('')
  const [substituting, setSubstituting] = useState<{ readonly row: SubmittalRow; readonly item: SubmittalItemRow } | null>(null)
  const [product, setProduct] = useState('')
  const [notes, setNotes] = useState('')
  const [responsible, setResponsible] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)

  const editReason = canEdit ? null : blockedReason
  const newReason = editReason ?? (selection.length === 0 ? '请先选择该提交单涉及的构件（或某一类型）。' : null)

  const send = (command: SubmittalCommand, label: string): boolean => {
    const refused = submit(command, label)
    setRefusal(refused)
    return refused === null
  }

  const closeNew = () => {
    setCreating(false)
    setTitle('')
    setItems('')
    setRefusal(null)
  }
  const closeSub = () => {
    setSubstituting(null)
    setProduct('')
    setNotes('')
    setResponsible('')
    setRefusal(null)
  }

  const saveNew = () => {
    const lines = items.split('\n').map((l) => l.trim()).filter(Boolean)
    const list = (lines.length > 0 ? lines : ['产品数据']).map((label, i) => ({ id: String(i + 1), label }))
    if (send({ type: 'add_submittal', submittalId: newId('sub'), title: title.trim(), offeredFor: { elementIds: [...selection] }, items: list }, '新建提交单')) closeNew()
  }

  const saveSub = () => {
    if (!substituting || !model) return
    const s: { readonly kind: string } | undefined = model.elements[substituting.row.id]
    const basis = isSubmittalRecord(s) ? s.submittal.offeredFor : null
    const ok = send(
      {
        type: 'record_divergence',
        divergenceId: newId('div'),
        designBasis: { ...(basis?.elementIds?.length ? { elementIds: [...basis.elementIds] } : {}), ...(basis?.typeIds?.length ? { typeIds: [...basis.typeIds] } : {}) },
        approvedProduct: { label: product.trim(), submittalId: substituting.row.id, itemId: substituting.item.id },
        notes: notes.trim(),
        ...(responsible.trim() ? { responsibleParty: { label: responsible.trim() } } : {}),
      },
      '记录经批准的替换',
    )
    if (ok) closeSub()
  }

  if (error)
    return (
      <Alert variant="destructive" data-testid="submittals-error">
        <AlertTitle>提交单未能加载</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span>{error}</span>
          {onRetry ? (
            <Button size="sm" variant="outline" onClick={onRetry}>
              <RefreshCw data-icon="inline-start" />
              重试
            </Button>
          ) : null}
        </AlertDescription>
      </Alert>
    )
  if (!model)
    return (
      <section aria-label="报批文件" aria-busy="true" className="flex flex-col gap-2" data-testid="submittals-panel">
        <span className="sr-only">正在加载提交单</span>
        <Skeleton className="h-8" />
      </section>
    )

  return (
    <section aria-label="报批文件" className="flex min-w-0 flex-col gap-2" data-testid="submittals-panel">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <FileStack className="size-4" /> 提交单
      </h3>
      <Button size="sm" className="self-start" onClick={() => setCreating(true)} disabled={newReason !== null} title={newReason ?? `为 ${selectionLabel} 新建提交单`} data-testid="submittals-new">
        <FilePlus2 data-icon="inline-start" />
        新建提交单
      </Button>
      {editReason ? <p className="text-xs text-muted-foreground">{editReason}</p> : null}
      {refusal && !creating && !substituting ? (
        <Alert variant="destructive" data-testid="submittals-refusal">
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      ) : null}
      {rows.length === 0 ? (
        <Empty className="border" data-testid="submittals-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileStack />
            </EmptyMedia>
            <EmptyTitle>尚无提交单</EmptyTitle>
            <EmptyDescription>先在平面图上选择提交单所涉及的对象，然后新建提交单。每项各自复核；设计保持不变。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ItemGroup className="gap-2">
          {rows.map((r) => (
            <Item key={r.id} variant="outline" size="sm" data-testid="submittals-row" data-submittal={r.id}>
              <ItemContent className="min-w-0">
                <ItemTitle className="flex flex-wrap items-center gap-2">
                  {r.title}
                  <Badge variant="outline">第 {r.revision} 版</Badge>
                </ItemTitle>
                <ItemDescription>
                  {r.about ? `供 ${r.about} 选用` : '供某一类型或要求选用'}
                  {r.submittedBy ? ` · 提交人：${r.submittedBy}` : ''}
                </ItemDescription>
                <ul className="mt-1 flex flex-col gap-1">
                  {r.items.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-2 text-xs" data-testid="submittals-item" data-item={i.id}>
                      <span className="min-w-0 flex-1">{i.label}</span>
                      <Select
                        value={i.state === 'pending' || SUBMITTAL_REVIEW_STATES.some((s) => s === i.state) ? i.state : undefined}
                        onValueChange={(v) => {
                          const state = SUBMITTAL_REVIEW_STATES.find((s) => s === v)
                          if (state) send({ type: 'review_submittal', submittalId: r.id, itemId: i.id, state }, `复核：${SUBMITTAL_REVIEW_LABELS[state]}`)
                        }}
                        disabled={editReason !== null}
                      >
                        <SelectTrigger size="sm" className="w-44" aria-label={`${i.label} 的复核`} title={editReason ?? undefined} data-testid="submittals-item-review">
                          <SelectValue placeholder={i.stateLabel} />
                        </SelectTrigger>
                        <SelectContent>
                          {SUBMITTAL_REVIEW_STATES.map((s: Reviewable) => (
                            <SelectItem key={s} value={s}>
                              {SUBMITTAL_REVIEW_LABELS[s]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {i.substituted ? (
                        <Badge variant="secondary">已批准的替换</Badge>
                      ) : i.state === 'approved' || i.state === 'approved_as_noted' ? (
                        <Button size="sm" variant="ghost" onClick={() => setSubstituting({ row: r, item: i })} disabled={editReason !== null} title={editReason ?? '记录经批准的产品与设计不同。设计本身不作变更。'} data-testid="submittals-substitution">
                          与设计不同
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>
      )}

      <Dialog open={creating} onOpenChange={(next) => !next && closeNew()}>
        <DialogContent data-testid="submittals-new-dialog">
          <DialogHeader>
            <DialogTitle>新建提交单</DialogTitle>
            <DialogDescription>供{selectionLabel || '所选对象'}使用。文件保留在项目的文件中；此记录所提交的内容及每项的复核状态。</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="submittal-title">标题</FieldLabel>
            <Input id="submittal-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="屋顶机组产品数据" data-testid="submittals-new-title" />
          </Field>
          <Field>
            <FieldLabel htmlFor="submittal-items">项目，每行一项</FieldLabel>
            <Textarea id="submittal-items" value={items} onChange={(e) => setItems(e.target.value)} placeholder={'产品数据\n接线图'} data-testid="submittals-new-items" />
            <FieldDescription>每项各自复核。留空则默认一项：产品数据。</FieldDescription>
          </Field>
          {refusal ? (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={closeNew}>
              取消
            </Button>
            <Button onClick={saveNew} disabled={title.trim() === ''} title={title.trim() === '' ? '请先填写标题。' : undefined} data-testid="submittals-new-save">
              保存提交单
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={substituting !== null} onOpenChange={(next) => !next && closeSub()}>
        <DialogContent data-testid="submittals-substitution-dialog">
          <DialogHeader>
            <DialogTitle>已批准的替换</DialogTitle>
            <DialogDescription>记录经批准的产品与设计不同。设计本身不作变更；如需更新，请在构件的属性面板中有意操作（会开启分支）。</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="substitution-product">经批准的产品</FieldLabel>
            <Input id="substitution-product" value={product} onChange={(e) => setProduct(e.target.value)} maxLength={200} placeholder="代用机组，制造商 B" data-testid="submittals-substitution-product" />
          </Field>
          <Field>
            <FieldLabel htmlFor="substitution-notes">备注</FieldLabel>
            <Textarea id="substitution-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </Field>
          <Field>
            <FieldLabel htmlFor="substitution-responsible">由谁负责此差异？（可选）</FieldLabel>
            <Input id="substitution-responsible" value={responsible} onChange={(e) => setResponsible(e.target.value)} maxLength={120} placeholder="承包商" />
          </Field>
          {refusal ? (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={closeSub}>
              取消
            </Button>
            <Button onClick={saveSub} disabled={product.trim() === ''} title={product.trim() === '' ? '请先填写经批准的产品名称。' : undefined} data-testid="submittals-substitution-save">
              记录替换
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
