'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { HostLink as Link } from '@permitzip/bim-editor/host'
import { AlertTriangle, Calculator, CheckCircle2, GitCompare, ShieldCheck } from 'lucide-react'
import { formatMoney, money } from '@permitzip/bim-units'
import {
  auditPricingIntegrity,
  capturePricingBaseline,
  type BidLevelingComparison,
  type ModelState,
  type PricedTakeoff,
  type PricingBaseline,
  type PricingIntegrityAudit,
  type ScheduleDefinitionV2,
} from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '../../ui/table'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { priceBooksApiFrom } from '../../contracts/bim/cost-source/client'
import { comparePriceBooks, priceBookCostSource, priceWithBook } from '../../contracts/bim/cost-source/cost-source'
import { PRICE_BOOK_BASIS_LABELS, type PriceBookSummary, type ReadablePriceBook } from '../../contracts/bim/cost-source/types'

/** True for a schedule laid out as the takeoff (grouped by cost code), the one Price with applies to. */
export function isTakeoffSchedule(definition: ScheduleDefinitionV2 | null): boolean {
  return definition?.groups?.[0]?.path === 'qto.code' && definition.columns.some((c) => c.kind === 'field' && c.path === 'qto.code')
}

type Books =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly books: readonly PriceBookSummary[]; readonly hasCompany: boolean }

type Picked =
  | { readonly kind: 'none' }
  | { readonly kind: 'loading'; readonly id: string }
  | { readonly kind: 'error'; readonly id: string; readonly message: string }
  | { readonly kind: 'ready'; readonly readable: ReadablePriceBook }

type CompareState =
  | { readonly kind: 'closed' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly readables: readonly ReadablePriceBook[] }

const NOT_PRICED = '__not_priced__'

function stageName(model: ModelState, stageId: string | null): string {
  if (stageId === null) return '无阶段'
  const el = model.elements[stageId]
  return el && el.kind === 'construction_stage' ? el.stage.name : stageId
}

function bookLabel(b: PriceBookSummary): string {
  return `${b.name}（${b.mine ? '贵公司' : (b.owner.name ?? '其他公司')}）`
}

/**
 * Takeoff › Price with: multiply this model's quantities by any readable price book
 * (schematic UniFormat II, Engineer's Estimate CSI 2018, or GC Contractor Bids)
 * purely in the browser. Supports Material/Labor/Equipment/OH&P breakdown, side-by-side
 * Contractor Bid Leveling (flagging scope exclusions), and Pricing Integrity Audits.
 */
export function PriceWith({
  projectId,
  model,
  onShowInModel,
}: {
  readonly projectId: string
  readonly model: ModelState | null
  readonly onShowInModel?: (ids: readonly string[]) => void
}) {
  const costSource = useEditorHost().data.costSource
  const priceBooksApi = useMemo(() => priceBooksApiFrom(costSource), [costSource])
  const [books, setBooks] = useState<Books>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<Picked>({ kind: 'none' })
  const [compare, setCompare] = useState<CompareState>({ kind: 'closed' })
  const [baseline, setBaseline] = useState<PricingBaseline | null>(null)
  const retryBooks = useCallback(() => setAttempt((a) => a + 1), [])

  useEffect(() => {
    let live = true
    setBooks({ kind: 'loading' })
    priceBooksApi
      .list(projectId)
      .then((r) => live && setBooks({ kind: 'ready', books: r.books, hasCompany: r.companies.length > 0 }))
      .catch((err: unknown) => {
        console.error('[PriceWith] loading price books failed', err)
        if (live) setBooks({ kind: 'error', message: err instanceof Error ? err.message : '连接已断开。' })
      })
    return () => {
      live = false
    }
  }, [priceBooksApi, projectId, attempt])

  const pick = useCallback(
    (id: string) => {
      if (id === NOT_PRICED) return setPicked({ kind: 'none' })
      setPicked({ kind: 'loading', id })
      priceBooksApi
        .read(id, projectId)
        .then((readable) => setPicked((p) => (p.kind === 'loading' && p.id === id ? { kind: 'ready', readable } : p)))
        .catch((err: unknown) => {
          console.error('[PriceWith] loading the price book failed', err)
          setPicked((p) => (p.kind === 'loading' && p.id === id ? { kind: 'error', id, message: err instanceof Error ? err.message : '价格书未能加载。' } : p))
        })
    },
    [priceBooksApi, projectId],
  )

  const toggleCompare = useCallback(() => {
    if (compare.kind !== 'closed') {
      setCompare({ kind: 'closed' })
      return
    }
    if (books.kind !== 'ready' || books.books.length < 2) return
    // Compare all non-schematic books when 2+ detailed/bid books exist, otherwise all books.
    const detailed = books.books.filter((b) => b.basisLevel !== 'schematic_assembly')
    const targets = detailed.length >= 2 ? detailed : books.books
    setCompare({ kind: 'loading' })
    Promise.all(targets.map((b) => priceBooksApi.read(b.id, projectId)))
      .then((readables) => setCompare({ kind: 'ready', readables }))
      .catch((err: unknown) => setCompare({ kind: 'error', message: err instanceof Error ? err.message : '无法加载用于对比的价格书。' }))
  }, [books, compare.kind, priceBooksApi, projectId])

  const priced = useMemo((): { ok: true; value: PricedTakeoff } | { ok: false; message: string } | null => {
    if (picked.kind !== 'ready' || !model) return null
    try {
      return { ok: true, value: priceWithBook(model, picked.readable) }
    } catch (err) {
      console.error('[PriceWith] pricing the takeoff failed', err)
      return { ok: false, message: err instanceof Error ? err.message : '无法对算量结果计价。' }
    }
  }, [picked, model])

  const leveling = useMemo((): BidLevelingComparison | null => {
    if (compare.kind !== 'ready' || !model) return null
    try {
      return comparePriceBooks(model, compare.readables, compare.readables[0]?.book.id)
    } catch (err) {
      console.error('[PriceWith] comparing price books failed', err)
      return null
    }
  }, [compare, model])

  const integrityAudit = useMemo((): PricingIntegrityAudit | null => {
    if (!baseline || !model) return null
    try {
      if (picked.kind === 'ready') {
        const source = priceBookCostSource(picked.readable)
        return auditPricingIntegrity(model, baseline, { sources: [source], sourceId: source.id, reader: picked.readable.readerCompany.organizationId })
      }
      return auditPricingIntegrity(model, baseline)
    } catch (err) {
      console.error('[PriceWith] pricing integrity audit failed', err)
      return null
    }
  }, [baseline, model, picked])

  const pinBaseline = useCallback(() => {
    if (!model || !priced?.ok) return
    setBaseline(capturePricingBaseline(model, priced.value))
  }, [model, priced])

  const pickedId = picked.kind === 'none' ? NOT_PRICED : picked.kind === 'ready' ? picked.readable.book.id : picked.id

  return (
    <section className="mb-3 flex flex-col gap-2 rounded-md border p-3" aria-label="随价格书计价" data-testid="price-with">
      <div className="flex flex-wrap items-center gap-2">
        <Calculator className="size-4 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">随价格书计价</span>
        {books.kind === 'loading' && (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> 正在加载可用的价格书…
          </span>
        )}
        {books.kind === 'error' && (
          <>
            <span className="text-sm text-danger-700">价格书加载失败：{books.message}</span>
            <Button size="sm" variant="outline" onClick={retryBooks}>
              重试
            </Button>
          </>
        )}
        {books.kind === 'ready' && books.books.length === 0 && (
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-testid="price-with-empty">
            {books.hasCompany ? '贵公司尚无价格书，且本项目未与其他公司共享任何价格书。' : '您尚未加入拥有价格书的公司。'}
            <Button asChild size="sm" variant="link" className="h-auto p-0">
              <Link href="/settings/price-books">在“设置 › 价格书”中添加</Link>
            </Button>
          </span>
        )}
        {books.kind === 'ready' && books.books.length > 0 && (
          <>
            <Select value={pickedId} onValueChange={pick}>
              <SelectTrigger className="w-80" aria-label="价格书" data-testid="price-with-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={NOT_PRICED}>不计价（仅数量）</SelectItem>
                  {books.books.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {bookLabel(b)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {books.books.length >= 2 && (
              <Button size="sm" variant={compare.kind !== 'closed' ? 'secondary' : 'outline'} onClick={toggleCompare} data-testid="price-with-compare-bids">
                <GitCompare className="mr-1.5 size-3.5" aria-hidden />
                {compare.kind !== 'closed' ? '隐藏投标对比' : '对比投标'}
              </Button>
            )}
            {picked.kind === 'ready' && priced?.ok && (
              <Button size="sm" variant="outline" onClick={pinBaseline} data-testid="price-with-pin-baseline">
                <ShieldCheck className="mr-1.5 size-3.5" aria-hidden />
                {baseline ? '刷新计价基线' : '固定计价基线'}
              </Button>
            )}
          </>
        )}
        {(picked.kind === 'loading' || compare.kind === 'loading') && <Spinner aria-label="正在加载价格书" />}
      </div>
      <p className="text-xs text-muted-foreground">价格由您的浏览器根据各方价格书计算，不会保存到模型或未经许可共享。</p>

      {integrityAudit && (
        <PricingIntegrityBanner
          audit={integrityAudit}
          onDismiss={() => setBaseline(null)}
          onShowInModel={onShowInModel}
        />
      )}

      {compare.kind === 'error' && (
        <Alert variant="destructive">
          <AlertTitle>投标对比未能加载</AlertTitle>
          <AlertDescription>{compare.message}</AlertDescription>
        </Alert>
      )}
      {leveling && <BidLevelingTable comparison={leveling} model={model} />}

      {picked.kind === 'error' && (
        <Alert variant="destructive">
          <AlertTitle>该价格书未能加载</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            {picked.message}
            <Button size="sm" variant="outline" onClick={() => pick(picked.id)}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {priced && !priced.ok && (
        <Alert variant="destructive">
          <AlertTitle>未计价</AlertTitle>
          <AlertDescription>{priced.message}</AlertDescription>
        </Alert>
      )}
      {picked.kind === 'ready' && priced?.ok && model && <PricedTable model={model} readable={picked.readable} priced={priced.value} />}
    </section>
  )
}

function PricingIntegrityBanner({
  audit,
  onDismiss,
  onShowInModel,
}: {
  readonly audit: PricingIntegrityAudit
  readonly onDismiss: () => void
  readonly onShowInModel?: (ids: readonly string[]) => void
}) {
  const clean = audit.status === 'clean'
  const driftedIds = Array.from(
    new Set([
      ...audit.visualDiff.addedIds,
      ...audit.visualDiff.modifiedIds,
    ]),
  )
  return (
    <Alert variant={clean ? 'default' : 'destructive'} data-testid="pricing-integrity-banner">
      {clean ? <CheckCircle2 className="size-4" aria-hidden /> : <AlertTriangle className="size-4" aria-hidden />}
      <AlertTitle className="flex items-center justify-between gap-2">
        <span>
          {clean
            ? `计价完整性已验证 — 自 Rev ${audit.baselineRevision} 起无漂移构件`
            : `检测到计价漂移（自 Rev ${audit.baselineRevision} 起，共 ${audit.counts.total} 个构件发生变化）`}
        </span>
        <div className="flex items-center gap-1">
          {!clean && onShowInModel && driftedIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-xs"
              onClick={() => onShowInModel(driftedIds)}
              data-testid="pricing-integrity-inspect-3d"
            >
              在 3D 中查看 {driftedIds.length} 项
            </Button>
          )}
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onDismiss}>
            清除基线
          </Button>
        </div>
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-1 text-xs">
        <span>
          基线摘要 <code>{audit.baselineDigest.slice(0, 16)}…</code> · 当前 Rev {audit.currentRevision}
          {audit.repriced && ` · Live cost delta: ${audit.repriced.costDelta.minor >= 0 ? '+' : ''}${formatMoney(money(audit.repriced.costDelta.minor, audit.repriced.costDelta.currency))}`}
        </span>
        {!clean && (
          <ul className="list-disc pl-4">
            {audit.findings.slice(0, 6).map((f) => (
              <li key={f.id}>
                <strong>{f.changeKind.toUpperCase()}</strong>: {f.message}
              </li>
            ))}
            {audit.findings.length > 6 && <li>……另有 {audit.findings.length - 6} 个发生漂移的构件</li>}
          </ul>
        )}
      </AlertDescription>
    </Alert>
  )
}

function BidLevelingTable({ comparison, model }: { readonly comparison: BidLevelingComparison; readonly model: ModelState | null }) {
  const fmt = (minor: number, currency: string) => formatMoney(money(minor, currency))
  return (
    <div className="flex flex-col gap-2 rounded-md border p-2.5" data-testid="bid-leveling-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          施工方投标对比（Rev {comparison.revision} — 实时模型范围）
        </span>
        {comparison.scopeGaps.length > 0 && (
          <span className="text-xs font-medium text-danger-700" data-testid="bid-leveling-scope-gaps">
            相较合同图纸标记出 {comparison.scopeGaps.length} 项范围排除
          </span>
        )}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>成本编码</TableHead>
            <TableHead>阶段</TableHead>
            <TableHead className="text-right">数量</TableHead>
            {comparison.sources.map((s) => (
              <TableHead key={s.sourceId} className="text-right">
                {s.partyLabel}
              </TableHead>
            ))}
            <TableHead className="text-right">价差</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {comparison.lines.map((line) => (
            <TableRow key={`${line.system}-${line.code}-${line.stageId ?? ''}-${line.measure}`}>
              <TableCell className="font-medium">{line.code}</TableCell>
              <TableCell>{model ? stageName(model, line.stageId) : (line.stageId ?? '无阶段')}</TableCell>
              <TableCell className="text-right tabular-nums">
                {line.quantity.toLocaleString('en-US', { maximumFractionDigits: 1 })} {line.per}
              </TableCell>
              {comparison.sources.map((s) => {
                const cell = line.bySource[s.sourceId]
                const isLow = line.lowestSourceId === s.sourceId
                const partialQty = cell && Math.abs(cell.quantity - line.quantity) > 1e-6
                const rateTitle = cell
                  ? `${fmt(cell.unitRate.minor, cell.unitRate.currency)}/${line.per}${cell.isBlendedRate ? '（加权平均）' : ''}`
                  : undefined
                return (
                  <TableCell key={s.sourceId} title={rateTitle} className={`text-right tabular-nums ${!cell ? 'text-danger-700 font-medium' : isLow ? 'font-semibold' : ''}`}>
                    {cell ? (
                      <>
                        <div>{fmt(cell.amount.minor, cell.amount.currency)}</div>
                        <div className="text-[11px] font-normal text-muted-foreground">
                          {fmt(cell.unitRate.minor, cell.unitRate.currency)}/{line.per}
                          {cell.isBlendedRate ? ' 均价' : ''}
                          {partialQty ? ` · ${cell.quantity.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${line.per}` : ''}
                        </div>
                      </>
                    ) : (
                      '已排除'
                    )}
                  </TableCell>
                )
              })}
              <TableCell className="text-right tabular-nums text-muted-foreground">
                {line.spread ? fmt(line.spread.minor, line.spread.currency) : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={3} className="font-medium">
              投标合计 / 人工工时
            </TableCell>
            {comparison.sources.map((s) => (
              <TableCell key={s.sourceId} className="text-right tabular-nums">
                <div className="font-semibold">{fmt(s.total.minor, s.total.currency)}</div>
                {s.breakdownTotals && <div className="text-[11px] font-normal text-muted-foreground">{s.breakdownTotals.laborHours.toLocaleString('en-US')} 人时</div>}
                {s.missingScopeCodes.length > 0 && <div className="text-[11px] font-medium text-danger-700">缺失 {s.missingScopeCodes.length} 个编码</div>}
              </TableCell>
            ))}
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}

/**
 * Rates whose breakdown doesn't add up to their unit rate (#780): the amounts use the unit rate, so the
 * material, labor and markup shown beside them don't reach it. Says which rates and by how much; null when none.
 */
export function BreakdownGapsNotice({ gaps }: { readonly gaps: PricedTakeoff['breakdownGaps'] }) {
  if (!gaps || gaps.length === 0) return null
  return (
    <Alert data-testid="price-with-breakdown-gaps">
      <AlertTriangle className="size-4" aria-hidden />
      <AlertTitle>
        {gaps.length === 1 ? '某项费率的构成项之和与其单价不符' : `${gaps.length} 个费率的构成项之和与各自单价不符`}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-1 text-xs">
        {gaps.map((g) => (
          <span key={`${g.system}-${g.code}-${g.measure}-${g.stageId ?? ''}-${g.typeId ?? ''}`} data-testid="price-with-breakdown-gap">
            {g.message}
          </span>
        ))}
      </AlertDescription>
    </Alert>
  )
}

function PricedTable({ model, readable, priced }: { readonly model: ModelState; readonly readable: ReadablePriceBook; readonly priced: PricedTakeoff }) {
  const { book } = readable
  const owner = book.owner.name ?? '其他公司'
  const whose = `${book.name}（${owner}）的 ${PRICE_BOOK_BASIS_LABELS[book.basis].toLowerCase()}，生效日期 ${book.effectiveDate}`
  const fmt = (minor: number) => formatMoney(money(minor, book.currency))
  const hasBreakdown = priced.breakdownTotals !== undefined

  if (priced.lines.length === 0 && priced.noRate.length === 0 && priced.unpriced.length === 0) {
    return <p className="text-sm text-muted-foreground">本模型中尚无来自 {book.name} 编码表的成本编码。请在类型或构件上设置成本编码后重新计价。</p>
  }

  return (
    <div className="flex flex-col gap-2">
      <BreakdownGapsNotice gaps={priced.breakdownGaps} />
      {priced.breakdownTotals && (
        <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-2 text-xs sm:grid-cols-6" data-testid="price-with-breakdown-summary">
          <div>
            <div className="text-muted-foreground">材料</div>
            <div className="font-semibold tabular-nums">{fmt(priced.breakdownTotals.material.minor)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">人工</div>
            <div className="font-semibold tabular-nums">{fmt(priced.breakdownTotals.labor.minor)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">预计人工工时</div>
            <div className="font-semibold tabular-nums">{priced.breakdownTotals.laborHours.toLocaleString('en-US')} 小时</div>
          </div>
          <div>
            <div className="text-muted-foreground">设备</div>
            <div className="font-semibold tabular-nums">{fmt(priced.breakdownTotals.equipment.minor)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">间接费（总包）</div>
            <div className="font-semibold tabular-nums">{fmt(priced.breakdownTotals.indirects.minor)}</div>
          </div>
          <div>
            <div className="text-muted-foreground">间接及利润 / 费用</div>
            <div className="font-semibold tabular-nums">{fmt(priced.breakdownTotals.markup.minor)}</div>
          </div>
        </div>
      )}
      <Table data-testid="price-with-table">
        <TableCaption>计价依据：{whose}。</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>成本编码</TableHead>
            <TableHead>阶段</TableHead>
            <TableHead className="text-right">数量</TableHead>
            {hasBreakdown && <TableHead className="text-right">材料</TableHead>}
            {hasBreakdown && <TableHead className="text-right">人工（小时）</TableHead>}
            <TableHead className="text-right">单价</TableHead>
            <TableHead className="text-right">金额</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {priced.lines.map((l) => (
            <TableRow key={l.takeoffKey} data-testid="price-with-line">
              <TableCell className="font-medium" title={l.description}>
                <div>{l.code}</div>
                {l.description && <div className="text-[11px] font-normal text-muted-foreground">{l.description}</div>}
              </TableCell>
              <TableCell>{stageName(model, l.stageId)}</TableCell>
              <TableCell className="text-right tabular-nums" title={`${l.quantityFrom.from}，${l.quantityFrom.elementCount} 个构件`}>
                {l.quantity.toLocaleString('en-US', { maximumFractionDigits: 2 })} {l.per}
              </TableCell>
              {hasBreakdown && <TableCell className="text-right tabular-nums text-muted-foreground">{l.breakdown ? fmt(l.breakdown.material.minor) : '—'}</TableCell>}
              {hasBreakdown && (
                <TableCell className="text-right tabular-nums text-muted-foreground" title={l.breakdown?.crews?.join(', ')}>
                  {l.breakdown ? `${fmt(l.breakdown.labor.minor)} (${l.breakdown.laborHours.toLocaleString('en-US')}h)` : '—'}
                </TableCell>
              )}
              <TableCell className="text-right tabular-nums">{fmt(l.unitRate.minor)}</TableCell>
              <TableCell className="text-right tabular-nums" title={`From ${whose}`}>
                {fmt(l.amount.minor)}
              </TableCell>
            </TableRow>
          ))}
          {priced.noRate.map((l) => (
            <TableRow key={`no-rate-${l.system}-${l.code}-${l.stageId ?? ''}`} data-testid="price-with-no-price">
              <TableCell className="font-medium">{l.code}</TableCell>
              <TableCell>{stageName(model, l.stageId)}</TableCell>
              <TableCell className="text-right text-muted-foreground">
                {l.elementCount} element{l.elementCount === 1 ? '' : 's'}
              </TableCell>
              <TableCell colSpan={hasBreakdown ? 4 : 2} className="text-right text-muted-foreground">
                无价格：{book.name} 无 {l.code} 的费率
              </TableCell>
            </TableRow>
          ))}
          {priced.unpriced.map((u) => (
            <TableRow key={`unpriced-${u.takeoffKey}`} data-testid="price-with-no-price">
              <TableCell className="font-medium">{u.code ?? u.groupLabel}</TableCell>
              <TableCell>{u.stageId !== undefined ? stageName(model, u.stageId) : ''}</TableCell>
              <TableCell className="text-right text-muted-foreground">
                {u.elementCount !== undefined ? `${u.elementCount} element${u.elementCount === 1 ? '' : 's'}` : u.measure.replace(/^qto\./, '').replace(/_/g, ' ')}
              </TableCell>
              <TableCell colSpan={hasBreakdown ? 4 : 2} className="text-right text-muted-foreground">
                No price: {u.reason}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={hasBreakdown ? 6 : 4}>
              {priced.coverage.status === 'unpriced'
                ? `Nothing priced (${owner}'s prices — no rates matched these elements)`
                : `Total of priced lines (${owner}'s prices${priced.noRate.length + priced.unpriced.length > 0 ? '; lines with no price are not included' : ''})`}
            </TableCell>
            <TableCell className="text-right font-semibold tabular-nums" data-testid="price-with-total">
              {priced.coverage.status === 'unpriced' ? 'No price' : fmt(priced.total.minor)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}
