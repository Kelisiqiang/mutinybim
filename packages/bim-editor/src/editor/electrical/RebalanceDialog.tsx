'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, Scale } from 'lucide-react'
import { type ModelState } from '@permitzip/bim-kernel'
import { distributionEquipment, hasPositions, planRebalance } from '@permitzip/bim-pack-electrical'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import type { SubmitCommand } from '../views-sheets/types'

const va = (v: number) => `${Math.round(v).toLocaleString('en-US')} VA`

/**
 * Electrical › Balance phases: the slot moves that even out a panel's phases,
 * shown before anything changes (the same moves every time for the same
 * panel). Tick "Keep" on a circuit to leave it where it is; the moves are
 * worked out again without it. Apply saves every move as one undoable edit;
 * Esc or Cancel closes with nothing changed.
 */
export function RebalanceDialog({ model, initialPanelId, submit, onClose, onDone }: { readonly model: ModelState; readonly initialPanelId: string | null; readonly submit: SubmitCommand; readonly onClose: () => void; readonly onDone: (panelId: string) => void }) {
  const els = model.elements
  const panels = useMemo(() => distributionEquipment(els).filter((d) => hasPositions(d.kind)), [els])
  const [panelId, setPanelId] = useState<string>(() => (initialPanelId && panels.some((p) => p.id === initialPanelId) ? initialPanelId : (panels[0]?.id ?? '')))
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const plan = useMemo(() => (panelId ? planRebalance(els, panelId, { keep: [...keep] }) : null), [els, panelId, keep])
  const why = !panelId ? '请选择要平衡的配电箱。' : !plan ? '该配电箱没有可平衡的空位。' : plan.command ? null : plan.message
  const kept = useMemo(() => [...keep], [keep])

  const apply = () => {
    if (!plan?.command) return
    const refusal = submit(plan.command, `rebalance ${plan.panelName}`)
    if (refusal) return setError(refusal)
    onDone(panelId)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl" data-testid="rebalance-dialog">
        <DialogHeader>
          <DialogTitle>均衡配电箱的各相</DialogTitle>
          <DialogDescription>在空位之间移动回路，使 A、B、C 三相承载更均衡的负荷。每个回路上所接的设备不变，三极断路器和现有回路（改造工程）保持原位。此操作可撤销。</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="bm-rebalance-panel">配电箱</FieldLabel>
          <Select
            value={panelId}
            onValueChange={(v) => {
              setPanelId(v)
              setKeep(new Set())
              setError(null)
            }}
          >
            <SelectTrigger id="bm-rebalance-panel" data-testid="rebalance-panel-select">
              <SelectValue placeholder="选择配电箱" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {panels.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {p.system}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {plan && (
          <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="rebalance-phases">
            <span className="text-muted-foreground">当前</span>
            {plan.before.map((p) => (
              <Badge key={`b-${p.phase}`} variant="outline">
                {p.phase} {va(p.va)}
              </Badge>
            ))}
            <span className="text-muted-foreground">之后</span>
            {plan.after.map((p) => (
              <Badge key={`a-${p.phase}`} variant="secondary">
                {p.phase} {va(p.va)}
              </Badge>
            ))}
          </div>
        )}
        {plan && plan.moves.length + kept.length > 0 && (
          <div className="max-h-72 overflow-auto rounded-md border">
            <Table data-testid="rebalance-moves">
              <TableCaption className="sr-only">提议的空位移动</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>回路</TableHead>
                  <TableHead>移至</TableHead>
                  <TableHead>负荷</TableHead>
                  <TableHead>保留</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.moves.map((m) => (
                  <TableRow key={m.linkId} data-testid="rebalance-move">
                    <TableCell className="text-xs">
                      {m.from} <span className="text-muted-foreground">{m.description}</span>
                    </TableCell>
                    <TableCell className="text-xs">
                      {m.to} ({m.fromPhases.join('')} → {m.toPhases.join('')})
                    </TableCell>
                    <TableCell className="text-xs">{va(m.va)}</TableCell>
                    <TableCell>
                      <Checkbox aria-label={`保留 ${m.from} 不动`} checked={false} onCheckedChange={() => setKeep(new Set([...keep, m.linkId]))} />
                    </TableCell>
                  </TableRow>
                ))}
                {kept.map((id) => {
                  const l = els[id]
                  return (
                    <TableRow key={id} className="text-muted-foreground">
                      <TableCell className="text-xs" colSpan={3}>
                        {l?.kind === 'service_link' ? `${l.description || id}` : id}：保持原位
                      </TableCell>
                      <TableCell>
                        <Checkbox aria-label="允许再次移动" checked onCheckedChange={() => setKeep(new Set(kept.filter((k) => k !== id)))} />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {why ? (
          <Alert data-testid="rebalance-why">
            <CircleAlert />
            <AlertTitle>无可应用内容</AlertTitle>
            <AlertDescription>{why}</AlertDescription>
          </Alert>
        ) : (
          <FieldDescription data-testid="rebalance-summary">{plan?.message}</FieldDescription>
        )}
        {error && (
          <FieldDescription className="text-danger-600" role="alert">
            {error}
          </FieldDescription>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button onClick={apply} disabled={why !== null} title={why ?? undefined} data-testid="rebalance-apply">
            <Scale data-icon="inline-start" />
            应用 {plan?.moves.length ?? 0} 项移动{plan?.moves.length === 1 ? '' : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
