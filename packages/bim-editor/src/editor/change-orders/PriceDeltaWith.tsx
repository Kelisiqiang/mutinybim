'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { formatMoney, money } from '@permitzip/bim-units'
import { priceQuantityDeltas, type PricedDelta, type QuantityDelta } from '@permitzip/bim-kernel'
import { PackSet } from '@permitzip/bim-kernel/packs'
import { Button } from '../../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { priceBooksApiFrom } from '../../contracts/bim/cost-source/client'
import { priceBookCostSource } from '../../contracts/bim/cost-source/cost-source'
import type { PriceBookSummary, ReadablePriceBook } from '../../contracts/bim/cost-source/types'

type Books = { readonly kind: 'loading' } | { readonly kind: 'error'; readonly message: string } | { readonly kind: 'ready'; readonly books: readonly PriceBookSummary[] }
type Book = { readonly kind: 'none' } | { readonly kind: 'loading' } | { readonly kind: 'error'; readonly message: string } | { readonly kind: 'ready'; readonly readable: ReadablePriceBook }
type Priced = Exclude<Book, { readonly kind: 'ready' }> | { readonly kind: 'ready'; readonly priced: PricedDelta; readonly book: string }

const NOTHING = '__none__'
const NO_SET = PackSet.create([])
type PriceBooksApi = ReturnType<typeof priceBooksApiFrom>

/**
 * The line above the priced rows, read from the result's coverage. With no
 * line priced it shows no amount, so a change the book can't price never
 * reads as costing nothing; with some lines unpriced it says how many the
 * total leaves out. A change with no quantity lines has nothing to price,
 * and says so instead of "$0.00".
 */
function headline(priced: PricedDelta, deltas: number, book: string, show: (m: { minor: number; currency: string }) => string): string {
  if (deltas === 0) return '本变更没有需要计价的工程量行。'
  const { status, unpricedCount } = priced.coverage
  if (status === 'unpriced') return `本变更中没有任何项目能在${book}中计价。`
  if (status === 'complete') return `${show(priced.total)}（使用${book}）。`
  const left = unpricedCount === 1 ? '有 1 行无价格，未计入合计。' : `有 ${unpricedCount} 行无价格，未计入合计。`
  return `${show(priced.total)}（使用${book}）。${left}`
}

/** A book as the picker lists it: its name, and whose it is. */
function bookWords(b: PriceBookSummary): string {
  return `${b.name}（${b.mine ? '你的公司' : (b.owner.name ?? '另一家公司')}）`
}

/** A number for each price-book service this page has used, so a new one starts the picker over. */
const serviceIds = new WeakMap<PriceBooksApi, number>()
let lastServiceId = 0
function serviceId(api: PriceBooksApi): number {
  const known = serviceIds.get(api)
  if (known !== undefined) return known
  lastServiceId += 1
  serviceIds.set(api, lastServiceId)
  return lastServiceId
}

/**
 * Price this change with a price book you can read, here in your browser
 * only. Optional: the change order itself never carries a price, and nothing
 * here is saved or sent. Every amount names its book and owner; a code the
 * book has no rate for says "No price", never $0. The picked book stays
 * picked when `deltas` change, and the change is priced again. Another
 * project, or another price-book service, starts over with nothing picked,
 * and a read still out for the old one is never shown.
 */
export function PriceDeltaWith({ projectId, deltas }: { readonly projectId: string; readonly deltas: readonly QuantityDelta[] }) {
  const costSource = useEditorHost().data.costSource
  const priceBooksApi = useMemo(() => priceBooksApiFrom(costSource), [costSource])
  return <PickAndPrice key={`${serviceId(priceBooksApi)}|${projectId}`} projectId={projectId} deltas={deltas} priceBooksApi={priceBooksApi} />
}

function PickAndPrice({ projectId, deltas, priceBooksApi }: { readonly projectId: string; readonly deltas: readonly QuantityDelta[]; readonly priceBooksApi: PriceBooksApi }) {
  const [attempt, setAttempt] = useState(0)
  const [books, setBooks] = useState<Books>({ kind: 'loading' })
  const [picked, setPicked] = useState<string>(NOTHING)
  const [book, setBook] = useState<Book>({ kind: 'none' })
  // Goes up on every pick and when this picker goes away. A read shows only if
  // nothing has happened since it started, so a slow read of an earlier pick
  // (even of the same book, picked A, then B, then A again) never lands.
  const readSeq = useRef(0)

  useEffect(
    () => () => {
      readSeq.current += 1
    },
    [],
  )

  useEffect(() => {
    let live = true
    priceBooksApi.list(projectId).then(
      (r) => live && setBooks({ kind: 'ready', books: r.books }),
      (err: unknown) => {
        console.error('[PriceDeltaWith] listing price books failed', err)
        if (live) setBooks({ kind: 'error', message: err instanceof Error ? err.message : '你的价格手册未能加载。' })
      },
    )
    return () => {
      live = false
    }
  }, [priceBooksApi, projectId, attempt])

  async function pick(id: string) {
    const seq = (readSeq.current += 1)
    setPicked(id)
    if (id === NOTHING) return setBook({ kind: 'none' })
    setBook({ kind: 'loading' })
    try {
      const readable = await priceBooksApi.read(id, projectId)
      if (readSeq.current === seq) setBook({ kind: 'ready', readable })
    } catch (err) {
      console.error('[PriceDeltaWith] reading the price book failed', err)
      if (readSeq.current === seq) setBook({ kind: 'error', message: err instanceof Error ? err.message : '无法读取该价格手册。' })
    }
  }

  const priced = useMemo<Priced>(() => {
    if (book.kind !== 'ready') return book
    try {
      const source = priceBookCostSource(book.readable)
      return { kind: 'ready', priced: priceQuantityDeltas(deltas, NO_SET, source.id, book.readable.readerCompany.organizationId, [source]), book: bookWords(book.readable.book) }
    } catch (err) {
      console.error('[PriceDeltaWith] pricing the change failed', err)
      return { kind: 'error', message: err instanceof Error ? err.message : '无法用该手册为本变更计价。' }
    }
  }, [book, deltas])

  if (books.kind === 'loading') return <p className="text-xs text-muted-foreground">正在加载你的价格手册…</p>
  if (books.kind === 'error') {
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs text-destructive">
        {books.message}
        <Button size="sm" variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
          重试
        </Button>
      </p>
    )
  }
  if (books.books.length === 0) return <p className="text-xs text-muted-foreground">若要在本地为本变更计价，请在“设置 › 价格手册”中添加一本价格手册。</p>
  const show = (m: { minor: number; currency: string }) => formatMoney(money(m.minor, m.currency))
  return (
    <div className="flex flex-col gap-2">
      <Select value={picked} onValueChange={(v) => void pick(v)}>
        <SelectTrigger aria-label="计价所用" className="w-full">
          <SelectValue placeholder="用你自己的手册计价（可选）" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NOTHING}>不予计价</SelectItem>
          {books.books.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              {bookWords(b)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {priced.kind === 'loading' ? (
        <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner aria-hidden /> 正在浏览器中计价…
        </p>
      ) : priced.kind === 'error' ? (
        <p className="text-xs text-destructive">{priced.message}</p>
      ) : priced.kind === 'ready' ? (
        <div className="text-xs">
          <p className="font-medium" data-testid="price-delta-headline">
            {headline(priced.priced, deltas.length, priced.book, show)} 仅你本人可见；不会被保存。
          </p>
          <ul className="text-muted-foreground">
            {priced.priced.lines.map((l, i) => (
              <li key={`${i}|${l.group}|${l.measure}`}>
                {l.label}: {show(l.amount)}
              </li>
            ))}
            {priced.priced.noRate.map((l, i) => (
              <li key={`no:${i}|${l.group}`}>{l.label}: 本手册中无价格</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
