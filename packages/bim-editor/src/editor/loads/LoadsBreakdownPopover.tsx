'use client'

import { useMemo, useState } from 'react'
import { ChartNoAxesColumn, ListTree, MousePointerClick } from 'lucide-react'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from '../../ui/popover'
import { Separator } from '../../ui/separator'
import type { ElementId } from '@permitzip/bim-kernel'
import type { LoadsBreakdown } from './loads-breakdown'

/** Rows shown per list; the rest are in the Loads list. */
const ROWS_SHOWN = 40

interface Props {
  /** The chip's words ("Water and drainage: 0 of 35 piped · Gas: 0 of 5 piped"). */
  readonly chip: string
  /** Read only while the popover is open (the engine is incremental; this is a read, not a recount). */
  readonly breakdown: () => LoadsBreakdown
  /** Select these in the model; the refusal in words, or null. */
  readonly onSelect: (ids: readonly ElementId[], label: string) => void
  readonly onOpenList: () => void
  /** Why the Loads list can't be opened (it has to be made and editing is off), or null. */
  readonly openListBlocked: string | null
}

/**
 * The header's Loads chip and the breakdown it opens: per trade how far its
 * loads have got, the estimate beside the devices placed so far per space and
 * zone, what the project counts, and the loads that need someone. Each row
 * selects in the model; the footer opens the Loads list. Esc closes.
 */
export function LoadsBreakdownPopover({ chip, breakdown, onSelect, onOpenList, openListBlocked }: Props) {
  const [open, setOpen] = useState(false)
  // `breakdown` changes identity with each model render; reading it only while open keeps the header cheap.
  const data = useMemo(() => (open ? breakdown() : null), [open, breakdown])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1.5 px-1.5 text-xs text-(--mutiny-muted)" title={chip} aria-label={`负荷：${chip}`} data-testid="building-model-loads-progress">
          <ChartNoAxesColumn className="size-4" />
          <span className="hidden xl:inline">负荷</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} collisionPadding={12} className="max-h-[var(--radix-popover-content-available-height)] w-[min(26rem,92vw)] overflow-hidden p-0" data-testid="loads-breakdown">
        <PopoverHeader className="px-3 pt-3">
          <PopoverTitle>负荷</PopoverTitle>
          <PopoverDescription>{chip}</PopoverDescription>
          <PopoverDescription>{data ? `本模型中共 ${data.total} 条负荷${data.counted ? `。${data.counted}` : ''}` : '正在读取负荷…'}</PopoverDescription>
        </PopoverHeader>
        <div className="min-h-0 max-h-[min(60vh,480px)] overflow-y-auto overscroll-contain">
          <div className="flex flex-col gap-3 p-3">
            {data && data.total === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>暂无负荷</EmptyTitle>
                  <EmptyDescription>从负荷列表、某个空间的负荷或放置洁具与设备来添加负荷。</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : null}
            {data && data.trades.length > 0 ? (
              <section className="flex flex-col gap-1.5" aria-label="按工种" data-testid="loads-breakdown-trades">
                <h3 className="text-xs font-medium text-muted-foreground">按工种</h3>
                <ItemGroup>
                  {data.trades.map((t) => (
                    <Item key={t.trade} size="sm" variant="outline" data-testid="loads-breakdown-trade" data-trade={t.trade}>
                      <ItemContent>
                        <ItemTitle className="text-xs">
                          {t.label}: {t.done}
                        </ItemTitle>
                        {t.stages ? <ItemDescription className="text-xs">{t.stages}</ItemDescription> : null}
                        <div className="flex flex-wrap gap-1 pt-1">
                          {t.statuses.map((s) => (
                            <Badge key={s.status} variant={s.status === 'mismatch' ? 'destructive' : 'secondary'} className="text-[10px]">
                              {s.label}: {s.count}
                            </Badge>
                          ))}
                        </div>
                      </ItemContent>
                    </Item>
                  ))}
                </ItemGroup>
              </section>
            ) : null}
            {data && data.attention.length > 0 ? (
              <section className="flex flex-col gap-1.5" aria-label="需要关注" data-testid="loads-breakdown-attention">
                <h3 className="text-xs font-medium text-muted-foreground">
                  需要关注（{data.attention.length}）
                </h3>
                <ItemGroup>
                  {data.attention.slice(0, ROWS_SHOWN).map((r) => (
                    <Item key={r.id} size="sm" variant="outline" data-testid="loads-breakdown-attention-row" data-reason={r.reason} data-load={r.id}>
                      <ItemContent>
                        <ItemTitle className="text-xs">
                          {r.label}
                          <Badge variant={r.reason === 'mismatch' ? 'destructive' : 'outline'} className="text-[10px]">
                            {r.reason === 'mismatch' ? '与来源不一致' : '尚无来源'}
                          </Badge>
                        </ItemTitle>
                        <ItemDescription className="text-xs">{r.why}</ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Button size="xs" variant="ghost" onClick={() => onSelect(r.selectIds, r.label)} aria-label={`选择 ${r.label}`}>
                          <MousePointerClick data-icon="inline-start" />
                          选择
                        </Button>
                      </ItemActions>
                    </Item>
                  ))}
                </ItemGroup>
                {data.attention.length > ROWS_SHOWN ? <p className="text-xs text-muted-foreground">还有 {data.attention.length - ROWS_SHOWN} 条在负荷列表中。</p> : null}
              </section>
            ) : null}
            {data && data.estimates.length > 0 ? (
              <section className="flex flex-col gap-1.5" aria-label="估算与已放置设备对比" data-testid="loads-breakdown-estimates">
                <h3 className="text-xs font-medium text-muted-foreground">估算与已放置设备对比</h3>
                <ItemGroup>
                  {data.estimates.slice(0, ROWS_SHOWN).map((r) => (
                    <Item key={r.id} size="sm" variant="outline" data-testid="loads-breakdown-estimate-row" data-scope={r.id}>
                      <ItemContent>
                        <ItemTitle className="text-xs">
                          {r.kind === 'zone' ? '区域' : '空间'} {r.name}
                        </ItemTitle>
                        <ItemDescription className="text-xs">{r.text}</ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Button size="xs" variant="ghost" onClick={() => onSelect([r.id], `${r.kind === 'zone' ? '区域' : '空间'} ${r.name}`)} aria-label={`选择${r.kind === 'zone' ? '区域' : '空间'} ${r.name}`}>
                          <MousePointerClick data-icon="inline-start" />
                          选择
                        </Button>
                      </ItemActions>
                    </Item>
                  ))}
                </ItemGroup>
                {data.estimates.length > ROWS_SHOWN ? <p className="text-xs text-muted-foreground">还有 {data.estimates.length - ROWS_SHOWN} 条：查看空间，或空间负荷明细表。</p> : null}
              </section>
            ) : null}
          </div>
        </div>
        <Separator />
        <div className="flex items-center justify-between gap-2 p-2">
          <span className="text-xs text-muted-foreground">{openListBlocked ? `负荷列表：${openListBlocked}` : '每条负荷及其数值和状态'}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={openListBlocked !== null}
            title={openListBlocked ?? undefined}
            data-testid="loads-breakdown-open-list"
            onClick={() => {
              setOpen(false)
              onOpenList()
            }}
          >
            <ListTree data-icon="inline-start" />
            打开负荷列表
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
