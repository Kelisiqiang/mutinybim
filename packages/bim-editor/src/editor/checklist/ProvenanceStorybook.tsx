'use client'

import { useMemo, useState } from 'react'
import { BookOpen, Globe, History, Lock, Search, ShieldCheck, Sparkles, User } from 'lucide-react'
import {
  documentEvidenceOf,
  documentLocatorWords,
  elementValues,
  sheetsShowingElements,
  type BimElement,
  type DeterminationElement,
  type DocumentEvidenceAnchor,
  type ModelState,
  type RequirementStateElement,
} from '@permitzip/bim-kernel'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Input } from '../../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemHeader, ItemTitle } from '../../ui/item'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'

/**
 * Provenance Storybook: chronological human-readable feed of model engineering
 * decisions, determinations, requirement overrides, and script provenance.
 *
 * Clearly distinguishes **Public** engineering rationale (safe for permit sets
 * and external stakeholders) from **Private (internal)** QA/correspondence notes,
 * while surfacing author/agent attribution, timestamps, target element links,
 * and superseded decision history.
 */

export interface ProvenanceStorybookProps {
  readonly model: ModelState | null
  readonly onSelect?: (ids: readonly string[]) => void
  readonly onOpenSheet?: (sheetId: string) => void
  readonly focusRecordId?: string | null
}

type StorybookFilter = 'all' | 'active' | 'superseded' | 'private' | 'pending-evidence'

interface StorybookEntry {
  readonly id: string
  readonly kind: 'determination' | 'requirement_state' | 'script_provenance'
  readonly key: string
  readonly title: string
  readonly valueText: string
  readonly status: 'active' | 'superseded' | 'draft' | 'verified' | 'overridden' | 'withdrawn' | 'script'
  readonly isSuperseded: boolean
  readonly author: string
  readonly timestamp: string | null
  readonly sortTimeMs: number
  readonly targetIds: readonly string[]
  readonly targetLabels: readonly { readonly id: string; readonly label: string }[]
  readonly publicNote: string | null
  readonly privateNote: string | null
  readonly supersedesId: string | null
  readonly supersededByIds: readonly string[]
  readonly edition: string | null
  readonly confidence: string | null
  readonly evidence?: readonly { readonly anchor: DocumentEvidenceAnchor; readonly input: string; readonly observation: string }[]
}

const hasPendingEvidence = (entry: StorybookEntry): boolean => entry.status === 'draft' && Boolean(entry.evidence?.some((item) => item.anchor.reading === 'ocr_pending'))

function elementDisplayLabel(model: ModelState, id: string): string {
  const el = model.elements[id]
  if (!el) return id
  if ('mark' in el && typeof el.mark === 'string' && el.mark.trim()) return el.mark.trim()
  if ('name' in el && typeof el.name === 'string' && el.name.trim()) return el.name.trim()
  if ('label' in el && typeof el.label === 'string' && el.label.trim()) return el.label.trim()
  return id
}

function formatKeyHeading(key: string): string {
  return key
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function formatTimestamp(iso: string | null): string | null {
  if (!iso) return null
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return iso
  const d = new Date(parsed)
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

function buildStorybookEntries(model: ModelState | null): readonly StorybookEntry[] {
  if (!model) return []
  const all = elementValues(model.elements).filter((el) => !('deleted' in el && el.deleted))

  // Index superseded relationships across determinations so every superseded card links to its replacement.
  const supersededByMap = new Map<string, string[]>()
  for (const el of all) {
    if (el.kind === 'determination' && el.determination.supersedes) {
      const list = supersededByMap.get(el.determination.supersedes) ?? []
      list.push(el.id)
      supersededByMap.set(el.determination.supersedes, list)
    }
  }

  const entries: StorybookEntry[] = []

  for (const el of all) {
    if (el.kind === 'determination') {
      const det = (el as DeterminationElement).determination
      const targetIds = det.subject.id ? [det.subject.id] : []
      const targetLabels = targetIds.map((id) => ({ id, label: elementDisplayLabel(model, id) }))
      const supersededByIds = supersededByMap.get(el.id) ?? []
      const isSuperseded = det.status === 'superseded' || supersededByIds.length > 0
      const publicNote = (det.publicNote ?? det.reasoning ?? '').trim() || null
      const privateNote = (det.privateNote ?? '').trim() || null
      const valueText = `${String(det.value)}${det.unit ? ` ${det.unit}` : ''}`
      const sortTimeMs = det.decidedAt && Number.isFinite(Date.parse(det.decidedAt)) ? Date.parse(det.decidedAt) : 0
      const evidence = (det.inputs ?? []).flatMap((source) => {
        const anchor = documentEvidenceOf(source.evidence)
        return anchor ? [{ anchor, input: source.key, observation: source.value === undefined ? '' : `${source.value}${source.unit ? ` ${source.unit}` : ''}`.slice(0, 100) }] : []
      })

      entries.push({
        id: el.id,
        kind: 'determination',
        key: det.key,
        title: det.title?.trim() || formatKeyHeading(det.key),
        valueText,
        status: isSuperseded ? 'superseded' : det.status === 'draft' ? 'draft' : 'active',
        isSuperseded,
        author: det.decidedBy || '未知作者',
        timestamp: det.decidedAt ?? null,
        sortTimeMs,
        targetIds,
        targetLabels,
        publicNote,
        privateNote,
        supersedesId: det.supersedes ?? null,
        supersededByIds,
        edition: det.edition ?? null,
        confidence: det.confidence ?? null,
        ...(evidence.length ? { evidence } : {}),
      })
    } else if (el.kind === 'requirement_state') {
      const st = (el as RequirementStateElement).state
      const anchorId = st.requirementId.split(':').at(-1)
      const targetIds = anchorId && anchorId !== 'model' && model.elements[anchorId] ? [anchorId] : []
      const targetLabels = targetIds.map((id) => ({ id, label: elementDisplayLabel(model, id) }))
      const publicNote = (st.publicNote ?? st.reason ?? '').trim() || null
      const privateNote = (st.privateNote ?? '').trim() || null
      const sortTimeMs = st.at && Number.isFinite(Date.parse(st.at)) ? Date.parse(st.at) : 0
      const reqParts = st.requirementId.split(':')
      const key = reqParts.length >= 3 ? reqParts[2]! : st.requirementId

      entries.push({
        id: el.id,
        kind: 'requirement_state',
        key,
        title: `要求状态 ${st.status}：${formatKeyHeading(key)}`,
        valueText: st.value !== undefined ? `${String(st.value)}${st.unit ? ` ${st.unit}` : ''}` : st.status,
        status: st.status === 'withdrawn' ? 'withdrawn' : st.status === 'overridden' ? 'overridden' : 'verified',
        isSuperseded: st.status === 'withdrawn',
        author: st.by || '未知作者',
        timestamp: st.at ?? null,
        sortTimeMs,
        targetIds,
        targetLabels,
        publicNote,
        privateNote,
        supersedesId: null,
        supersededByIds: [],
        edition: null,
        confidence: null,
      })
    }
  }

  // Group any script-authored element provenance metadata (`provenance` / `scriptHash`) into concise script entries.
  const scriptBuckets = new Map<string, { label: string; author: string; at: string | null; ids: string[] }>()
  for (const el of all as readonly (BimElement & { readonly provenance?: { readonly scriptHash?: string; readonly label?: string; readonly by?: string; readonly at?: string } })[]) {
    const prov = el.provenance
    if (!prov?.scriptHash) continue
    const bucket = scriptBuckets.get(prov.scriptHash) ?? {
      label: prov.label || `脚本 ${prov.scriptHash.slice(0, 8)}`,
      author: prov.by || '脚本智能体',
      at: prov.at ?? null,
      ids: [],
    }
    bucket.ids.push(el.id)
    scriptBuckets.set(prov.scriptHash, bucket)
  }
  for (const [hash, bucket] of scriptBuckets) {
    const sortTimeMs = bucket.at && Number.isFinite(Date.parse(bucket.at)) ? Date.parse(bucket.at) : 0
    entries.push({
      id: `script-${hash}`,
      kind: 'script_provenance',
      key: `script.${hash.slice(0, 8)}`,
      title: bucket.label,
      valueText: `创建了 ${bucket.ids.length} 个构件`,
      status: 'script',
      isSuperseded: false,
      author: bucket.author,
      timestamp: bucket.at,
      sortTimeMs,
      targetIds: bucket.ids,
      targetLabels: bucket.ids.slice(0, 4).map((id) => ({ id, label: elementDisplayLabel(model, id) })),
      publicNote: `通过脚本哈希 ${hash.slice(0, 12)} 创建，影响了 ${bucket.ids.length} 个模型构件。`,
      privateNote: null,
      supersedesId: null,
      supersededByIds: [],
      edition: null,
      confidence: null,
    })
  }

  // Chronological newest-first; tie-break active before superseded, then id.
  entries.sort((a, b) => {
    if (b.sortTimeMs !== a.sortTimeMs) return b.sortTimeMs - a.sortTimeMs
    if (a.isSuperseded !== b.isSuperseded) return a.isSuperseded ? 1 : -1
    return a.id.localeCompare(b.id)
  })
  return entries
}

export function ProvenanceStorybook({ model, onSelect, onOpenSheet, focusRecordId = null }: ProvenanceStorybookProps) {
  const [filter, setFilter] = useState<StorybookFilter>('all')
  const [query, setQuery] = useState('')

  const strictActive = model?.settings.strictProvenance === true
  const entries = useMemo(() => buildStorybookEntries(model), [model])

  const activeCount = entries.filter((e) => !e.isSuperseded && e.status !== 'draft').length
  const supersededCount = entries.filter((e) => e.isSuperseded).length
  const privateCount = entries.filter((e) => e.privateNote !== null).length
  const pendingCount = entries.filter(hasPendingEvidence).length

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries.filter((e) => {
      if (filter === 'active' && (e.isSuperseded || e.status === 'draft')) return false
      if (filter === 'superseded' && !e.isSuperseded) return false
      if (filter === 'private' && !e.privateNote) return false
      if (filter === 'pending-evidence' && !hasPendingEvidence(e)) return false
      if (!q) return true
      return (
        e.title.toLowerCase().includes(q) ||
        e.key.toLowerCase().includes(q) ||
        e.valueText.toLowerCase().includes(q) ||
        e.author.toLowerCase().includes(q) ||
        (e.publicNote?.toLowerCase().includes(q) ?? false) ||
        (e.privateNote?.toLowerCase().includes(q) ?? false) ||
        e.evidence?.some(({ anchor }) => anchor.assetRef.toLowerCase().includes(q) || documentLocatorWords(anchor).toLowerCase().includes(q)) ||
        e.targetLabels.some((t) => t.label.toLowerCase().includes(q) || t.id.toLowerCase().includes(q))
      )
    })
  }, [entries, filter, query])

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="provenance-storybook">
      <div
        className={`flex items-start justify-between gap-2 rounded-md border p-2.5 ${
          strictActive ? 'border-primary/40 bg-primary/5' : 'bg-muted/30'
        }`}
        data-testid="storybook-header"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <BookOpen className="size-3.5 text-primary" aria-hidden />
            <span className="text-xs font-medium">溯源故事簿</span>
            <Badge variant={strictActive ? 'default' : 'outline'} className="text-[10px]" data-testid="storybook-strict-badge">
              <ShieldCheck className="mr-1 size-3" aria-hidden />
              {strictActive ? '严格溯源已启用' : '严格溯源已关闭'}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            按时间顺序记录工程决定、公开理由、内部私有 QA 笔记以及已被取代的历史。
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="storybook-summary">
        <Badge variant="secondary">{entries.length} 条记录</Badge>
        <Badge variant="outline">{activeCount} 项生效中</Badge>
        {supersededCount > 0 ? <Badge variant="outline">{supersededCount} 项已取代</Badge> : null}
        {privateCount > 0 ? (
          <Badge variant="secondary" data-testid="storybook-private-count">
            <Lock className="mr-1 size-3" aria-hidden />
            {privateCount} 条内部笔记
          </Badge>
        ) : null}
      </div>

      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={filter}
        onValueChange={(v) => v && setFilter(v as StorybookFilter)}
        aria-label="筛选溯源条目"
        className="max-w-full flex-wrap justify-start"
        data-testid="storybook-filters"
      >
        <ToggleGroupItem value="all" data-testid="storybook-filter-all">
          全部 {entries.length}
        </ToggleGroupItem>
        <ToggleGroupItem value="active" data-testid="storybook-filter-active">
          生效中 {activeCount}
        </ToggleGroupItem>
        <ToggleGroupItem value="superseded" data-testid="storybook-filter-superseded">
          已取代 {supersededCount}
        </ToggleGroupItem>
        <ToggleGroupItem value="private" data-testid="storybook-filter-private">
          私有 {privateCount}
        </ToggleGroupItem>
        {pendingCount ? <ToggleGroupItem value="pending-evidence" data-testid="storybook-filter-pending-evidence">待 OCR 审查 {pendingCount}</ToggleGroupItem> : null}
      </ToggleGroup>

      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索决定、作者、构件、笔记…"
          aria-label="搜索溯源故事簿"
          className="h-8 pl-8 text-xs"
          data-testid="storybook-search"
        />
      </div>

      {filtered.length === 0 ? (
        <Empty className="border" data-testid="storybook-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpen />
            </EmptyMedia>
            <EmptyTitle>{entries.length === 0 ? '暂无溯源条目' : '没有匹配的条目'}</EmptyTitle>
            <EmptyDescription>
              {entries.length === 0
                ? '决定、要求覆盖和脚本生成的决定将按时间顺序显示在此处。'
                : '请调整筛选条件或搜索关键词以查看其他溯源记录。'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ItemGroup className="max-h-96 gap-2 overflow-y-auto pr-1" data-testid="storybook-list">
          {filtered.map((entry) => {
            const isAgent = /agent|bot|script/i.test(entry.author)
            const formattedTime = formatTimestamp(entry.timestamp)
            return (
              <Item
                key={entry.id}
                variant={entry.isSuperseded ? 'muted' : 'outline'}
                size="sm"
                className={entry.isSuperseded ? 'opacity-80' : undefined}
                data-testid={`storybook-entry-${entry.id}`}
                data-status={entry.status}
              >
                <ItemHeader className="min-w-0 flex-wrap gap-1.5">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <ItemTitle className="text-xs font-semibold">{entry.title}</ItemTitle>
                    <Badge
                      variant={entry.isSuperseded ? 'outline' : entry.kind === 'script_provenance' ? 'secondary' : 'default'}
                      className="text-[10px]"
                      data-testid={`storybook-status-${entry.id}`}
                    >
                      {entry.isSuperseded ? (
                        <>
                          <History className="mr-1 size-2.5" aria-hidden />
                          Superseded
                        </>
                      ) : entry.kind === 'script_provenance' ? (
                        '脚本'
                      ) : entry.status === 'draft' ? (
                        '草稿'
                      ) : (
                        '生效中'
                      )}
                    </Badge>
                    {entry.edition ? (
                      <Badge variant="outline" className="text-[10px]">
                        {entry.edition}
                      </Badge>
                    ) : null}
                  </span>
                </ItemHeader>

                <ItemContent className="min-w-0 basis-full gap-1.5">
                  <p className="font-mono text-[11px] font-medium text-foreground [overflow-wrap:anywhere]" data-testid={`storybook-value-${entry.id}`}>
                    {entry.valueText}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1" data-testid={`storybook-author-${entry.id}`}>
                      {isAgent ? <Sparkles className="size-3 text-primary" aria-hidden /> : <User className="size-3" aria-hidden />}
                      {entry.author}
                    </span>
                    {formattedTime ? (
                      <span data-testid={`storybook-time-${entry.id}`}>· {formattedTime}</span>
                    ) : null}
                    {entry.targetLabels.length > 0 ? (
                      <span className="inline-flex flex-wrap items-center gap-1">
                        ·
                        {entry.targetLabels.map((t) =>
                          onSelect ? (
                            <Button
                              key={t.id}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-5 px-1.5 font-mono text-[10px]"
                              onClick={() => onSelect([t.id])}
                              data-testid={`storybook-target-${entry.id}-${t.id}`}
                            >
                              {t.label}
                            </Button>
                          ) : (
                            <Badge key={t.id} variant="outline" className="font-mono text-[10px]" data-testid={`storybook-target-${entry.id}-${t.id}`}>
                              {t.label}
                            </Badge>
                          ),
                        )}
                      </span>
                    ) : null}
                    {model && onOpenSheet && entry.targetIds.length > 0 ? (() => {
                      const sheets = sheetsShowingElements(model, entry.targetIds).slice(0, 4)
                      if (sheets.length === 0) return null
                      return (
                        <span className="inline-flex flex-wrap items-center gap-1">
                          · 图纸：
                          {sheets.map((s) => (
                            <Button
                              key={s.sheetId}
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="h-5 px-1.5 font-mono text-[10px]"
                              title={`Open Sheet ${s.sheetNumber} — ${s.sheetTitle}`}
                              onClick={() => onOpenSheet(s.sheetId)}
                              data-testid={`storybook-sheet-${entry.id}-${s.sheetId}`}
                            >
                              {s.sheetNumber}
                            </Button>
                          ))}
                        </span>
                      )
                    })() : null}
                    {focusRecordId === entry.id ? (
                      <Badge variant="default" className="h-4 px-1.5 text-[10px]">来自图纸链接</Badge>
                    ) : null}
                  </div>

                  {entry.supersedesId ? (
                    <p className="text-[11px] text-muted-foreground" data-testid={`storybook-supersedes-${entry.id}`}>
                      取代了 <span className="font-mono">{entry.supersedesId}</span>
                    </p>
                  ) : null}
                  {entry.supersededByIds.length > 0 ? (
                    <p className="text-[11px] text-muted-foreground" data-testid={`storybook-superseded-by-${entry.id}`}>
                      被 <span className="font-mono">{entry.supersededByIds.join(', ')}</span> 取代
                    </p>
                  ) : null}

                  {entry.evidence?.length ? <ul className="space-y-1 text-[11px]" aria-label="来源证据">
                    {entry.evidence.filter(({ anchor }) => filter !== 'pending-evidence' || anchor.reading === 'ocr_pending').slice(0, 8).map(({ anchor, input, observation }, index) => <li key={`${input}-${index}`} className="rounded border p-2" data-testid="storybook-source-evidence">
                      <p className="font-medium">{input}{observation ? ` · ${observation}` : ''}</p>
                      <p className="break-all font-mono">{anchor.assetRef} · {documentLocatorWords(anchor)}</p>
                      <p className="break-all font-mono text-muted-foreground">{anchor.digest}</p>
                      {anchor.reading === 'ocr_pending' ? <Badge variant="outline">待 OCR 审查</Badge> : null}
                    </li>)}
                  </ul> : null}

                  {entry.publicNote ? (
                    <div
                      className="rounded border border-border/70 bg-background/80 p-2"
                      data-testid={`storybook-public-note-${entry.id}`}
                    >
                      <div className="mb-1 flex items-center gap-1">
                        <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                          <Globe className="mr-1 size-2.5" aria-hidden />
                          公开
                        </Badge>
                      </div>
                      <ItemDescription className="line-clamp-none text-xs text-foreground">
                        {entry.publicNote}
                      </ItemDescription>
                    </div>
                  ) : null}

                  {entry.privateNote ? (
                    <div
                      className="rounded border border-warning-300 bg-warning-50 p-2"
                      data-testid={`storybook-private-note-${entry.id}`}
                    >
                      <div className="mb-1 flex items-center gap-1">
                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                          <Lock className="mr-1 size-2.5" aria-hidden />
                          私有（内部）
                        </Badge>
                      </div>
                      <ItemDescription className="line-clamp-none text-xs text-foreground">
                        {entry.privateNote}
                      </ItemDescription>
                    </div>
                  ) : null}
                </ItemContent>
              </Item>
            )
          })}
        </ItemGroup>
      )}
    </div>
  )
}
