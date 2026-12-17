'use client'

import { useEffect, useMemo, useState } from 'react'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { Textarea } from '../../ui/textarea'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  DollarSign,
  FilePlus2,
  Focus,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import type { ModelState, QuantityDelta } from '@permitzip/bim-kernel'
import type { EditorChangeOrdersPort } from '@permitzip/bim-editor-host'
import type { ProjectHubSection } from '../views-sheets/types'
import { PriceDeltaWith } from '../change-orders/PriceDeltaWith'

/**
 * One quantity line of a change order. A shared record carries quantities and
 * scope only, never a rate: each reader prices it with their own book.
 */
export interface HubQuantityDeltaRow {
  readonly csiCode: string
  readonly description: string
  /** The change, in `unit` (negative: less). */
  readonly deltaQty: number
  /** bim-units code ("ft", "ea", "h"). */
  readonly unit: string
  /** The classification system `csiCode` belongs to ("firm:csi_2018"); without it the line can't meet a rate. */
  readonly system?: string
  /** The `qto.*` measure the quantity is ("qto.length"); without it the line can't meet a rate. */
  readonly measure?: string
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}

/** The rows as kernel quantity deltas, so `PriceDeltaWith` prices them; a row missing its system or measure is listed as unpriced. */
export function hubRowsAsQuantityDeltas(rows: readonly HubQuantityDeltaRow[]): QuantityDelta[] {
  return rows.map((r) => ({
    group: r.system ? `code:${r.system}:${r.csiCode}` : `uncoded:${r.csiCode}`,
    measure: r.measure ?? 'unmeasured',
    unit: r.unit,
    delta: r.deltaQty,
    label: `${signed(r.deltaQty)} ${r.unit} of ${r.csiCode} (${r.description})`,
  }))
}

export interface HubChangeOrderRow {
  readonly id: string
  readonly number?: string
  readonly contractTrack?: 'construction_co' | 'design_asr'
  readonly title: string
  readonly description?: string | null
  readonly status: string
  readonly statusWords: string
  readonly targetWords: string
  readonly addressee?: { readonly label?: string } | null
  readonly openedByLabel?: string | null
  readonly openedByRole?: 'owner' | 'gc' | 'eor'
  readonly openedAt?: string | null
  readonly sentAt?: string | null
  readonly decidedAt?: string | null
  readonly reason?: string | null
  readonly citation?: string | null
  readonly waitingWords?: string | null
  readonly linkedRecordIds?: readonly string[]
  readonly elementIds?: readonly string[]
  readonly quantityDeltas?: readonly HubQuantityDeltaRow[]
}

interface ChangeOrderEventRow {
  readonly from: string | null
  readonly to: string
  readonly reason: string
  readonly citation: string | null
  readonly at: string
}

type ActingRole = 'owner' | 'gc' | 'eor'
function stepIndexFor(status: string): number {
  if (status === 'draft') return 0
  if (status === 'sent') return 1
  if (status === 'eor_reviewed') return 2
  if (status === 'accepted' || status === 'refused' || status === 'no_cost') return 3
  return 1
}

export function ChangeOrdersHubSection({
  projectId,
  model,
  port,
  orders,
  onOrdersChanged,
  onShowInModel,
  onFocusRecord,
}: {
  projectId: string
  model: ModelState | null
  port: EditorChangeOrdersPort | undefined
  orders: readonly HubChangeOrderRow[]
  onOrdersChanged: () => void
  onShowInModel: (elementIds: readonly string[], label: string) => void
  onFocusRecord: (section: ProjectHubSection, recordId: string) => void
}) {
  const [trackFilter, setTrackFilter] = useState<'all' | 'construction_co' | 'design_asr'>('all')
  const [actingRole, setActingRole] = useState<ActingRole>('owner')
  const [selectedId, setSelectedId] = useState<string | null>(orders[0]?.id ?? null)
  const [events, setEvents] = useState<readonly ChangeOrderEventRow[]>([])
  const [actionNote, setActionNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [newTrack, setNewTrack] = useState<'construction_co' | 'design_asr'>('construction_co')
  const [newTitle, setNewTitle] = useState('')
  const [newScope, setNewScope] = useState('')
  const [newCitation, setNewCitation] = useState('')
  const [newDesc, setNewDesc] = useState('')

  const filtered = useMemo(
    () =>
      orders.filter((o) => {
        if (trackFilter === 'all') return true
        return (o.contractTrack ?? 'construction_co') === trackFilter
      }),
    [orders, trackFilter],
  )

  const selected = useMemo(
    () => filtered.find((o) => o.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId],
  )

  const selectedIdForEffect = selected?.id ?? null
  const selectedStatusForEffect = selected?.status ?? null

  useEffect(() => {
    if (!selectedIdForEffect || !port) {
      setEvents([])
      return
    }
    let live = true
    port
      .read({ projectId, id: selectedIdForEffect }, {})
      .then((r) => r.json())
      .then((body) => {
        if (!live || typeof body !== 'object' || body === null) return
        const evs = (body as { readonly events?: readonly ChangeOrderEventRow[] }).events ?? []
        setEvents(evs)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [port, projectId, selectedIdForEffect, selectedStatusForEffect])

  async function transition(nextStatus: string, defaultReason: string) {
    if (!port || !selected) return
    setBusy(true)
    try {
      await port.setStatus({
        projectId,
        id: selected.id,
        input: {
          status: nextStatus,
          reason: actionNote.trim() || defaultReason,
          citation: selected.citation ?? undefined,
        },
      })
      setActionNote('')
      onOrdersChanged()
    } finally {
      setBusy(false)
    }
  }

  async function createOrder() {
    if (!port || !newTitle.trim()) return
    setBusy(true)
    try {
      const openedByLabel =
        newTrack === 'design_asr'
          ? 'Design Firm (EOR)'
          : actingRole === 'owner'
            ? 'Owner / Developer (RFP / PR)'
            : 'General Contractor (GC)'
      const res = await port.open({
        projectId,
        body: {
          contractTrack: newTrack,
          title: newTitle.trim(),
          targetWords: newScope.trim() || 'Model scope delta (working revision)',
          description: newDesc.trim() || 'Quantity-only commercial scope envelope; priced privately per party.',
          citation: newCitation.trim() || undefined,
          openedByLabel,
          addressee: {
            kind: 'organization',
            id: '00000000-0000-4000-8000-000000000001',
            label: 'Owner / Developer',
          },
        },
      })
      const created = (await res.json()) as { readonly id?: string }
      setNewTitle('')
      setNewScope('')
      setNewCitation('')
      setNewDesc('')
      setComposerOpen(false)
      if (created.id) setSelectedId(created.id)
      onOrdersChanged()
    } finally {
      setBusy(false)
    }
  }

  const liveElementIds = useMemo(() => {
    if (!selected?.elementIds?.length || !model) return []
    return selected.elementIds.filter((id) => {
      const el = model.elements[id]
      return Boolean(el && !('deleted' in el && el.deleted))
    })
  }, [model, selected])

  const quantityDeltas = useMemo(() => hubRowsAsQuantityDeltas(selected?.quantityDeltas ?? []), [selected])

  const activeStep = selected ? stepIndexFor(selected.status) : 0
  const isDesignAsr = (selected?.contractTrack ?? 'construction_co') === 'design_asr'

  return (
    <section className="flex flex-col gap-5" data-testid="hub-section-change-orders">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="max-w-3xl">
          <h1 className="text-lg font-semibold">变更单与附加服务</h1>
          <p className="text-xs text-muted-foreground">
            设计变更不会自动成为变更单。共享记录仅包含<strong>数量与范围</strong>——各方用自己的成本书单独计价。
            <strong> 施工变更单（业主 ↔ 总包）</strong>与<strong>附加服务（业主 ↔ 设计单位）</strong>严格分开。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-xs">
            <span className="text-[11px] font-medium text-muted-foreground">以身份：</span>
            <Select value={actingRole} onValueChange={(v) => setActingRole(v as ActingRole)}>
              <SelectTrigger className="h-6 w-48 border-0 bg-transparent px-1 text-xs shadow-none" data-testid="co-role-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="owner">业主（审批人）</SelectItem>
                <SelectItem value="gc">总承包商（报价变更单）</SelectItem>
                <SelectItem value="eor">记录工程师（审查范围）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button size="sm" onClick={() => setComposerOpen((v) => !v)} data-testid="co-toggle-new">
            <FilePlus2 className="size-3.5" data-icon="inline-start" />
            {composerOpen ? '关闭表单' : '新建 PCO / ASR'}
          </Button>
        </div>
      </div>

      {/* Inline New PCO / ASR Form (Zero Modals!) */}
      {composerOpen && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4" data-testid="co-inline-composer">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold">新建商务记录</div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant={newTrack === 'construction_co' ? 'default' : 'outline'}
                onClick={() => setNewTrack('construction_co')}
              >
                施工 PCO（业主 ↔ 总包）
              </Button>
              <Button
                size="sm"
                variant={newTrack === 'design_asr' ? 'default' : 'outline'}
                onClick={() => setNewTrack('design_asr')}
              >
                附加服务（业主 ↔ 设计单位）
              </Button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Input
              placeholder={newTrack === 'design_asr' ? '标题（如 ASR-002 — 场地重新设计）' : '标题（如 PCO-002 — 按 RFI-102 修改路由）'}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <Input
              placeholder="模型范围 / 版本区间（如 Bulletin ASI-003）"
              value={newScope}
              onChange={(e) => setNewScope(e.target.value)}
            />
            <Input
              placeholder="引用（如 RFI-101 / 图纸 E-152）"
              value={newCitation}
              onChange={(e) => setNewCitation(e.target.value)}
            />
          </div>
          <Textarea
            rows={2}
            placeholder="描述技术范围变更（仅数量——切勿将私有价格写入共享范围）…"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setComposerOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={busy || !newTitle.trim()} onClick={createOrder}>
              创建{newTrack === 'design_asr' ? '附加服务草稿' : '施工 PCO 草稿'}
            </Button>
          </div>
        </div>
      )}

      {/* Contract Track Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `全部记录（${orders.length}）` },
            { id: 'construction_co', label: '施工变更单（业主 ↔ 总包）' },
            { id: 'design_asr', label: '附加服务（业主 ↔ 设计单位）' },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.id}
            size="sm"
            variant={trackFilter === tab.id ? 'default' : 'outline'}
            onClick={() => setTrackFilter(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* Inline Master / Detail Split (NO nested modal popups!) */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border p-6 text-sm text-muted-foreground">
          此分类下暂无商务记录。点击上方的 <strong>新建 PCO / ASR</strong> 创建一个。
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left Master List */}
          <div className="flex flex-col gap-2.5 lg:col-span-5">
            {filtered.map((co) => {
              const isSelected = selected?.id === co.id
              const track = co.contractTrack ?? 'construction_co'
              return (
                <Button
                  key={co.id}
                  type="button"
                  variant="ghost"
                  onClick={() => setSelectedId(co.id)}
                  className={`h-auto w-full flex-col items-stretch gap-1.5 whitespace-normal rounded-lg border p-3.5 text-left transition-colors ${
                    isSelected ? 'border-primary bg-primary/5 ring-1 ring-primary/40 hover:bg-primary/5' : 'bg-card hover:bg-muted/40'
                  }`}
                  data-testid={`co-list-item-${co.id}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={track === 'design_asr' ? 'outline' : 'secondary'} className="text-[10px]">
                      {track === 'design_asr' ? '附加服务（业主 ↔ 设计）' : '施工变更单（业主 ↔ 总包）'}
                    </Badge>
                    <Badge
                      variant={
                        co.status === 'accepted'
                          ? 'default'
                          : co.status === 'refused'
                            ? 'destructive'
                            : 'outline'
                      }
                      className="text-[10px]"
                    >
                      {co.statusWords}
                    </Badge>
                  </div>
                  <div className="text-sm font-semibold leading-snug">{co.title}</div>
                  <div className="text-[11px] font-normal text-muted-foreground">
                    由 <strong>{co.openedByLabel ?? '当事方'}</strong> 发起 → 致 <strong>{co.addressee?.label ?? '业主'}</strong>
                  </div>
                  <div className="text-[11px] font-normal text-muted-foreground">{co.targetWords}</div>
                </Button>
              )
            })}
          </div>

          {/* Right Inline Detail Panel */}
          {selected && (
            <div className="flex flex-col gap-4 rounded-lg border bg-card p-5 lg:col-span-7" data-testid="co-inline-detail">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
                <div>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant={isDesignAsr ? 'outline' : 'secondary'}>
                      {isDesignAsr ? '业主 ↔ 设计单位（ASR）' : '业主 ↔ 总包（施工变更单）'}
                    </Badge>
                    <Badge variant={selected.status === 'accepted' ? 'default' : selected.status === 'refused' ? 'destructive' : 'outline'}>
                      {selected.statusWords}
                    </Badge>
                  </div>
                  <h2 className="text-base font-semibold">{selected.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    由 <strong>{selected.openedByLabel ?? '未知'}</strong> 发起 · 致{' '}
                    <strong>{selected.addressee?.label ?? '业主'}</strong> · 范围：{selected.targetWords}
                  </p>
                </div>
                {liveElementIds.length > 0 && (
                  <Button size="sm" variant="outline" onClick={() => onShowInModel(liveElementIds, selected.title)}>
                    <Focus className="size-3.5" data-icon="inline-start" />
                    在 3D 中聚焦 {liveElementIds.length} 个
                  </Button>
                )}
              </div>

              {/* 4-Step Workflow Bar: Who Opens → Who Prices → Who Reviews → Who Approves */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="co-workflow-stepper">
                {(isDesignAsr
                  ? [
                      { label: '1. 范围变更', who: '业主 / EOR' },
                      { label: '2. 费用提案', who: '设计单位' },
                      { label: '3. 范围核对', who: 'PM / 业主代表' },
                      { label: '4. 执行', who: '业主审批' },
                    ]
                  : [
                      { label: '1. 设计通告', who: 'EOR（不涉及费用）' },
                      { label: '2. 私有报价', who: '总包提交 PCO' },
                      { label: '3. 技术审查', who: 'EOR 核对数量' },
                      { label: '4. 审批', who: '业主执行' },
                    ]
                ).map((step, i) => {
                  const done = i < activeStep
                  const current = i === activeStep
                  return (
                    <div
                      key={step.label}
                      className={`rounded-md border px-2.5 py-2 text-xs ${
                        current
                          ? 'border-primary bg-primary/10'
                          : done
                            ? 'border-border bg-muted/40'
                            : 'border-dashed text-muted-foreground'
                      }`}
                    >
                      <div className="font-semibold">{step.label}</div>
                      <div className="text-[10px] text-muted-foreground">{step.who}</div>
                    </div>
                  )
                })}
              </div>

              {selected.description && <p className="text-xs leading-relaxed text-foreground/90">{selected.description}</p>}

              {/* Linked Engineering Records (Commercial Firewall: read-only one-way citations) */}
              {(selected.linkedRecordIds?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium text-muted-foreground">Cited engineering records:</span>
                  {selected.linkedRecordIds!.map((rid) => (
                    <Button
                      key={rid}
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px]"
                      onClick={() =>
                        onFocusRecord(
                          rid.startsWith('q-') || rid.startsWith('sub-') || rid.startsWith('div-') ? 'coordination' : 'storybook',
                          rid,
                        )
                      }
                    >
                      <BookOpen className="size-3" data-icon="inline-start" />
                      {rid}
                    </Button>
                  ))}
                </div>
              )}

              {/* Quantity Deltas + Private In-Browser Cost Book Pricing */}
              <div className="flex flex-col gap-2.5 rounded-md border bg-muted/20 p-3.5" data-testid="co-quantity-pricing">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <DollarSign className="size-3.5 text-primary" aria-hidden />
                    数量差异与私有价格评估
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Lock className="size-2.5" aria-hidden />
                    在浏览器中用你可读取的价格书计价——绝不写入共享的 BIM 模型。
                  </div>
                </div>

                {quantityDeltas.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    此草稿尚未附加分项数量差异。打开「5D 计价与投标」运行 CSI 算量差异。
                  </p>
                ) : (
                  <>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>CSI 编码</TableHead>
                          <TableHead>范围项目</TableHead>
                          <TableHead className="text-right">数量差异</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selected.quantityDeltas!.map((row, idx) => (
                          <TableRow key={`${row.csiCode}-${idx}`}>
                            <TableCell className="font-mono text-xs">{row.csiCode}</TableCell>
                            <TableCell className="text-xs">{row.description}</TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              {signed(row.deltaQty)} {row.unit}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <PriceDeltaWith projectId={projectId} deltas={quantityDeltas} />
                  </>
                )}
              </div>

              {/* Role-Aware Action Bar */}
              <div className="flex flex-col gap-2 rounded-md border p-3">
                <div className="text-xs font-semibold">
                  当前角色的操作：{' '}
                  <span className="text-primary">
                    {actingRole === 'owner'
                      ? '业主（最终审批人）'
                      : actingRole === 'gc'
                        ? '总承包商（提交报价）'
                        : '记录工程师（技术范围审查）'}
                  </span>
                </div>
                <Input
                  placeholder="可选的审查说明或决策依据…"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  {(actingRole === 'gc' || (isDesignAsr && actingRole === 'eor')) && selected.status === 'draft' && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => transition('sent', 'Submitted private pricing proposal for review')}
                    >
                      <ArrowRight className="size-3.5" data-icon="inline-start" />
                      提交提案供审查
                    </Button>
                  )}
                  {actingRole === 'eor' && !isDesignAsr && selected.status === 'sent' && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => transition('eor_reviewed', 'EOR verified quantity delta against referenced scope')}
                    >
                      <ShieldCheck className="size-3.5" data-icon="inline-start" />
                      记录 EOR 技术审查
                    </Button>
                  )}
                  {actingRole === 'owner' && selected.status !== 'accepted' && selected.status !== 'refused' && selected.status !== 'no_cost' && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => transition('accepted', 'Owner executed Change Order')}
                      >
                        <CheckCircle2 className="size-3.5" data-icon="inline-start" />
                        批准并执行变更单
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => transition('no_cost', 'Closed at no cost impact — within base contract scope')}
                      >
                        标记为无费用
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => transition('refused', 'Owner declined proposed change order')}
                      >
                        <XCircle className="size-3.5" data-icon="inline-start" />
                        拒绝
                      </Button>
                    </>
                  )}
                  {actingRole !== 'owner' && selected.status === 'eor_reviewed' && (
                    <span className="self-center text-xs text-muted-foreground">
                      请在上方将「以身份」切换为<strong>业主</strong>以执行或拒绝此已审查的变更单。
                    </span>
                  )}
                </div>
              </div>

              {/* Audit Trail */}
              {events.length > 0 && (
                <div className="border-t pt-3">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    审计历史
                  </div>
                  <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                    {events.map((ev, idx) => (
                      <div key={idx}>
                        <span className="font-mono text-[11px]">{new Date(ev.at).toLocaleString()}</span> ·{' '}
                        <strong className="text-foreground">{ev.to.replace(/_/g, ' ')}</strong>: {ev.reason}
                        {ev.citation ? ` (${ev.citation})` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
