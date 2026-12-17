'use client'

import { CircleCheck, TriangleAlert } from 'lucide-react'
import type { PartImportReport } from '@permitzip/bim-kernel'
import { Badge } from '../../ui/badge'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'

/**
 * The connector report for one part type (round 9 J9): every bad connector,
 * named, with what to do next. Shown before a type is saved (Library ›
 * Import, Part editor › Check connectors). Saving is still allowed: the
 * problems show as issues wherever the type is placed.
 */
export function ConnectorReport({ report }: { readonly report: PartImportReport }) {
  if (report.connectorCount === 0) {
    return (
      <Empty className="border" data-testid="connector-report-none">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlert />
          </EmptyMedia>
          <EmptyTitle>无连接件</EmptyTitle>
          <EmptyDescription>{report.typeName} 没有连接件，因此无法与任何构件连接。请在连接此构件之前，在部件编辑器中添加连接件。</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  if (report.problems.length === 0) {
    return (
      <Empty className="border" data-testid="connector-report-clean">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CircleCheck />
          </EmptyMedia>
          <EmptyTitle>所有连接件均通过检查</EmptyTitle>
          <EmptyDescription>
            {report.connectorCount === 1 ? '它的唯一连接件' : `全部 ${report.connectorCount} 个连接件`}都有尺寸、离开构件的方向、系统，以及需要时的端部类型。
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <div className="flex flex-col gap-2" data-testid="connector-report-problems">
      <p className="text-sm">
        {report.problems.length === 1 ? '1 个连接件问题' : `${report.problems.length} 个连接件问题`}：{report.typeName}。仍可保存；问题会在其放置的任何位置显示为问题。
      </p>
      <ItemGroup className="gap-1" aria-label={`${report.typeName} 的连接件问题`}>
        {report.problems.map((p, i) => (
          <Item key={`${p.connectorId}-${p.check}-${i}`} variant="outline" size="sm">
            <ItemContent>
              <ItemTitle>
                <Badge variant="outline">{p.connectorLabel}</Badge>
                {p.message}
              </ItemTitle>
              <ItemDescription>{p.nextStep}</ItemDescription>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </div>
  )
}
