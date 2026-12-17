'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, Layers, ListOrdered, Save, Trash2 } from 'lucide-react'
import { type ModelState } from '@permitzip/bim-kernel'
import { checksCommand, draftOf, inchText, nameAllStacksCommand, saveStackCommand, stackBaseClearanceDiameters, stackSummary, stacksOf, type StackDraft, type StackView } from '@permitzip/bim-pack-plumbing'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { Switch } from '../../ui/switch'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { newId, type SubmitCommand } from '../views-sheets/types'

interface Props {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly model: ModelState
  /** Null when this person may edit; otherwise why not, in words. */
  readonly editBlocked: string | null
  readonly submit: SubmitCommand
}

/**
 * Systems › Stacks (ROADMAP P6): every sanitary, vent and storm
 * stack drawn in the model, read from the pipe (floors, size, running DFU,
 * offsets, rooms served), with the number and name a person gives it and the
 * tag it prints (`4"//S/K/L//19`). Also where the base-of-stack check is turned
 * on (STATUS decision 10: off until confirmed as code).
 */
export function StacksDialog({ open, onOpenChange, model, editBlocked, submit }: Props) {
  const list = useMemo(() => stacksOf(model.elements), [model])
  const checkOn = stackBaseClearanceDiameters(model.elements) !== null
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selected = list.stacks.find((s) => s.key === selectedKey) ?? list.stacks[0] ?? null
  const [draft, setDraft] = useState<{ readonly key: string; readonly value: StackDraft } | null>(null)
  const fields = selected ? (draft?.key === selected.key ? draft.value : draftOf(selected)) : null
  const [notice, setNotice] = useState<{ readonly kind: 'error' | 'info'; readonly text: string } | null>(null)
  const unnamed = list.stacks.filter((s) => !s.record).length

  const send = (command: Parameters<SubmitCommand>[0], label: string, done: string): boolean => {
    const refused = submit(command, label)
    if (refused) {
      console.error('[StacksDialog] the model refused the edit', { label, refused })
      setNotice({ kind: 'error', text: refused })
      return false
    }
    setNotice({ kind: 'info', text: done })
    return true
  }

  const nameAll = () => {
    const command = nameAllStacksCommand(model, list.stacks, newId)
    if (command) send(command, `为 ${unnamed} 个立管编号`, `已为 ${unnamed} 个立管编号。撤销可还原。`)
  }

  const save = (s: StackView) => {
    if (!fields) return
    const r = saveStackCommand(s, fields, newId)
    if ('refused' in r) {
      setNotice({ kind: 'error', text: r.refused })
      return
    }
    if (send(r.command, s.record ? `更改立管 ${s.number}` : '为此立管命名', '已保存。')) setDraft(null)
  }

  const removeName = (s: StackView) => {
    if (!s.record) return
    send({ type: 'delete_stacks', stackIds: [s.record.id] }, `移除立管 ${s.number} 的名称`, `立管 ${s.number} 现在没有编号；管道不变。`)
  }

  const setField = (key: keyof StackDraft, value: string) => {
    if (!selected || !fields) return
    setDraft({ key: selected.key, value: { ...fields, [key]: value } })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl" data-testid="stacks-dialog">
        <DialogHeader>
          <DialogTitle>立管</DialogTitle>
          <DialogDescription>模型中绘制的生活污水、通风和雨水立管。楼层、管径、洁具当量、偏移和房间从管道读取；您为每个立管指定编号。标记打印为管径 // 系统 / 房间 // 编号。</DialogDescription>
        </DialogHeader>
        {editBlocked && (
          <Alert data-testid="stacks-denied">
            <CircleAlert />
            <AlertTitle>您可以查看立管但不能更改</AlertTitle>
            <AlertDescription>{editBlocked}</AlertDescription>
          </Alert>
        )}
        <div className="flex items-start gap-3 rounded-md border p-3">
          <Switch id="bm-stack-base-check" checked={checkOn} disabled={editBlocked !== null} title={editBlocked ?? undefined} onCheckedChange={(on) => send(checksCommand(on), on ? '开启立管底部检查' : '关闭立管底部检查', on ? '立管底部或偏移弯头 3 个管径内的分支现显示在协调中。' : '立管底部检查已关闭。')} data-testid="stacks-base-check" />
          <div className="flex flex-col gap-1">
            <Label htmlFor="bm-stack-base-check">检查立管底部弯头附近的分支</Label>
            <p className="text-xs text-muted-foreground">立管转入总管或偏移的弯头处 3 个管径内不得有分支。这是一条确定规则而非规范条文，因此默认关闭，直到您开启。</p>
          </div>
        </div>
        {list.lost.map((l) => (
          <Alert key={l.record.id} variant="destructive" data-testid="stacks-lost">
            <CircleAlert />
            <AlertTitle>立管 {l.record.number} 失去其管道</AlertTitle>
            <AlertDescription>{l.reason}</AlertDescription>
          </Alert>
        ))}
        {list.stacks.length === 0 ? (
          <Empty className="border" data-testid="stacks-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Layers />
              </EmptyMedia>
              <EmptyTitle>尚无立管</EmptyTitle>
              <EmptyDescription>绘制穿过楼层向上延伸的生活污水、通风或雨水管道（管道 › 路由管道），它会在这里显示为待编号的立管。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
            <Table data-testid="stacks-table">
              <TableCaption className="sr-only">模型中的立管</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>编号</TableHead>
                  <TableHead>标记</TableHead>
                  <TableHead>系统</TableHead>
                  <TableHead>管路</TableHead>
                  <TableHead>房间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.stacks.map((s) => (
                  <TableRow key={s.key} data-testid="stacks-row" data-state={s.key === selected?.key ? 'selected' : undefined} className="cursor-pointer" onClick={() => setSelectedKey(s.key)}>
                    <TableCell>
                      <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setSelectedKey(s.key)} aria-label={`显示立管 ${s.number ?? '（未编号）'}`}>
                        {s.number ?? <Badge variant="outline">未编号</Badge>}
                      </Button>
                    </TableCell>
                    <TableCell className="font-mono text-xs" data-testid="stacks-tag">
                      {s.tag}
                    </TableCell>
                    <TableCell>{s.systemName}</TableCell>
                    <TableCell className="text-xs">{stackSummary(s)}</TableCell>
                    <TableCell className="text-xs">{s.rooms.length > 0 ? s.rooms.join(', ') : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {selected && fields && (
              <section className="flex flex-col gap-3" data-testid="stacks-detail" aria-label={`立管 ${selected.number ?? ''}`}>
                <div className="grid grid-cols-2 gap-2">
                  <Field>
                    <FieldLabel htmlFor="bm-stack-number">编号</FieldLabel>
                    <Input id="bm-stack-number" value={fields.number} placeholder="19" onChange={(e) => setField('number', e.target.value)} disabled={editBlocked !== null} data-testid="stacks-number" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="bm-stack-name">名称</FieldLabel>
                    <Input id="bm-stack-name" value={fields.name} placeholder="厨房立管" onChange={(e) => setField('name', e.target.value)} disabled={editBlocked !== null} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="bm-stack-system">系统字母</FieldLabel>
                    <Input id="bm-stack-system" value={fields.systemCode} placeholder={selected.systemCodeTyped ? '' : selected.systemCode} onChange={(e) => setField('systemCode', e.target.value)} disabled={editBlocked !== null} />
                    <FieldDescription>留空：{selected.systemCodeTyped ? '恢复为管道系统的' : `${selected.systemCode || '无'}，来自管道系统`}。</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="bm-stack-serves">房间代码</FieldLabel>
                    <Input id="bm-stack-serves" value={fields.serves} placeholder={selected.servesTyped ? '' : selected.servesCode} onChange={(e) => setField('serves', e.target.value)} disabled={editBlocked !== null} data-testid="stacks-serves" />
                    <FieldDescription>留空：{selected.servesTyped ? '恢复为其分支所达房间' : selected.servesCode ? `${selected.servesCode}，来自其分支所达房间` : '其分支上未发现房间'}。</FieldDescription>
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => save(selected)} disabled={editBlocked !== null} title={editBlocked ?? undefined} data-testid="stacks-save">
                    <Save data-icon="inline-start" />
                    {selected.record ? '保存' : '为此立管命名'}
                  </Button>
                  {selected.record && (
                    <Button size="sm" variant="outline" onClick={() => removeName(selected)} disabled={editBlocked !== null} title={editBlocked ?? undefined} data-testid="stacks-remove-name">
                      <Trash2 data-icon="inline-start" />
                      移除名称
                    </Button>
                  )}
                </div>
                <Table data-testid="stacks-floors">
                  <TableCaption>自下而上按楼层</TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>楼层</TableHead>
                      <TableHead className="text-right">管径</TableHead>
                      <TableHead className="text-right">DFU</TableHead>
                      <TableHead>偏移</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selected.floors.map((f) => (
                      <TableRow key={f.levelId}>
                        <TableCell>{f.levelName || '—'}</TableCell>
                        <TableCell className="text-right">{f.sizeIn !== null ? inchText(f.sizeIn) : '—'}</TableCell>
                        <TableCell className="text-right">{f.dfu ?? '—'}</TableCell>
                        <TableCell className="text-xs">{f.offsets.length > 0 ? f.offsets.map((o) => o.text).join('；') : '无'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </section>
            )}
          </div>
        )}
        {notice && (
          <Alert variant={notice.kind === 'error' ? 'destructive' : 'default'} data-testid="stacks-notice">
            <CircleAlert />
            <AlertTitle>{notice.kind === 'error' ? '未做任何更改' : '完成'}</AlertTitle>
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="stacks-close">
            关闭
          </Button>
          <Button onClick={nameAll} disabled={editBlocked !== null || unnamed === 0} title={editBlocked ?? (unnamed === 0 ? '每个立管都有编号。' : undefined)} data-testid="stacks-name-all">
            <ListOrdered data-icon="inline-start" />
            {unnamed > 0 ? `为 ${unnamed} 个立管编号` : '每个立管都有编号'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
