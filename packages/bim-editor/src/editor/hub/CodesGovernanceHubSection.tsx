'use client'

import { useMemo, useState } from 'react'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { Textarea } from '../../ui/textarea'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Focus,
  Link2,
  Plug,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import {
  boundSnapshots,
  elementsOfKind,
  isRuleRecordElement,
  linksOfRecord,
  publicNoteOf,
  recordValidityOf,
  type Command,
  type ModelState,
  type RuleRecord,
} from '@permitzip/bim-kernel'
import type { ProjectHubSection } from '../views-sheets/types'

export interface GovernanceCodeRow {
  readonly discipline: string
  readonly instrument: string
  readonly edition: string
}

export interface GovernanceResponsibilityRow {
  readonly id: string
  readonly discipline: string
  readonly assigneeLabel?: string
  readonly state?: string
}

interface UnifiedCodeRefRow {
  readonly id: string
  readonly sourceId: string
  readonly sourceLabel: string
  readonly rule: RuleRecord
  readonly anchorIds: readonly string[]
  readonly linksCount: number
  readonly publicNote?: string
}

export function CodesGovernanceHubSection({
  model,
  codes,
  responsibilities,
  selectedElementIds,
  canEdit,
  blockedReason,
  onSubmitCommand,
  onOpenDialog,
  onShowInModel,
  onFocusRecord,
}: {
  model: ModelState | null
  codes: readonly GovernanceCodeRow[]
  responsibilities: readonly GovernanceResponsibilityRow[]
  selectedElementIds: readonly string[]
  canEdit: boolean
  blockedReason?: string
  onSubmitCommand: (cmd: Command, label: string) => void
  onOpenDialog: (dialog: 'codes' | 'responsibilities') => void
  onShowInModel: (elementIds: readonly string[], label: string) => void
  onFocusRecord: (section: ProjectHubSection, recordId: string) => void
}) {
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all')
  const [addingRef, setAddingRef] = useState(false)
  const [instrument, setInstrument] = useState('IBC')
  const [edition, setEdition] = useState('2024')
  const [sectionNum, setSectionNum] = useState('')
  const [discipline, setDiscipline] = useState(() => codes[0]?.discipline ?? 'general')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [anchorToSelection, setAnchorToSelection] = useState(true)

  const boundSnaps = useMemo(() => (model ? boundSnapshots(model.modelId) : []), [model])

  const codeRefs = useMemo<readonly UnifiedCodeRefRow[]>(() => {
    if (!model) return []
    const rows: UnifiedCodeRefRow[] = []
    for (const el of elementsOfKind(model.elements, 'rule')) {
      if (!isRuleRecordElement(el)) continue
      const r = el.rule
      rows.push({
        id: el.id,
        sourceId: r.sourceRef?.provider ?? 'local',
        sourceLabel: r.sourceRef?.provider ? `Host Connector (${r.sourceRef.provider})` : 'Project Local Study',
        rule: r,
        anchorIds: (r.appliesAt?.anchors ?? []).flatMap((a) => (a.id ? [a.id] : [])),
        linksCount: linksOfRecord(el).length,
        publicNote: publicNoteOf(el),
      })
    }
    for (const snap of boundSnaps) {
      for (const r of snap.rules) {
        rows.push({
          id: `ext:${snap.source.id}:${r.ruleId}`,
          sourceId: snap.source.id,
          sourceLabel: snap.source.label,
          rule: r,
          anchorIds: (r.appliesAt?.anchors ?? []).flatMap((a) => (a.id ? [a.id] : [])),
          linksCount: Array.isArray(r.links) ? r.links.length : 0,
          publicNote: r.publicNote,
        })
      }
    }
    return rows
  }, [model, boundSnaps])

  const issuedArtifacts = useMemo(() => {
    if (!model) return []
    return elementsOfKind(model.elements, 'issued_artifact').map((el) => ({
      el,
      validity: recordValidityOf(model, el.id),
    }))
  }, [model])

  const filteredRefs = useMemo(
    () => codeRefs.filter((r) => disciplineFilter === 'all' || r.rule.discipline === disciplineFilter),
    [codeRefs, disciplineFilter],
  )

  const disciplines = useMemo(
    () => Array.from(new Set(codeRefs.map((r) => r.rule.discipline))).sort(),
    [codeRefs],
  )

  const selectableDisciplines = useMemo(
    () =>
      Array.from(
        new Set([
          'general',
          'architecture',
          'structural',
          'civil',
          'fire_protection',
          ...codes.map((c) => c.discipline),
          ...responsibilities.map((r) => r.discipline),
          ...disciplines,
        ]),
      ).sort(),
    [codes, responsibilities, disciplines],
  )

  function handleSaveCodeRef() {
    if (!title.trim() || !sectionNum.trim() || !summary.trim()) return
    const slug = `${discipline}.${instrument.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${sectionNum.replace(/[^a-z0-9]+/gi, '_')}_${Date.now().toString(36)}`
    const anchors = anchorToSelection && selectedElementIds.length > 0
      ? selectedElementIds.map((id) => ({ kind: 'element' as const, id }))
      : []
    onSubmitCommand(
      {
        type: 'add_local_rule',
        rule: {
          ruleId: slug,
          title: title.trim(),
          summary: summary.trim(),
          discipline,
          citation: { instrument: instrument.trim(), edition: edition.trim(), section: sectionNum.trim() },
          reads: [],
          produces: [],
          manual: true,
          verification: { status: 'unverified' },
          ...(anchors.length > 0 ? { appliesAt: { anchors } } : {}),
        },
      },
      `add code reference ${instrument} ${edition} §${sectionNum}`,
    )
    setSectionNum('')
    setTitle('')
    setSummary('')
    setAddingRef(false)
  }

  return (
    <section className="flex flex-col gap-6" data-testid="hub-section-governance">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="max-w-3xl">
          <h1 className="text-lg font-semibold">记录规范、规范引用与 PE 签章</h1>
          <p className="text-xs text-muted-foreground">
            各专业的适用规范、与模型关联的规范条文引用（本地研究，或通过{' '}
            <code className="font-mono">kernel.requirements_source</code> 接入的外部事务所/宿主规范库）、专业责任，以及 PE 签章的交付成果。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => onOpenDialog('codes')}>
            编辑记录规范
          </Button>
          <Button size="sm" variant="outline" onClick={() => onOpenDialog('responsibilities')}>
            管理责任分工
          </Button>
          <Button
            size="sm"
            disabled={!canEdit}
            title={canEdit ? '用自己的话记录新的与模型关联的规范引用' : blockedReason}
            onClick={() => setAddingRef((v) => !v)}
            data-testid="gov-add-code-ref-btn"
          >
            <Plus className="size-3.5" data-icon="inline-start" />
            添加规范引用
          </Button>
        </div>
      </div>

      {/* Connected Code Library Sources (Open-Source Extensibility Architecture) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-xs" data-testid="gov-code-sources">
        <div className="flex flex-wrap items-center gap-2">
          <Plug className="size-4 text-primary" aria-hidden />
          <span className="font-semibold">规范库连接器：</span>
          <Badge variant="secondary">本地 · 项目规范研究（{codeRefs.filter((r) => r.sourceId === 'local').length}）</Badge>
          {boundSnaps.length > 0 ? (
            boundSnaps.map((s) => (
              <Badge key={s.source.id} variant="default">
                {s.source.label} ({s.rules.length} rules · rev {s.revision})
              </Badge>
            ))
          ) : (
            <Badge variant="outline">外部宿主规范库：插件就绪（kernel.requirements_source v1）</Badge>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground">
          开源模型不附带受版权保护的规范文本——请用自己的话记录引用，或接入贵事务所的规范库。
        </span>
      </div>

      {/* Inline Add Code Reference Form */}
      {addingRef && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4" data-testid="gov-add-code-ref-form">
          <div className="text-sm font-semibold">记录项目规范引用（作者自己的话 + 引用）</div>
          <div className="grid gap-2.5 md:grid-cols-4">
            <Input placeholder="规范（如 IBC）" value={instrument} onChange={(e) => setInstrument(e.target.value)} />
            <Input placeholder="版本（如 2024）" value={edition} onChange={(e) => setEdition(e.target.value)} />
            <Input placeholder="条文（如 1010.1）" value={sectionNum} onChange={(e) => setSectionNum(e.target.value)} />
            <Select value={discipline} onValueChange={setDiscipline}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {selectableDisciplines.map((d) => (
                  <SelectItem key={d} value={d} className="capitalize">
                    {d.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Input placeholder="标题（如 Overhead Clearance & Support）" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea
            rows={2}
            placeholder="用自己的话概括工程要求（切勿粘贴第三方受版权保护的规范文本）…"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={anchorToSelection}
                onCheckedChange={(checked) => setAnchorToSelection(checked === true)}
                disabled={selectedElementIds.length === 0}
              />
              {selectedElementIds.length > 0
                ? `锚定到当前 3D 选择（${selectedElementIds.length} 个构件）`
                : '请先在 3D 中选择构件，将此规范引用锚定到具体模型构件'}
            </label>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setAddingRef(false)}>
                取消
              </Button>
              <Button size="sm" disabled={!title.trim() || !sectionNum.trim() || !summary.trim()} onClick={handleSaveCodeRef}>
                保存规范引用
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Row 1: Codes of Record + Discipline Responsibilities */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">记录规范</h2>
            <Badge variant="secondary">已配置 {codes.length} 项</Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>专业</TableHead>
                <TableHead>规范与版本</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {codes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={2} className="text-xs text-muted-foreground">
                    尚未设置专业规范。点击“编辑记录规范”配置适用的建筑与行业规范版本。
                  </TableCell>
                </TableRow>
              ) : (
                codes.map((c) => (
                  <TableRow key={c.discipline}>
                    <TableCell className="capitalize">{c.discipline.replace(/_/g, ' ')}</TableCell>
                    <TableCell className="font-medium">
                      {c.instrument} {c.edition}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <UserCheck className="size-4 text-muted-foreground" aria-hidden />
              专业责任分工
            </h2>
            <Badge variant="secondary">生效中 {responsibilities.length} 项</Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>专业</TableHead>
                <TableHead>责任方</TableHead>
                <TableHead>状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {responsibilities.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="text-xs text-muted-foreground">
                    尚未指派专业负责人。
                  </TableCell>
                </TableRow>
              ) : (
                responsibilities.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="capitalize">{r.discipline.replace(/_/g, ' ')}</TableCell>
                    <TableCell className="font-medium">{r.assigneeLabel ?? '项目负责人'}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{r.state ?? '已接受'}</Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Row 2: Model-Linked Code Section References & Project Studies */}
      <div className="flex flex-col gap-3 rounded-lg border p-4" data-testid="gov-code-references">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">项目规范引用与模型关联规则</h2>
            <p className="text-[11px] text-muted-foreground">
              直接关联到模型构件、Storybook 决策与提交单的规范条文。Agent 也可以通过{' '}
              <code className="font-mono">documents.addCodeReference()</code> 记录引用。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={disciplineFilter === 'all' ? 'default' : 'outline'} onClick={() => setDisciplineFilter('all')}>
              全部（{codeRefs.length}）
            </Button>
            {disciplines.map((d) => (
              <Button
                key={d}
                size="sm"
                variant={disciplineFilter === d ? 'default' : 'outline'}
                className="capitalize"
                onClick={() => setDisciplineFilter(d)}
              >
                {d.replace(/_/g, ' ')}
              </Button>
            ))}
          </div>
        </div>

        {filteredRefs.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            尚未有与模型关联的规范引用。点击上方的 <strong>添加规范引用</strong>，或接入外部规范库提供商。
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>引用与来源</TableHead>
                <TableHead>要求摘要（自己的话）</TableHead>
                <TableHead>核验</TableHead>
                <TableHead className="text-right">模型与 Storybook</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRefs.map((row) => {
                const liveAnchors = model
                  ? row.anchorIds.filter((id) => Boolean(model.elements[id] && !('deleted' in model.elements[id]! && model.elements[id]!.deleted)))
                  : []
                return (
                  <TableRow key={row.id} data-testid={`gov-code-ref-${row.rule.ruleId}`}>
                    <TableCell className="align-top">
                      <div className="font-mono text-xs font-semibold">
                        {row.rule.citation.instrument} {row.rule.citation.edition} §{row.rule.citation.section}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {row.rule.discipline.replace(/_/g, ' ')}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {row.sourceLabel}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-xl align-top text-xs">
                      <div className="font-medium text-foreground">{row.rule.title}</div>
                      <p className="mt-0.5 text-muted-foreground">{row.rule.summary}</p>
                      {row.publicNote && <div className="mt-1 text-[11px] text-muted-foreground">备注：{row.publicNote}</div>}
                    </TableCell>
                    <TableCell className="align-top text-xs">
                      <Badge variant={row.rule.verification.status === 'verified' ? 'default' : 'outline'} className="gap-1">
                        {row.rule.verification.status === 'verified' && <CheckCircle2 className="size-3" aria-hidden />}
                        {row.rule.verification.status}
                      </Badge>
                      {row.rule.verification.by && (
                        <div className="mt-1 text-[11px] text-muted-foreground">由 {row.rule.verification.by}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right align-top">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {liveAnchors.length > 0 && (
                          <Button size="sm" variant="outline" onClick={() => onShowInModel(liveAnchors, row.rule.title)}>
                            <Focus className="size-3.5" data-icon="inline-start" />
                            3D ({liveAnchors.length})
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => onFocusRecord('storybook', row.id)}>
                          <BookOpen className="size-3.5" data-icon="inline-start" />
                          Storybook {row.linksCount > 0 ? `(${row.linksCount})` : ''}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Row 3: PE-Sealed Issued Deliverables (Record Drawings, Formal Calcs, Reports) */}
      <div className="flex flex-col gap-3 rounded-lg border p-4" data-testid="gov-issued-artifacts">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              PE 签章的交付成果
            </h2>
            <p className="text-[11px] text-muted-foreground">
              工程师为正式发布的图纸、计算书与工程报告签章——绝不签章实时工作模型。依赖检查会在发布后底层模型构件发生变化时自动检测。
            </p>
          </div>
          <Badge variant="secondary">{issuedArtifacts.length}</Badge>
        </div>

        {issuedArtifacts.length === 0 ? (
          <p className="text-xs text-muted-foreground">尚未记录 PE 签章的交付成果。</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>发布编号与交付物</TableHead>
                <TableHead>PE 签章与摘要</TableHead>
                <TableHead>模型依赖状态</TableHead>
                <TableHead className="text-right">可追溯性</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {issuedArtifacts.map(({ el, validity }) => {
                const art = el.artifact
                const stale = validity?.state === 'may_not_hold'
                return (
                  <TableRow key={el.id}>
                    <TableCell className="text-xs">
                      <div className="font-semibold">
                        {art.issueNumber} — {art.title}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {art.artifactType.replace(/_/g, ' ')} · lineage <span className="font-mono">{art.lineageId}</span> rev {art.revision}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">
                        {art.sealedBy} {art.licenceRef ? <span className="text-muted-foreground">({art.licenceRef})</span> : null}
                      </div>
                      <div className="font-mono text-[10px] text-muted-foreground">{art.contentDigest.slice(0, 28)}…</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <Badge variant={stale ? 'destructive' : 'default'} className="gap-1">
                        {stale ? <AlertTriangle className="size-3" aria-hidden /> : <CheckCircle2 className="size-3" aria-hidden />}
                        {stale ? '可能不再成立' : '与模型一致'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => onFocusRecord('storybook', el.id)}>
                        <Link2 className="size-3.5" data-icon="inline-start" />
                        在 Storybook 中查看
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </section>
  )
}
