'use client'

import { useEffect, useMemo } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { type ModelState } from '@permitzip/bim-kernel'
import { electricalCheck, type CheckItem, type ElectricalLoadEngine } from '@permitzip/bim-pack-electrical'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '../../ui/item'

const ICON = { error: CircleAlert, warning: TriangleAlert, info: Info } as const
const WORD = { error: '必须修复', warning: '需检查', info: '提示' } as const

/**
 * Electrical › Check: everything that needs attention across the model, from
 * the same aggregation engine the panel view totals with (overloads, phase
 * unbalance, a bus above its feeding breaker, a voltage that no longer
 * matches, breakers against equipment nameplates, feeder types the catalog
 * lacks) plus loads on no circuit. Click an item to select what it is about;
 * Open panel shows its panel view. Esc closes.
 */
export function CheckPanel({ model, engine, rulesLabel, onSelect, onOpenPanel, onClose }: { readonly model: ModelState; readonly engine: ElectricalLoadEngine; readonly rulesLabel: string; readonly onSelect: (ids: readonly string[]) => void; readonly onOpenPanel: (panelId: string) => void; readonly onClose: () => void }) {
  const items = useMemo<CheckItem[]>(() => electricalCheck(engine, model), [engine, model])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const counts = { error: items.filter((i) => i.severity === 'error').length, warning: items.filter((i) => i.severity === 'warning').length }
  return (
    <section className="flex min-h-0 flex-col gap-2 p-3" aria-label="电气检查" data-testid="electrical-check">
      <header className="flex items-center gap-2">
        <h2 className="text-sm font-medium">电气检查</h2>
        {counts.error > 0 && <Badge variant="destructive">{counts.error} 项需修复</Badge>}
        {counts.warning > 0 && <Badge variant="outline">{counts.warning} 项需检查</Badge>}
        <span className="text-xs text-muted-foreground">{rulesLabel}</span>
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="关闭电气检查" onClick={onClose}>
          <X />
        </Button>
      </header>
      {items.length === 0 ? (
        <Empty className="border py-6" data-testid="electrical-check-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleCheck />
            </EmptyMedia>
            <EmptyTitle>无需关注的问题</EmptyTitle>
            <EmptyDescription>所有负荷均已接入回路，没有配电箱过载或不平衡，所有电压均匹配。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ItemGroup className="min-h-0 gap-1 overflow-y-auto">
          {items.map((item, i) => {
            const Icon = ICON[item.severity]
            return (
              <Item key={`${item.kind}-${i}`} variant="outline" size="sm" data-testid="electrical-check-item" data-kind={item.kind}>
                <ItemMedia variant="icon">
                  <Icon className={item.severity === 'error' ? 'text-danger-600' : item.severity === 'warning' ? 'text-warning-700' : 'text-muted-foreground'} />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle className="text-xs font-normal">{item.message}</ItemTitle>
                  <ItemDescription className="text-xs">{WORD[item.severity]}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button variant="outline" size="sm" disabled={item.elementIds.length === 0} title={item.elementIds.length === 0 ? '模型中没有可为此项选中的内容' : undefined} onClick={() => onSelect(item.elementIds)} data-testid="electrical-check-select">
                    选中{item.elementIds.length > 1 ? ` ${item.elementIds.length}` : ''}
                  </Button>
                  {item.panelId && (
                    <Button variant="ghost" size="sm" onClick={() => onOpenPanel(item.panelId as string)}>
                      打开配电箱
                    </Button>
                  )}
                </ItemActions>
              </Item>
            )
          })}
        </ItemGroup>
      )}
    </section>
  )
}
