'use client'

import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Spinner } from '../../ui/spinner'
import { areaFt2 } from './propose-rooms'
import type { ProposeControls } from './use-spaces-tool'

/**
 * The rooms "Propose rooms from this drawing" found, for the engineer to
 * accept or reject one by one (or Accept all). Nothing is in the model until
 * "Add … rooms": then the accepted ones become spaces in one undoable step.
 * Cancel or Esc leaves with nothing written. Loading, nothing found and
 * failures each say so.
 */
export function ProposedRoomsReview({ propose, editReason }: { readonly propose: ProposeControls; readonly editReason: string | null }) {
  const [refused, setRefused] = useState<string | null>(null)
  const s = propose.state
  if (s.kind === 'idle') return null
  if (s.kind === 'loading')
    return (
      <div className="flex items-center gap-2 text-sm" role="status" data-testid="spaces-propose-loading">
        <Spinner />
        正在读取 {s.drawing} 上的线条…
      </div>
    )
  if (s.kind === 'error' || s.kind === 'empty')
    return (
      <Alert variant={s.kind === 'error' ? 'destructive' : 'default'} data-testid={s.kind === 'error' ? 'spaces-propose-error' : 'spaces-propose-empty'}>
        <AlertTitle>{s.kind === 'error' ? '无法生成房间建议' : '没有可建议的房间'}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span>{s.message}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={propose.start} disabled={propose.reason !== null}>
              重试
            </Button>
            <Button size="sm" variant="ghost" onClick={propose.cancel}>
              关闭
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    )

  const accepted = s.proposals.filter((p) => p.decision === 'accepted').length
  const pending = s.proposals.filter((p) => p.decision === 'pending').length
  const addReason = editReason ?? (accepted === 0 ? '请先至少接受一个房间。' : null)
  const add = () => {
    const why = propose.commit()
    setRefused(why)
  }
  return (
    <section className="flex flex-col gap-2 rounded border p-2" aria-label="建议的房间" data-testid="spaces-propose-review">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-medium">
          {s.proposals.length} {s.proposals.length === 1 ? '个房间' : '个房间'} 建议自 {s.drawing}
        </h3>
        <p className="text-xs text-muted-foreground">
          在图纸上以虚线标出。在添加之前不会保存任何内容；按 Esc 或"取消"则不留任何痕迹。{s.alreadySpaces > 0 ? ` 另有 ${s.alreadySpaces} 个已拥有空间。` : ''}
        </p>
      </div>
      {refused ? (
        <Alert variant="destructive" data-testid="spaces-propose-refused">
          <AlertDescription>{refused}</AlertDescription>
        </Alert>
      ) : null}
      <ItemGroup className="max-h-64 overflow-auto">
        {s.proposals.map((p, i) => (
          <Item key={p.room.key} size="sm" variant="outline" data-testid="spaces-proposal" data-room={p.room.key} data-decision={p.decision}>
            <ItemContent>
              <ItemTitle>
                房间 {i + 1}
                {p.decision === 'accepted' ? <Badge variant="secondary">已接受</Badge> : p.decision === 'rejected' ? <Badge variant="outline">已拒绝</Badge> : null}
              </ItemTitle>
              <ItemDescription>
                {areaFt2(p.room).toLocaleString('en-US')} 平方英尺 · {p.room.openings.length === 0 ? '无洞口' : `保留 ${p.room.openings.length} 个${p.room.openings.length === 1 ? '洞口' : '洞口'}`} · 沿绘制线条 {Math.round(p.room.confidence * 100)}%
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button size="sm" variant={p.decision === 'accepted' ? 'default' : 'outline'} aria-pressed={p.decision === 'accepted'} aria-label={`接受房间 ${i + 1}`} onClick={() => propose.decide(p.room.key, p.decision === 'accepted' ? 'pending' : 'accepted')} data-testid="spaces-proposal-accept">
                <Check data-icon="inline-start" />
                接受
              </Button>
              <Button size="sm" variant={p.decision === 'rejected' ? 'secondary' : 'ghost'} aria-pressed={p.decision === 'rejected'} aria-label={`拒绝房间 ${i + 1}`} onClick={() => propose.decide(p.room.key, p.decision === 'rejected' ? 'pending' : 'rejected')} data-testid="spaces-proposal-reject">
                <X data-icon="inline-start" />
                拒绝
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={propose.acceptAll} disabled={pending === 0} title={pending === 0 ? '所有房间均已接受或拒绝。' : '接受你未拒绝的所有房间'} data-testid="spaces-propose-accept-all">
          全部接受
        </Button>
        <Button size="sm" onClick={add} disabled={addReason !== null} title={addReason ?? '一步将已接受房间添加为空间；撤销可全部移除'} data-testid="spaces-propose-add">
          添加 {accepted} 个已接受{accepted === 1 ? '房间' : '房间'}
        </Button>
        <Button size="sm" variant="ghost" onClick={propose.cancel} data-testid="spaces-propose-cancel">
          取消 (Esc)
        </Button>
      </div>
    </section>
  )
}
