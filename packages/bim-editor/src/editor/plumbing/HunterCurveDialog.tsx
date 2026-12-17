'use client'

import { useMemo } from 'react'
import { CircleAlert } from 'lucide-react'
import { hunterChart } from '@permitzip/bim-pack-plumbing'
import type { ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { FieldDescription } from '../../ui/field'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { HunterCurveChart } from './HunterCurveChart'

/** Plumbing › Sizing › Hunter curve: the demand curves and where each domestic water system falls on its curve, live from the model. */
export function HunterCurveDialog({ open, onOpenChange, model }: { open: boolean; onOpenChange: (open: boolean) => void; model: ModelState }) {
  const chart = useMemo(() => hunterChart(model), [model])
  const curveLabel = new Map(chart.curves.map((c) => [c.id, c.label]))
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl" data-testid="hunter-curve-dialog">
        <DialogHeader>
          <DialogTitle>{chart.title}</DialogTitle>
          <DialogDescription>各曲线按洁具当量估算的需水量，以及每个给水系统的设计点：源头处的洁具当量和曲线在此读取的 gpm。</DialogDescription>
        </DialogHeader>
        <HunterCurveChart chart={chart} />
        {chart.points.length === 0 ? (
          <Empty className="border py-3">
            <EmptyHeader>
              <EmptyTitle>暂无设计点</EmptyTitle>
              <EmptyDescription>将生活给水管道以水供给洁具当量路由到洁具或负荷点，每个系统的点就会出现在其曲线上。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table data-testid="hunter-curve-points">
            <TableCaption className="sr-only">设计点</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>系统</TableHead>
                <TableHead>曲线</TableHead>
                <TableHead className="text-right">洁具当量合计</TableHead>
                <TableHead className="text-right">流量合计 gpm</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {chart.points.map((p) => (
                <TableRow key={p.systemId}>
                  <TableCell>{p.systemName}</TableCell>
                  <TableCell>{curveLabel.get(p.curveId) ?? p.curveId}</TableCell>
                  <TableCell className="text-right">{p.wsfu}</TableCell>
                  <TableCell className="text-right">{p.gpm}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {chart.missing.map((m) => (
          <Alert key={m.systemName}>
            <CircleAlert />
            <AlertTitle>{m.systemName} 没有需求曲线</AlertTitle>
            <AlertDescription>{m.reason}</AlertDescription>
          </Alert>
        ))}
        <FieldDescription className="text-xs">{chart.source}。在「管道 › 分析 › 需求曲线」中选择曲线，或在「管道 › 系统」中按系统选择。</FieldDescription>
      </DialogContent>
    </Dialog>
  )
}
