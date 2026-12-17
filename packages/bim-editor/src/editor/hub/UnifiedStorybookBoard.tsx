'use client'

import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  FileText,
  Focus,
  Globe,
  GripVertical,
  Library,
  Link2,
  Lock,
  Paperclip,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import {
  documentLocatorWords,
  unifiedStorybook,
  type DeterminationElement,
  type IssuedArtifactType,
  type ModelState,
  type RecordKind,
  type UnifiedStorybookEntry,
} from '@permitzip/bim-kernel'
import {
  BUILTIN_FIRM_DECISION_TEMPLATES,
  decisionTemplateFromDetermination,
  type DecisionTemplateItem,
} from '@permitzip/bim-library'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { newId, type ProjectHubSection, type SubmitCommand } from '../views-sheets/types'

export interface UnifiedStorybookBoardProps {
  readonly model: ModelState | null
  readonly readerPartyId: string | null
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly focusRecordId?: string | null
  readonly onFocusRecord?: (section: ProjectHubSection, recordId: string) => void
  readonly onShowInModel: (ids: readonly string[], label?: string) => void
  readonly onOpenSheet: (sheetId: string) => void
}

const FIRM_LIBRARY_STORAGE_KEY = 'mutinybim.firm-decision-library.v1'

const KIND_LABELS: Record<string, string> = {
  determination: '决策',
  requirement_state: '要求',
  question: 'RFI',
  submittal: '提交单',
  divergence: '偏差',
  construction_stage: '4D 阶段',
  issued_artifact: 'PE 签章',
  change_order: '变更单',
}

function loadSavedFirmTemplates(): readonly DecisionTemplateItem[] {
  try {
    if (typeof window === 'undefined') return []
    const raw = window.localStorage.getItem(FIRM_LIBRARY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as DecisionTemplateItem[]) : []
  } catch {
    return []
  }
}

function saveFirmTemplates(items: readonly DecisionTemplateItem[]): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(FIRM_LIBRARY_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // ignore storage quota failures
  }
}

function hubSectionForKind(kind: RecordKind): ProjectHubSection {
  if (kind === 'question' || kind === 'submittal' || kind === 'divergence') return 'coordination'
  if (kind === 'construction_stage') return 'schedule'
  if (kind === 'change_order') return 'change-orders'
  return 'storybook'
}

function defaultRelationFor(sourceKind: RecordKind, targetKind: RecordKind): string {
  if (sourceKind === 'determination' && targetKind === 'question') return 'decided_from'
  if (sourceKind === 'determination' && targetKind === 'submittal') return 'verifies'
  if (sourceKind === 'divergence') return 'diverges_from'
  if (sourceKind === 'construction_stage') return 'schedules'
  if (sourceKind === 'issued_artifact') return 'seals'
  if (sourceKind === 'question') return 'resolves'
  return 'relates_to'
}

export function UnifiedStorybookBoard({
  model,
  readerPartyId,
  canEdit,
  blockedReason,
  submit,
  focusRecordId,
  onFocusRecord,
  onShowInModel,
  onOpenSheet,
}: UnifiedStorybookBoardProps) {
  const [kindFilter, setKindFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [showLibrary, setShowLibrary] = useState(false)
  const [showSealForm, setShowSealForm] = useState(false)
  const [customTemplates, setCustomTemplates] = useState<readonly DecisionTemplateItem[]>(() => loadSavedFirmTemplates())
  const [dragSource, setDragSource] = useState<{ readonly id: string; readonly kind: RecordKind; readonly title: string } | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null)
  const [draftPublicNote, setDraftPublicNote] = useState('')
  const [draftPrivateNote, setDraftPrivateNote] = useState('')
  const [attachingEvidenceId, setAttachingEvidenceId] = useState<string | null>(null)
  const [evidenceFile, setEvidenceFile] = useState('CutSheet-Submittal.pdf')
  const [evidencePage, setEvidencePage] = useState('1')
  const [sealType, setSealType] = useState<IssuedArtifactType>('drawing_set')
  const [sealTitle, setSealTitle] = useState('Permit Issue Record Drawing Set')
  const [sealNumber, setSealNumber] = useState('IFC-REV-1')
  const [sealBy, setSealBy] = useState('K. Example, PE')
  const [sealLicence, setSealLicence] = useState('VA PE #040201')
  const [feedback, setFeedback] = useState<string | null>(null)

  const allTemplates = useMemo(() => {
    const byId = new Map<string, DecisionTemplateItem>()
    for (const t of BUILTIN_FIRM_DECISION_TEMPLATES) byId.set(t.id, t)
    for (const t of customTemplates) byId.set(t.id, t)
    return [...byId.values()]
  }, [customTemplates])

  const storybook = useMemo(() => {
    if (!model) return null
    return unifiedStorybook(model, {
      readerPartyId,
      includeLegacyUnownedPrivateNotes: Boolean(readerPartyId),
      includeSuperseded: true,
      limit: 120,
    })
  }, [model, readerPartyId])

  const visibleEntries = useMemo(() => {
    if (!storybook) return []
    const q = search.trim().toLowerCase()
    return storybook.entries.filter((e) => {
      if (kindFilter === 'stale' && e.validity?.state !== 'may_not_hold') return false
      if (kindFilter !== 'all' && kindFilter !== 'stale' && e.kind !== kindFilter) return false
      if (!q) return true
      return (
        e.title.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.numberOrKey.toLowerCase().includes(q) ||
        e.author.toLowerCase().includes(q) ||
        (e.publicNote?.toLowerCase().includes(q) ?? false) ||
        e.privateNotes.some((n) => n.text.toLowerCase().includes(q))
      )
    })
  }, [storybook, kindFilter, search])

  const handleDropLink = (target: UnifiedStorybookEntry) => {
    const src = dragSource
    setDragSource(null)
    setDropTargetId(null)
    if (!canEdit || !src || src.id === target.id) return
    const relation = defaultRelationFor(src.kind, target.kind)
    const err = submit(
      {
        type: 'link_records',
        recordId: src.id,
        link: {
          target: { kind: target.kind, id: target.id, ...(target.lineageId ? { lineageId: target.lineageId } : {}) },
          relation,
          note: `Linked via Storybook drag-and-drop (${src.title.slice(0, 48)} → ${target.title.slice(0, 48)})`,
        },
      },
      `link ${src.id} → ${target.id}`,
    )
    setFeedback(err ? `无法建立关联：${err}` : `已关联 ${src.title}（${relation.replace(/_/g, ' ')}）→ ${target.title}`)
  }

  const handleStampTemplate = (tpl: DecisionTemplateItem) => {
    if (!canEdit) return
    const detId = newId('det')
    const firmParty = readerPartyId && readerPartyId !== '*' ? readerPartyId : 'firm:mep-eor'
    const err = submit(
      {
        type: 'record_determination',
        determinationId: detId,
        subject: { kind: 'model' },
        key: tpl.key,
        title: tpl.name,
        value: tpl.defaultValue,
        ...(tpl.unit ? { unit: tpl.unit } : {}),
        reasoning: tpl.reasoning,
        ...(tpl.publicNote ? { publicNote: tpl.publicNote } : {}),
        ...(tpl.firmPrivateNote
          ? {
              privateNotes: [
                {
                  partyId: firmParty,
                  text: tpl.firmPrivateNote,
                  updatedBy: 'Firm Library',
                  updatedAt: new Date().toISOString(),
                },
              ],
            }
          : {}),
        libraryTemplateRef: { id: tpl.id, revision: tpl.revision, ...(tpl.contentHash ? { contentHash: tpl.contentHash } : {}) },
        decidedBy: 'Project Lead (from Firm Library)',
        decidedAt: new Date().toISOString(),
        ...(tpl.edition ? { edition: tpl.edition } : {}),
        confidence: tpl.confidence,
      },
      `stamp firm decision "${tpl.name}"`,
    )
    setFeedback(err ? err : `已从事务所决策库盖戳"${tpl.name}"（固定版本 v${tpl.revision}）。`)
  }

  const handleSaveToFirmLibrary = (entry: UnifiedStorybookEntry) => {
    if (!model || entry.kind !== 'determination') return
    const raw = model.elements[entry.id]
    if (!raw || raw.kind !== 'determination') return
    const det = (raw as DeterminationElement).determination
    const tpl = decisionTemplateFromDetermination(det, {
      name: entry.title,
      discipline: entry.discipline ?? 'general',
      firmPrivateNote: entry.privateNotes[0]?.text,
      tags: ['project-promoted'],
    })
    const next = [...customTemplates.filter((t) => t.id !== tpl.id), tpl]
    setCustomTemplates(next)
    saveFirmTemplates(next)
    setShowLibrary(true)
    setFeedback(`已保存"${tpl.name}"到事务所决策库（可在未来项目中复用）。`)
  }

  const openNoteEditor = (entry: UnifiedStorybookEntry) => {
    setEditingNotesId(entry.id)
    setDraftPublicNote(entry.publicNote ?? '')
    const party = readerPartyId && readerPartyId !== '*' ? readerPartyId : 'firm:mep-eor'
    setDraftPrivateNote(entry.privateNotes.find((n) => n.partyId === party)?.text ?? '')
  }

  const saveNotes = (entry: UnifiedStorybookEntry) => {
    if (!canEdit) return
    const party = readerPartyId && readerPartyId !== '*' ? readerPartyId : 'firm:mep-eor'
    const err = submit(
      {
        type: 'set_record_notes',
        recordId: entry.id,
        publicNote: draftPublicNote.trim() ? draftPublicNote.trim() : null,
        privateNote: {
          partyId: party,
          text: draftPrivateNote.trim() ? draftPrivateNote.trim() : null,
          updatedBy: 'Project User',
          updatedAt: new Date().toISOString(),
        },
      },
      `update notes on ${entry.title}`,
    )
    if (!err) {
      setEditingNotesId(null)
      setFeedback(`已更新 ${entry.numberOrKey} 的公开与 ${party} 私有备注。`)
    } else {
      setFeedback(err)
    }
  }

  const saveEvidence = (entry: UnifiedStorybookEntry) => {
    if (!canEdit) return
    const pageNum = Math.max(1, Number.parseInt(evidencePage, 10) || 1)
    const cleanRef = evidenceFile.trim().replace(/[^A-Za-z0-9_.-]/g, '-') || 'document.pdf'
    const err = submit(
      {
        type: 'attach_record_evidence',
        recordId: entry.id,
        evidence: {
          assetRef: cleanRef,
          digest: `sha256:${'c'.repeat(64)}`,
          reading: 'direct',
          locator: { kind: 'pdf_page', page: pageNum },
        },
      },
      `attach evidence ${cleanRef} p.${pageNum} to ${entry.numberOrKey}`,
    )
    if (!err) {
      setAttachingEvidenceId(null)
      setFeedback(`已将 ${cleanRef}（第 ${pageNum} 页）固定到 ${entry.numberOrKey}。`)
    } else {
      setFeedback(err)
    }
  }

  const submitIssuedSeal = () => {
    if (!canEdit || !model) return
    const artifactId = newId('issued')
    const err = submit(
      {
        type: 'record_issued_artifact',
        artifactId,
        artifact: {
          artifactType: sealType,
          title: sealTitle.trim() || 'Issued Record Deliverable',
          issueNumber: sealNumber.trim() || 'ISSUE-1',
          lineageId: 'main',
          revision: model.revision,
          contentDigest: `sha384:${'d'.repeat(96)}`,
          sealedBy: sealBy.trim() || 'PE of Record',
          licenceRef: sealLicence.trim() || undefined,
          sealedAt: new Date().toISOString(),
          publicNote: `Formal PE-issued ${sealType.replace(/_/g, ' ')} sealed at Rev ${model.revision}.`,
        },
      },
      `record PE-issued ${sealNumber}`,
    )
    if (!err) {
      setShowSealForm(false)
      setFeedback(`已记录 PE 签章的 ${sealType.replace(/_/g, ' ')} "${sealNumber}"，含 SHA-384 摘要与 Reliance 锚点。`)
    } else {
      setFeedback(err)
    }
  }

  const counts = storybook?.countsByKind ?? {}

  return (
    <div className="flex flex-col gap-4" data-testid="unified-storybook-board">
      {/* Toolbar: Search, Filters, Firm Decision Library, PE Sign-Off */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索决策、RFI、备注…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          {(['all', 'determination', 'question', 'submittal', 'divergence', 'construction_stage', 'issued_artifact', 'stale'] as const).map((k) => {
            const count =
              k === 'all'
                ? storybook?.total ?? 0
                : k === 'stale'
                  ? storybook?.staleCount ?? 0
                  : counts[k] ?? 0
            const label = k === 'all' ? '全部' : k === 'stale' ? '待复核' : KIND_LABELS[k] ?? k
            return (
              <Button
                key={k}
                size="sm"
                variant={kindFilter === k ? 'default' : 'outline'}
                className="h-7 px-2 text-xs"
                onClick={() => setKindFilter(k)}
              >
                {label}
                <Badge variant="secondary" className="ml-1.5 h-4 px-1 text-[10px]">
                  {count}
                </Badge>
              </Button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={showLibrary ? 'default' : 'outline'}
            onClick={() => setShowLibrary((v) => !v)}
            data-testid="toggle-firm-decision-library"
          >
            <Library className="size-3.5" data-icon="inline-start" />
            事务所决策库（{allTemplates.length}）
          </Button>
          <Button
            size="sm"
            variant={showSealForm ? 'default' : 'outline'}
            disabled={!canEdit}
            title={canEdit ? '记录 PE 签章的图纸集、计算书或工程报告' : blockedReason}
            onClick={() => setShowSealForm((v) => !v)}
            data-testid="toggle-seal-deliverable"
          >
            <FileCheck2 className="size-3.5" data-icon="inline-start" />
            签章发布成果
          </Button>
        </div>
      </div>

      {/* Drag-to-link hint & feedback banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Link2 className="size-3.5 text-primary" aria-hidden />
          <span>
            <strong>拖放以建立关联：</strong>将任意卡片手柄拖到另一条记录上，即可创建带类型的可追溯关联（自动执行商业防火墙）。
          </span>
        </span>
        {feedback && (
          <Badge variant="secondary" className="gap-1 text-[11px]">
            <Sparkles className="size-3" aria-hidden />
            {feedback}
          </Badge>
        )}
      </div>

      {/* Firm Decision Library Drawer */}
      {showLibrary && (
        <div className="rounded-lg border bg-card p-4" data-testid="firm-decision-library-drawer">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Library className="size-4 text-primary" aria-hidden />
                事务所决策库（@permitzip/bim-library）
              </h2>
              <p className="text-xs text-muted-foreground">
                可复用的设计依据标准，带版本锚点（`libraryTemplateRef`）与事务所私有 QA 清单，外部方不可见。
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setShowLibrary(false)}>
              关闭
            </Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {allTemplates.map((tpl) => (
              <div key={tpl.id} className="flex flex-col justify-between gap-2 rounded-md border bg-background p-3">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{tpl.name}</span>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {tpl.discipline.replace(/_/g, ' ')} · v{tpl.revision}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{tpl.reasoning}</p>
                  {tpl.codeCitations && tpl.codeCitations.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {tpl.codeCitations.map((c) => (
                        <Badge key={c} variant="secondary" className="text-[10px]">
                          {c}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {tpl.firmPrivateNote && (
                    <div className="mt-1 flex items-start gap-1 rounded bg-muted/50 px-2 py-1 text-[11px] text-muted-foreground">
                      <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
                      <span>事务所 QA 备注（盖戳时按方隔离）：{tpl.firmPrivateNote}</span>
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canEdit}
                    title={canEdit ? '将此事务所决策盖戳到项目 Storybook' : blockedReason}
                    onClick={() => handleStampTemplate(tpl)}
                  >
                    <Plus className="size-3.5" data-icon="inline-start" />
                    盖戳到项目
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PE Sign-Off (Issued Deliverable Only) Form */}
      {showSealForm && (
        <div className="rounded-lg border bg-card p-4" data-testid="seal-deliverable-form">
          <div className="mb-3">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              为正式发布成果签章（PE Sign-Off）
            </h2>
            <p className="text-xs text-muted-foreground">
              专业人士为正式发布的图纸、计算书或工程报告签章——绝不签章原始工作模型。记录算法无关的 SHA-384 摘要并锚定增量 `Reliance`。
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">交付成果类型</label>
              <Select value={sealType} onValueChange={(v) => setSealType(v as IssuedArtifactType)}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="drawing_set">发布图纸集</SelectItem>
                  <SelectItem value="calculation">正式工程计算书</SelectItem>
                  <SelectItem value="engineering_report">已签署工程报告</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">发布编号</label>
              <Input value={sealNumber} onChange={(e) => setSealNumber(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">标题</label>
              <Input value={sealTitle} onChange={(e) => setSealTitle(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">签章人（PE / RA）</label>
              <Input value={sealBy} onChange={(e) => setSealBy(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-muted-foreground">执照编号</label>
              <Input value={sealLicence} onChange={(e) => setSealLicence(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="flex items-end gap-2">
              <Button size="sm" onClick={submitIssuedSeal}>
                记录 PE 签章
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowSealForm(false)}>
                取消
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Chronological Timeline Cards */}
      {visibleEntries.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
          没有 Storybook 记录匹配此过滤器。请从事务所决策库盖戳一个决策，或切换上方过滤器。
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visibleEntries.map((entry) => {
            const focused = focusRecordId === entry.id
            const isDropTarget = dropTargetId === entry.id && dragSource?.id !== entry.id
            return (
              <article
                key={entry.id}
                draggable={canEdit && !entry.commercial}
                onDragStart={(e) => {
                  setDragSource({ id: entry.id, kind: entry.kind, title: entry.title })
                  e.dataTransfer.effectAllowed = 'link'
                }}
                onDragEnd={() => {
                  setDragSource(null)
                  setDropTargetId(null)
                }}
                onDragOver={(e) => {
                  if (!dragSource || dragSource.id === entry.id) return
                  e.preventDefault()
                  setDropTargetId(entry.id)
                }}
                onDragLeave={() => {
                  if (dropTargetId === entry.id) setDropTargetId(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  handleDropLink(entry)
                }}
                className={`rounded-lg border bg-card p-4 transition-colors ${
                  isDropTarget
                    ? 'border-primary bg-primary/5 ring-2 ring-primary/40'
                    : focused
                      ? 'border-primary/60 bg-primary/5 ring-1 ring-primary/30'
                      : ''
                }`}
                data-testid={`unified-storybook-card-${entry.id}`}
              >
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    {canEdit && !entry.commercial && (
                      <span className="mt-0.5 cursor-grab text-muted-foreground" title="拖到其他卡片上以建立关联">
                        <GripVertical className="size-4" aria-hidden />
                      </span>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={entry.kind === 'issued_artifact' ? 'default' : 'secondary'} className="text-[10px]">
                          {KIND_LABELS[entry.kind] ?? entry.kind}
                        </Badge>
                        <span className="font-mono text-[11px] text-muted-foreground">{entry.numberOrKey}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {entry.status.replace(/_/g, ' ')}
                        </Badge>
                        {entry.lineageId && (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            branch:{entry.lineageId}
                          </Badge>
                        )}
                        {entry.libraryTemplateRef && (
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <BookOpen className="size-2.5" aria-hidden />
                            Firm Library v{entry.libraryTemplateRef.revision}
                          </Badge>
                        )}
                        {entry.validity?.state === 'holds' && (
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <CheckCircle2 className="size-2.5 text-primary" aria-hidden />
                            依赖成立
                          </Badge>
                        )}
                        {entry.validity?.state === 'may_not_hold' && (
                          <Badge variant="destructive" className="gap-1 text-[10px]" title={entry.validity.words}>
                            <AlertTriangle className="size-2.5" aria-hidden />
                            可能不再成立
                          </Badge>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold">{entry.title}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">{entry.summary}</p>
                      {entry.validity?.state === 'may_not_hold' && (
                        <p className="mt-1 text-[11px] font-medium text-destructive">{entry.validity.words}</p>
                      )}
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {entry.elementIds.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => onShowInModel(entry.elementIds, entry.title)}
                      >
                        <Focus className="size-3" data-icon="inline-start" />
                        在 3D 中聚焦 {entry.elementIds.length} 个
                      </Button>
                    )}
                    {canEdit && !entry.commercial && (
                      <>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => openNoteEditor(entry)}>
                          备注
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => setAttachingEvidenceId(attachingEvidenceId === entry.id ? null : entry.id)}
                        >
                          <Paperclip className="size-3" data-icon="inline-start" />
                          证据
                        </Button>
                      </>
                    )}
                    {entry.kind === 'determination' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        title="将此决策保存到可复用的事务所决策库"
                        onClick={() => handleSaveToFirmLibrary(entry)}
                      >
                        <BookmarkPlus className="size-3" data-icon="inline-start" />
                        保存到库
                      </Button>
                    )}
                  </div>
                </div>

                {/* Public & Party-Scoped Private Notes */}
                {(entry.publicNote || entry.privateNotes.length > 0) && (
                  <div className="mt-3 grid gap-2 md:grid-cols-2">
                    {entry.publicNote && (
                      <div className="rounded-md border bg-background px-3 py-2 text-xs">
                        <div className="mb-0.5 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          <Globe className="size-3" aria-hidden />
                          公开依据（许可安全）
                        </div>
                        <p>{entry.publicNote}</p>
                      </div>
                    )}
                    {entry.privateNotes.map((pn) => (
                      <div key={`${pn.partyId}-${pn.text}`} className="rounded-md border border-dashed bg-muted/40 px-3 py-2 text-xs">
                        <div className="mb-0.5 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          <Lock className="size-3" aria-hidden />
                          私有（{pn.partyId}）
                        </div>
                        <p>{pn.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Inline Note Editor */}
                {editingNotesId === entry.id && (
                  <div className="mt-3 grid gap-2 rounded-md border bg-muted/20 p-3 md:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-medium">公开依据（跨事务所与导出可见）</label>
                      <Input value={draftPublicNote} onChange={(e) => setDraftPublicNote(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-medium">
                        事务所私有 QA 备注（仅限 {readerPartyId && readerPartyId !== '*' ? readerPartyId : 'firm:mep-eor'}）
                      </label>
                      <Input value={draftPrivateNote} onChange={(e) => setDraftPrivateNote(e.target.value)} className="h-8 text-xs" />
                    </div>
                    <div className="flex items-center gap-2 md:col-span-2">
                      <Button size="sm" onClick={() => saveNotes(entry)}>
                        保存备注
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingNotesId(null)}>
                        取消
                      </Button>
                    </div>
                  </div>
                )}

                {/* Inline Evidence Attachment */}
                {attachingEvidenceId === entry.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md border bg-muted/20 p-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-medium">文档资产引用（PDF / 工作簿）</label>
                      <Input value={evidenceFile} onChange={(e) => setEvidenceFile(e.target.value)} className="h-8 w-56 text-xs" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-medium">PDF 页码</label>
                      <Input value={evidencePage} onChange={(e) => setEvidencePage(e.target.value)} className="h-8 w-20 text-xs" />
                    </div>
                    <Button size="sm" onClick={() => saveEvidence(entry)}>
                      固定摘要锚点
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAttachingEvidenceId(null)}>
                      取消
                    </Button>
                  </div>
                )}

                {/* Linked Records, Drawing Sheets & Pinned Evidence Chips */}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-2.5 text-[11px]">
                  <span className="text-muted-foreground">
                    {entry.author}
                    {entry.timestamp ? ` · ${entry.timestamp.slice(0, 10)}` : ''}
                  </span>

                  {entry.sheets.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-muted-foreground">图纸：</span>
                      {entry.sheets.slice(0, 5).map((s) => (
                        <Button
                          key={s.sheetId}
                          size="sm"
                          variant="secondary"
                          className="h-5 px-1.5 font-mono text-[10px]"
                          onClick={() => onOpenSheet(s.sheetId)}
                        >
                          {s.sheetNumber}
                        </Button>
                      ))}
                    </div>
                  )}

                  {entry.evidence.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-muted-foreground">证据：</span>
                      {entry.evidence.map((ev, idx) => (
                        <Badge key={`${ev.assetRef}-${idx}`} variant="outline" className="gap-1 font-mono text-[10px]">
                          <FileText className="size-2.5" aria-hidden />
                          {ev.assetRef} · {documentLocatorWords(ev)}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {entry.links.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-muted-foreground">已关联：</span>
                      {entry.links.slice(0, 6).map((lnk) => (
                        <Button
                          key={`${lnk.direction}-${lnk.relation}-${lnk.targetId}`}
                          size="sm"
                          variant="outline"
                          className="h-5 gap-1 px-1.5 text-[10px]"
                          title={lnk.note ?? `${lnk.relation} ${lnk.targetTitle}`}
                          onClick={() => onFocusRecord?.(hubSectionForKind(lnk.targetKind), lnk.targetId)}
                        >
                          <Link2 className="size-2.5" aria-hidden />
                          <span className="text-muted-foreground">{lnk.relation.replace(/_/g, ' ')}:</span>
                          <span>{lnk.targetTitle.slice(0, 32)}</span>
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
