'use client'

import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { atLeastWords } from './fire-areas'
import { areaFt2 } from './propose-rooms'
import type { FireAreaControls } from './use-fire-areas'

/**
 * "Fire areas from rated walls": the closed areas the rated walls make on
 * this level, outlined on the plan. Accept adds one as a fire-area zone (one
 * undo step), Accept all adds every one left in one step, Dismiss leaves one
 * out. Close or Esc leaves with nothing more written.
 */
export function FireAreasReview({ fire, editReason, levelName }: { readonly fire: FireAreaControls; readonly editReason: string | null; readonly levelName: string | null }) {
  const [refused, setRefused] = useState<string | null>(null)
  const s = fire.state
  if (s.kind === 'idle') return null
  const kind = fire.kinds.find((k) => k.id === fire.pick?.kindId) ?? null
  const levels = kind?.levels ?? []

  const picker =
    kind && fire.pick ? (
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>防火等级</span>
        {fire.kinds.length > 1 ? (
          <Select value={kind.id} onValueChange={(kindId) => fire.setPick({ kindId, atLeast: fire.kinds.find((k) => k.id === kindId)?.levels?.[0] ?? 1 })}>
            <SelectTrigger size="sm" className="h-7 w-40" aria-label="防火等级" data-testid="fire-areas-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {fire.kinds.map((k) => (
                  <SelectItem key={k.id} value={k.id}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : (
          <span>({kind.label})</span>
        )}
        {levels.length > 0 ? (
          <Select value={String(fire.pick.atLeast)} onValueChange={(v) => fire.pick && fire.setPick({ kindId: fire.pick.kindId, atLeast: Number(v) })}>
            <SelectTrigger size="sm" className="h-7 w-36" aria-label="最低" data-testid="fire-areas-at-least">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {levels.map((v) => (
                  <SelectItem key={v} value={String(v)}>
                    {atLeastWords(kind, v)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : (
          <span>{atLeastWords(kind, fire.pick.atLeast)}</span>
        )}
      </div>
    ) : null

  if (s.kind === 'loading')
    return (
      <div className="flex items-center gap-2 text-sm" role="status" data-testid="fire-areas-loading">
        <Spinner />
        正在查找 {levelName ?? '本层'} 上的封闭防火分区…
      </div>
    )
  if (s.kind === 'error' || s.kind === 'empty')
    return (
      <Alert variant={s.kind === 'error' ? 'destructive' : 'default'} data-testid={s.kind === 'error' ? 'fire-areas-error' : 'fire-areas-empty'}>
        <AlertTitle>{s.kind === 'error' ? '无法找到防火分区' : '没有可添加的防火分区'}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span>{s.message}</span>
          {picker}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={fire.start} disabled={fire.reason !== null} title={fire.reason ?? undefined}>
              重试
            </Button>
            <Button size="sm" variant="ghost" onClick={fire.close} data-testid="fire-areas-close">
              关闭
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    )

  const pending = s.rows.filter((r) => r.decision === 'pending').length
  const allReason = editReason ?? (pending === 0 ? '此处的防火分区均已添加或忽略。' : null)
  const act = (why: string | null) => setRefused(why)
  return (
    <section className="flex flex-col gap-2 rounded border p-2" aria-label="由防火等级墙构成的防火分区" data-testid="fire-areas-review">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-medium">
          {s.rows.length} {s.rows.length === 1 ? '个防火分区' : '个防火分区'} 由 {levelName ?? '本层'} 的防火等级墙封闭
        </h3>
        <p className="text-xs text-muted-foreground">
          在图纸上以轮廓线标出。每次"接受"会添加一个可撤销的防火分区；按 Esc 或"关闭"则跳过其余分区。{s.alreadyZones > 0 ? ` 另有 ${s.alreadyZones} 个已拥有防火分区。` : ''}
        </p>
        {picker}
      </div>
      {refused ? (
        <Alert variant="destructive" data-testid="fire-areas-refused">
          <AlertDescription>{refused}</AlertDescription>
        </Alert>
      ) : null}
      <ItemGroup className="max-h-64 overflow-auto">
        {s.rows.map((r, i) => {
          const acceptReason = r.decision === 'added' ? '已添加：它位于下方的分区列表中。' : r.decision === 'dismissed' ? '已忽略：点击"已忽略"可将其恢复。' : editReason
          return (
            <Item key={r.proposal.key} size="sm" variant="outline" data-testid="fire-area-proposal" data-area={r.proposal.key} data-decision={r.decision}>
              <ItemContent>
                <ItemTitle>
                  防火分区 {i + 1}
                  {r.decision === 'added' ? <Badge variant="secondary">已添加</Badge> : r.decision === 'dismissed' ? <Badge variant="outline">已忽略</Badge> : null}
                </ItemTitle>
                <ItemDescription>
                  {areaFt2(r.proposal).toLocaleString('en-US')} 平方英尺 · 由 {r.proposal.elementIds.length} 面 {r.proposal.elementIds.length === 1 ? '防火等级墙' : '防火等级墙'}封闭
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button size="sm" onClick={() => act(fire.accept(r.proposal.key))} disabled={acceptReason !== null} title={acceptReason ?? '将其添加为防火分区；撤销可移除'} aria-label={`接受防火分区 ${i + 1}`} data-testid="fire-area-accept">
                  <Check data-icon="inline-start" />
                  接受
                </Button>
                <Button size="sm" variant={r.decision === 'dismissed' ? 'secondary' : 'ghost'} aria-pressed={r.decision === 'dismissed'} onClick={() => fire.dismiss(r.proposal.key)} disabled={r.decision === 'added'} title={r.decision === 'added' ? '已添加：撤销可移除。' : undefined} aria-label={`忽略防火分区 ${i + 1}`} data-testid="fire-area-dismiss">
                  <X data-icon="inline-start" />
                  {r.decision === 'dismissed' ? '已忽略' : '忽略'}
                </Button>
              </ItemActions>
            </Item>
          )
        })}
      </ItemGroup>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => act(fire.acceptAll())} disabled={allReason !== null} title={allReason ?? '一步添加所有未添加或未忽略的防火分区；撤销可全部移除'} data-testid="fire-areas-accept-all">
          全部接受
        </Button>
        <Button size="sm" variant="ghost" onClick={fire.close} data-testid="fire-areas-close">
          关闭 (Esc)
        </Button>
      </div>
    </section>
  )
}
