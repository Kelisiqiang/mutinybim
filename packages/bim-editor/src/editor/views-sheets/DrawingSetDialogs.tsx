'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Download, Plus, Printer, Stamp, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { elementsOfKind, scaleLabel, setOrder, sheetPaperSize, type ModelState, type Sheet, type SheetRevision } from '@permitzip/bim-kernel'
import {
  Badge, Dialog as SetDialog, DialogContent as SetDialogContent, DialogDescription as SetDialogDescription,
  DialogFooter as SetDialogFooter, DialogHeader as SetDialogHeader, DialogTitle as SetDialogTitle,
} from '@permitzip/bim-ui'
import { DEFAULT_LINT_CONFIG, LintEngine } from '@permitzip/bim-lint'
import { requireAddOns } from '../../contracts/building-model/add-ons'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Input } from '../../ui/input'
import { Spinner } from '../../ui/spinner'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { usePortalContainer } from '../../ui/overlay-boundary'
import { nextRevisionNumber, revisionTableProblem, sheetLayoutCommand } from '../../contracts/building-model/sheet-commands'
import type { IssueSetResult, PrintSetResult, SetSheetPage } from '../../contracts/bim/drawing-set-results'
import { fetchSetStatusFrom, issueSetFrom, printSetFrom, type SetStatus } from './drawing-set-client'
import type { SubmitCommand } from './types'
import { useEditorHost, useOptionalEditorHost } from '@permitzip/bim-editor/host'
import { IssueBlockedNotice } from '../code-change/IssueBlockedNotice'
import { isoSheetPaperLabel } from './sheet-paper-label'

/**
 * A person's drawing-set workflow in Views & Sheets: arrange a sheet's views,
 * keep its revision table, print the set and issue it. Arrange and the
 * revision table send the same kernel commands as the agent's
 * bim_auto_layout_sheet and bim_set_sheet_properties; Print set and Issue set
 * run on the server through the agent's own print and issue path.
 */

const IN = 25.4
const today = () => new Date().toISOString().slice(0, 10)

/** Refusal shown in the dialog, or null when the edit went through. */
type Submit = SubmitCommand

// ── Arrange views ────────────────────────────────────────────────────────────

export function ArrangeSheetDialog({ model, sheet, onCancel, submit }: { model: ModelState; sheet: Sheet; onCancel: () => void; submit: Submit }) {
  const [mode, setMode] = useState<'pack' | 'grid'>('pack')
  const [columns, setColumns] = useState('2')
  const [gapIn, setGapIn] = useState('0.5')
  const [fitScales, setFitScales] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const gap = Number(gapIn)
  const cols = Number(columns)
  const valid = Number.isFinite(gap) && gap >= 0 && gap <= 4 && (mode === 'pack' || (Number.isInteger(cols) && cols >= 1 && cols <= 12))
  const plan = useMemo(() => {
    if (!valid) return null
    try {
      return sheetLayoutCommand(model, sheet.id, { mode, gapMm: gap * IN, fitScales, ...(mode === 'grid' ? { columns: cols } : {}) })
    } catch (err) {
      console.error('[ArrangeSheetDialog] working out the layout failed', { sheetId: sheet.id, err })
      return null
    }
  }, [model, sheet.id, mode, gap, cols, fitScales, valid])
  const apply = () => {
    if (!plan?.command) return
    const refusal = submit(plan.command, `arrange the views on ${sheet.number}`)
    if (refusal) setError(refusal)
    else {
      toast(`${sheet.number} 已排列。Ctrl+Z 可恢复视图。`)
      onCancel()
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent data-testid="arrange-sheet-dialog">
        <DialogHeader>
          <DialogTitle>排列 {sheet.number} 上的视图</DialogTitle>
          <DialogDescription>将所有视图和明细表放在图框边界内及图框左侧，为每个视图的标题留出空间。同一图纸，结果一致。</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel>排列方式</FieldLabel>
            <ToggleGroup type="single" variant="outline" value={mode} onValueChange={(v) => (v === 'pack' || v === 'grid') && setMode(v)}>
              <ToggleGroupItem value="pack">按顺序分行</ToggleGroupItem>
              <ToggleGroupItem value="grid">均匀网格</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {mode === 'grid' && (
              <Field>
                <FieldLabel htmlFor="ar-cols">列数</FieldLabel>
                <Input id="ar-cols" inputMode="numeric" value={columns} onChange={(e) => setColumns(e.target.value)} />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="ar-gap">间距（英寸）</FieldLabel>
              <Input id="ar-gap" inputMode="decimal" value={gapIn} onChange={(e) => setGapIn(e.target.value)} />
            </Field>
          </div>
          <Field orientation="horizontal">
            <Checkbox id="ar-fit" checked={fitScales} onCheckedChange={(c) => setFitScales(c === true)} />
            <FieldLabel htmlFor="ar-fit" className="font-normal">视图放不下时缩小到下一个标准比例（不放大）</FieldLabel>
          </Field>
          {!valid ? (
            <FieldError>间距为 0 至 4 英寸；网格为 1 至 12 列。</FieldError>
          ) : plan === null ? (
            <FieldError>无法为此图纸计算布局。请检查其视图后重试。</FieldError>
          ) : (
            <div className="flex flex-col gap-1 text-sm" data-testid="arrange-preview">
              <p>{plan.command ? `视图移动 ${plan.layout.moves.length} 处。` : '一切已在当前排列的位置。'}</p>
              {plan.layout.moves.filter((m) => m.scale !== undefined).map((m) => (
                <p key={m.viewportId} className="text-xs text-muted-foreground">{m.viewName} 缩小至 {scaleLabel(m.scale ?? 1)} 以适配。</p>
              ))}
              {plan.layout.unplaced.map((u) => (
                <p key={u.viewportId} className="text-xs text-danger-600">{u.viewName} 无法放入：{u.reason}</p>
              ))}
            </div>
          )}
          {error && <FieldError>{error}</FieldError>}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>取消</Button>
          <Button onClick={apply} disabled={!plan?.command} data-testid="arrange-apply">排列</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Revision table ───────────────────────────────────────────────────────────

export function RevisionsDialog({ sheet, allSheets, onCancel, submit }: { sheet: Sheet; allSheets: readonly Sheet[]; onCancel: () => void; submit: Submit }) {
  const [rows, setRows] = useState<SheetRevision[]>(() => [...(sheet.props?.revisions ?? [])])
  const [error, setError] = useState<string | null>(null)
  const set = (i: number, key: keyof SheetRevision, value: string) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, [key]: value } : r)))
  const add = () => setRows((prev) => [...prev, { number: nextRevisionNumber([{ props: { revisions: prev } }, ...allSheets.filter((s) => s.id !== sheet.id)]), date: today(), description: '' }])
  const save = () => {
    const trimmed = rows.map((r) => ({ number: r.number.trim(), date: r.date.trim(), description: r.description.trim() }))
    const problem = revisionTableProblem(sheet.number, trimmed)
    if (problem) {
      setError(problem)
      return
    }
    const refusal = submit({ type: 'set_sheet_properties', sheetId: sheet.id, revisions: trimmed }, `update the revisions on ${sheet.number}`)
    if (refusal) setError(refusal)
    else onCancel()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-2xl" data-testid="revisions-dialog">
        <DialogHeader>
          <DialogTitle>{sheet.number} 的修订记录</DialogTitle>
          <DialogDescription>打印在图框中的修订表，按时间先后排序。发布图纸集时会自动为每张图纸添加一行。</DialogDescription>
        </DialogHeader>
        <Table>
          <TableCaption className="sr-only">{sheet.number} 的修订行</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">修订号</TableHead>
              <TableHead className="w-36">日期</TableHead>
              <TableHead>说明</TableHead>
              <TableHead className="w-10"><span className="sr-only">移除</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-sm text-muted-foreground">暂无修订记录。可手动添加，或在发布图纸集时自动添加。</TableCell>
              </TableRow>
            ) : (
              rows.map((r, i) => (
                <TableRow key={i}>
                  <TableCell><Input aria-label={`第 ${i + 1} 条修订号`} value={r.number} maxLength={10} onChange={(e) => set(i, 'number', e.target.value)} /></TableCell>
                  <TableCell><Input aria-label={`第 ${i + 1} 条修订日期`} value={r.date} maxLength={20} onChange={(e) => set(i, 'date', e.target.value)} /></TableCell>
                  <TableCell><Input aria-label={`第 ${i + 1} 条修订说明`} value={r.description} maxLength={80} placeholder="例：ISSUED FOR PERMIT" onChange={(e) => set(i, 'description', e.target.value)} /></TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon-sm" aria-label={`移除修订 ${r.number || i + 1}`} onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <div>
          <Button variant="outline" size="sm" onClick={add} disabled={rows.length >= 20} data-testid="revisions-add">
            <Plus data-icon="inline-start" />
            添加修订
          </Button>
        </div>
        {error && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>取消</Button>
          <Button onClick={save} data-testid="revisions-save">保存修订</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Shared: which sheets, and saving first ──────────────────────────────────

function SheetPicker({ sheets, picked, disabled, onChange }: { sheets: readonly Sheet[]; picked: ReadonlySet<string>; disabled?: boolean; onChange: (next: Set<string>) => void }) {
  let page = 0
  const inches = (mm: number) => Math.round(mm / IN * 100) / 100
  return (
    <FieldSet>
      <FieldLegend variant="label">图纸（已选 {picked.size} / {sheets.length}，按打印顺序）</FieldLegend>
      <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto rounded-md border p-2" data-testid="set-sheet-picker">
        {sheets.map((s) => {
          const included = picked.has(s.id)
          const paper = sheetPaperSize(s)
          const paperLabel = isoSheetPaperLabel(s) ?? `${inches(paper.x)} × ${inches(paper.y)} in`
          const position = included ? `计划第 ${++page} 页` : '未选择'
          return <Field key={s.id} orientation="horizontal">
            <Checkbox
              id={`set-sheet-${s.id}`}
              checked={included}
              disabled={disabled}
              onCheckedChange={(c) => {
                const next = new Set(picked)
                if (c === true) next.add(s.id)
                else next.delete(s.id)
                onChange(next)
              }}
            />
            <FieldLabel htmlFor={`set-sheet-${s.id}`} className="min-w-0 flex-col items-start gap-0 font-normal">
              <span className="break-words"><span className="font-medium">{s.number}</span> {s.title}</span>
              <span className="text-xs text-muted-foreground">{position} · {paperLabel}</span>
            </FieldLabel>
          </Field>
        })}
      </div>
      <FieldDescription>这是图纸选择，并非成品 PDF。凭条显示实际返回的页数。</FieldDescription>
    </FieldSet>
  )
}

/** Use the returned pages, not the preflight or a successful HTTP response, as the output receipt. */
function SetPages({ revision, pages, requested, action }: {
  revision: number
  pages: readonly (SetSheetPage & { readonly revision?: string | null })[]
  requested: readonly string[]
  action: 'Printed' | 'Issued'
}) {
  const returned = new Set(pages.map((sheet) => sheet.number))
  const notConfirmed = requested.filter((number) => !returned.has(number))
  return (
    <div className="flex flex-col gap-2" data-testid="drawing-set-receipt">
      <p className="text-xs text-muted-foreground">已确认 {pages.length} 页，来自已保存的模型 Rev {revision}。</p>
      <ol className="flex max-h-44 flex-col gap-1.5 overflow-y-auto rounded-md border p-2" aria-label={`${action} 页面`}>
        {pages.map((sheet) => <li key={sheet.page} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
          <Badge variant="secondary">{action} · 第 {sheet.page} 页</Badge>
          <span className="min-w-0 break-words"><strong>{sheet.number}</strong> {sheet.title}{sheet.revision ? ` · 图纸修订 ${sheet.revision}` : ''}</span>
        </li>)}
      </ol>
      {notConfirmed.length > 0 && <Alert data-testid="drawing-set-output-not-confirmed">
        <AlertTitle>部分所选图纸未确认</AlertTitle>
        <AlertDescription>{notConfirmed.join('，')} 未出现在返回的页列表中。在依赖它们之前请检查 PDF。</AlertDescription>
      </Alert>}
    </div>
  )
}

/** The picked sheets in printed order; undefined when every sheet is picked (the server's binding order). */
function pickedList(sheets: readonly Sheet[], picked: ReadonlySet<string>): string[] | undefined {
  return picked.size === sheets.length ? undefined : sheets.filter((s) => picked.has(s.id)).map((s) => s.id)
}

export interface SaveState {
  /** Your own edits still on their way to the model server. */
  readonly pending: number
  /** Resolves true once they're saved, false after the wait. */
  readonly waitForSaved: (ms: number) => Promise<boolean>
}

async function saveFirst(save: SaveState): Promise<string | null> {
  if (save.pending === 0) return null
  return (await save.waitForSaved(30_000)) ? null : "30 秒后您的修改仍未保存。请等待状态显示全部已保存后再试。"
}

/** Where a host lists an issued set's Verify pages, when this one has none. */
const NO_ISSUED_SHEET_LINKS = '此应用不保存已发布图纸的副本，因此没有可打开的验证页面。已发布的 PDF 即为该图纸集的记录。'

function when(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// ── Pre-print quality gate (live model lint summary) ─────────────────────────

export interface PrePrintQualityReport {
  readonly errors: ReadonlyArray<{ readonly id: string; readonly severity: string; readonly message: string }>
  readonly warnings: ReadonlyArray<{ readonly id: string; readonly severity: string; readonly message: string }>
}

/** Run the live model lint engine inside the model's pinned packs for pre-print / pre-issue QA. */
export function runPrePrintQualityGate(model: ModelState): PrePrintQualityReport | null {
  try {
    const findings = requireAddOns().host.withPinnedPacks(model, () => {
      const engine = new LintEngine()
      engine.build(model, [])
      return engine.check({ config: DEFAULT_LINT_CONFIG })
    })
    return {
      errors: findings.filter((f) => f.severity === 'error'),
      warnings: findings.filter((f) => f.severity === 'warning'),
    }
  } catch {
    return null
  }
}

/** Format pre-print QA findings as plain-text checklist lines for review notes or clipboard export. */
export function formatPrePrintQualityReport(report: PrePrintQualityReport): string {
  const lines = [
    `打印前质量门禁 — ${report.errors.length} 个错误，${report.warnings.length} 个警告`,
    ...report.errors.map((f) => `[ERROR] ${f.message}`),
    ...report.warnings.map((f) => `[WARN] ${f.message}`),
  ]
  return lines.join('\n')
}

function PrePrintQualityGate({
  model,
  report: externalReport,
  errorsAccepted,
  onErrorsAcceptedChange,
}: {
  readonly model: ModelState
  readonly report?: PrePrintQualityReport | null
  readonly errorsAccepted?: boolean
  readonly onErrorsAcceptedChange?: (checked: boolean) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)
  const computed = useMemo(() => (externalReport !== undefined ? externalReport : runPrePrintQualityGate(model)), [model, externalReport])
  if (!computed) return null
  const { errors, warnings } = computed
  const total = errors.length + warnings.length
  const top = [...errors, ...warnings].slice(0, 8)
  const copyReport = () => {
    const text = formatPrePrintQualityReport(computed)
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      })
    }
  }
  return (
    <div
      className={`rounded-md border px-3 py-2 text-xs ${
        errors.length > 0
          ? 'border-destructive/40 bg-destructive/5 text-destructive'
          : warnings.length > 0
            ? 'border-amber-500/40 bg-amber-500/5 text-amber-800 dark:text-amber-300'
            : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300'
      }`}
      data-testid="preprint-quality-gate"
      data-error-count={errors.length}
      data-warning-count={warnings.length}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium">
          {total === 0 ? <CheckCircle2 className="size-3.5 shrink-0" /> : <AlertTriangle className="size-3.5 shrink-0" />}
          <span>
            {total === 0
              ? '质量门禁通过 — 0 个错误，0 个警告'
              : `质量门禁：${errors.length} 个错误，${warnings.length} 个警告`}
          </span>
        </div>
        {total > 0 && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="link"
              size="xs"
              className="h-auto p-0 text-[11px] text-current"
              onClick={copyReport}
              data-testid="preprint-copy-report"
            >
              {copied ? '已复制' : '复制报告'}
            </Button>
            <Button
              type="button"
              variant="link"
              size="xs"
              className="h-auto p-0 text-[11px] text-current"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? '隐藏详情' : '查看'}
              <ChevronDown data-icon="inline-end" className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </Button>
          </div>
        )}
      </div>
      {expanded && top.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 border-t border-current/15 pt-2 text-[11px]">
          {top.map((f) => (
            <li key={f.id} className="flex items-baseline gap-1.5">
              <span className="shrink-0 font-semibold uppercase">{f.severity === 'error' ? 'ERR' : 'WARN'}</span>
              <span className="min-w-0 flex-1">{f.message}</span>
            </li>
          ))}
          {total > top.length && <li className="opacity-75">…还有 {total - top.length} 项，见管理 › 协调。</li>}
        </ul>
      )}
      {errors.length > 0 && onErrorsAcceptedChange && (
        <div className="mt-2 border-t border-current/15 pt-2">
          <Field orientation="horizontal">
            <Checkbox
              id="is-accept-errors"
              checked={errorsAccepted === true}
              onCheckedChange={(c) => onErrorsAcceptedChange(c === true)}
              data-testid="issue-accept-errors"
            />
            <FieldLabel htmlFor="is-accept-errors" className="text-[11px] font-normal">
              知悉 {errors.length} 个错误并继续发布
            </FieldLabel>
          </Field>
        </div>
      )}
    </div>
  )
}

// ── Print set ────────────────────────────────────────────────────────────────

export function PrintSetDialog({ projectId, modelId, model, save, onCancel }: { projectId: string; modelId: string; model: ModelState; save: SaveState; onCancel: () => void }) {
  const drawingSets = useEditorHost().data.drawingSets
  const portal = usePortalContainer()
  const sheets = useMemo(() => setOrder(elementsOfKind(model.elements, 'sheet').filter((e) => !e.deleted)), [model])
  const [picked, setPicked] = useState<Set<string>>(() => new Set(sheets.map((s) => s.id)))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [printed, setPrinted] = useState<Extract<PrintSetResult, { status: 'printed' }> | null>(null)
  const [submitted, setSubmitted] = useState<readonly string[]>([])
  const run = async () => {
    setError(null)
    setBusy(save.pending > 0 ? '正在等待您的修改保存…' : '正在绘制图纸集…')
    try {
      const notSaved = await saveFirst(save)
      if (notSaved) return setError(notSaved)
      setBusy('正在绘制图纸集…')
      const result = await printSetFrom(drawingSets, projectId, modelId, { sheets: pickedList(sheets, picked) })
      if (result.status === 'refused') return setError(result.message)
      setSubmitted(sheets.filter((s) => picked.has(s.id)).map((s) => s.number))
      setPrinted(result)
      toast.success(`已从 Rev ${result.revision} 打印 ${result.sheets.length} 张图纸。`)
    } catch (err) {
      console.error('[PrintSetDialog] printing the set failed', err)
      setError(err instanceof Error ? err.message : '无法打印图纸集，请重试。')
    } finally {
      setBusy(null)
    }
  }
  return (
    <SetDialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <SetDialogContent container={portal} className="max-h-[90vh] max-w-lg overflow-y-auto" data-testid="print-set-dialog">
        <SetDialogHeader>
          <SetDialogTitle>打印图纸集</SetDialogTitle>
          <SetDialogDescription>一份矢量 PDF，按真实比例，一页一张图纸，来自最近保存的修订。打印不等于发布；发布图纸集会以此打印为对照。</SetDialogDescription>
        </SetDialogHeader>
        {sheets.length === 0 ? (
          <p className="text-sm">此模型尚无图纸。请在视图与图纸中用 + 创建一张。</p>
        ) : printed ? (
          <div className="flex flex-col gap-2 text-sm" data-testid="print-set-result">
            <SetPages action="Printed" revision={printed.revision} pages={printed.sheets} requested={submitted} />
            {printed.titleBlockNote && <p className="text-xs text-warning-700">{printed.titleBlockNote}</p>}
            {printed.backgroundsMissing.length > 0 && <p className="text-xs text-warning-700">打印时缺少部分链接的背景：{printed.backgroundsMissing.join('；')}</p>}
            {printed.printNotes.map((note) => <p key={note} className="text-xs text-warning-700">{note}</p>)}
            <Button asChild variant="outline" className="self-start">
              <a href={printed.downloadUrl} target="_blank" rel="noopener noreferrer" data-testid="print-set-download">
                <Download data-icon="inline-start" />
                打开 PDF
              </a>
            </Button>
            <p className="text-xs text-muted-foreground">链接有效期为 {Math.round(printed.expiresInSeconds / 60)} 分钟。</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <PrePrintQualityGate model={model} />
            <SheetPicker sheets={sheets} picked={picked} disabled={busy !== null} onChange={setPicked} />
          </div>
        )}
        {save.pending > 0 && !printed && <p className="text-xs text-muted-foreground">您的 {save.pending} 处修改尚未保存；保存完成后才会打印图纸集。</p>}
        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        <SetDialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy !== null}>{printed ? '完成' : '取消'}</Button>
          {!printed && (
            <Button onClick={() => void run()} disabled={busy !== null || picked.size === 0} data-testid="print-set-confirm">
              {busy ? <Spinner data-icon="inline-start" /> : <Printer data-icon="inline-start" />}
              {busy ?? '打印图纸集'}
            </Button>
          )}
        </SetDialogFooter>
      </SetDialogContent>
    </SetDialog>
  )
}

// ── Issue set ────────────────────────────────────────────────────────────────

export function IssueSetDialog({ projectId, modelId, model, save, canIssue, blockedReason, onCancel, onPrintAgain }: {
  projectId: string
  modelId: string
  model: ModelState
  save: SaveState
  canIssue: boolean
  blockedReason: string
  onCancel: () => void
  /** Close and open Print set. */
  onPrintAgain: () => void
}) {
  const IssuedSheetLinks = useOptionalEditorHost()?.shell.IssuedSheetLinks
  const drawingSets = useEditorHost().data.drawingSets
  const portal = usePortalContainer()
  const sheets = useMemo(() => setOrder(elementsOfKind(model.elements, 'sheet').filter((e) => !e.deleted)), [model])
  const [picked, setPicked] = useState<Set<string>>(() => new Set(sheets.map((s) => s.id)))
  const [status, setStatus] = useState<SetStatus | null>(null)
  const [loading, setLoading] = useState<string | null>(save.pending > 0 ? '正在等待您的修改保存…' : '正在检查图纸集…')
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('Issued for permit')
  const [addRow, setAddRow] = useState(true)
  const [revNumber, setRevNumber] = useState(() => nextRevisionNumber(sheets))
  const [revDate, setRevDate] = useState(today)
  const [revText, setRevText] = useState('ISSUED FOR PERMIT')
  const [accepted, setAccepted] = useState(false)
  const qualityReport = useMemo(() => runPrePrintQualityGate(model), [model])
  const [issued, setIssued] = useState<Extract<IssueSetResult, { status: 'issued' | 'already_issued' }> | null>(null)
  const [submitted, setSubmitted] = useState<readonly string[]>([])
  const [verifyIssue, setVerifyIssue] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const list = pickedList(sheets, picked)
  const listKey = list?.join(',') ?? 'all'
  const { pending, waitForSaved } = save

  const [checkRun, setCheckRun] = useState(0)
  /** Check again (after a refusal, or when the sheets picked change). */
  const recheck = () => {
    setError(null)
    setLoading('正在检查图纸集…')
    setCheckRun((n) => n + 1)
  }

  useEffect(() => {
    let live = true
    const run = async () => {
      try {
        const notSaved = await saveFirst({ pending, waitForSaved })
        if (!live) return
        if (notSaved) {
          setError(notSaved)
          return
        }
        const next = await fetchSetStatusFrom(drawingSets, projectId, modelId, listKey === 'all' ? undefined : listKey.split(','))
        if (!live) return
        setStatus(next)
        if (next.check.status === 'ready') setRevNumber(next.check.nextRevision)
        setAccepted(false)
      } catch (err) {
        console.error('[IssueSetDialog] checking the set failed', err)
        if (live) setError(err instanceof Error ? err.message : '无法检查图纸集，请重试。')
      } finally {
        if (live) setLoading(null)
      }
    }
    void run()
    return () => {
      live = false
    }
  }, [drawingSets, projectId, modelId, listKey, pending, waitForSaved, checkRun])

  const ready = status?.check.status === 'ready' ? status.check : null
  const differs = ready && ready.comparison.status !== 'matches_print'
  const issue = async () => {
    if (!ready || loading !== null) return
    setBusy(true)
    setError(null)
    try {
      const result = await issueSetFrom(drawingSets, projectId, modelId, {
        name: name.trim(),
        expectedRevision: ready.revision,
        ...(list ? { sheets: list } : {}),
        ...(addRow ? { addRevision: { number: revNumber.trim(), date: revDate.trim(), description: revText.trim() } } : {}),
        ...(differs ? { acceptChangesSincePrint: accepted } : {}),
      })
      if (result.status === 'issued' || result.status === 'already_issued') {
        setSubmitted(ready.sheets.map((s) => s.number))
        setIssued(result)
        toast.success(result.message)
      } else {
        setError(result.message)
        if (result.status === 'needs_print' || result.status === 'refused') recheck()
      }
    } catch (err) {
      console.error('[IssueSetDialog] issuing the set failed', err)
      setError(err instanceof Error ? err.message : '无法发布图纸集，请重试。')
    } finally {
      setBusy(false)
    }
  }
  const rowMissing = addRow && (!revNumber.trim() || !revDate.trim() || !revText.trim())
  const codeBlocked = status?.codeCheck && !status.codeCheck.ok ? status.codeCheck.words : null
  const reason = !canIssue ? blockedReason : !ready ? null : picked.size === 0 ? '请至少选择一张图纸。' : codeBlocked ? `${codeBlocked}。每位签署人打开图纸后选择重新检查并签署，或填写理由覆盖。` : !name.trim() ? '请为发布命名。' : rowMissing ? '修订行需要编号、日期和说明。' : differs && !accepted ? '请重新打印图纸集，或确认已检查发生变化的图纸。' : null

  return (
    <SetDialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <SetDialogContent container={portal} className="max-h-[90vh] max-w-xl overflow-y-auto" data-testid="issue-set-dialog">
        <SetDialogHeader>
          <SetDialogTitle>发布图纸集</SetDialogTitle>
          <SetDialogDescription>添加修订行，捕获模型，从该捕获绘制图纸集，并将 PDF 归档到项目的工作区 › 已发布图纸。后续编辑不会改变已发布的图纸集。</SetDialogDescription>
        </SetDialogHeader>
        {issued ? (
          <div className="flex flex-col gap-2 text-sm" data-testid="issue-set-result">
            <p>{issued.message}</p>
            <SetPages action="Issued" revision={issued.revision} pages={issued.sheets} requested={submitted} />
            <Button asChild variant="outline" className="self-start">
              <a href={issued.downloadUrl} target="_blank" rel="noopener noreferrer" data-testid="issue-set-download">
                <Download data-icon="inline-start" />
                打开已发布的 PDF
              </a>
            </Button>
            {/* V10: each sheet's Verify page and own PDF. */}
            {IssuedSheetLinks ? (
              <IssuedSheetLinks modelRef={projectId} issueId={issued.issueId} />
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="issued-sheet-links-unavailable">{NO_ISSUED_SHEET_LINKS}</p>
            )}
          </div>
        ) : loading ? (
          <p className="flex items-center gap-2 text-sm"><Spinner />{loading}</p>
        ) : status?.check.status === 'refused' ? (
          <p className="text-sm text-danger-600" role="alert">{status.check.message}</p>
        ) : ready ? (
          <FieldGroup>
            <PrePrintQualityGate
              model={model}
              report={qualityReport}
            />
            <Alert className={differs ? 'border-warning-300 bg-warning-50' : 'border-success-300 bg-success-50'} data-testid="issue-print-check" data-status={ready.comparison.status}>
              <AlertTitle>{differs ? '与上次打印相比有变化' : '与上次打印一致'}</AlertTitle>
              <AlertDescription>
                <p>{ready.message}</p>
                {status?.history.lastPrint && (
                  <p className="text-xs">
                    上次图纸集打印：Rev {status.history.lastPrint.modelRevision}，{when(status.history.lastPrint.printedAt)}
                    {status.history.lastPrint.printedByName ? `，由 ${status.history.lastPrint.printedByName}` : ''}。{' '}
                    <a className="underline" href={status.history.lastPrint.downloadUrl} target="_blank" rel="noopener noreferrer">打开它</a>
                  </p>
                )}
                {differs && (
                  <div className="mt-2 flex flex-col gap-2">
                    <Button variant="outline" size="sm" className="self-start" onClick={onPrintAgain} data-testid="issue-print-again">
                      <Printer data-icon="inline-start" />
                      重新打印图纸集
                    </Button>
                    <Field orientation="horizontal">
                      <Checkbox id="is-accept" checked={accepted} onCheckedChange={(c) => setAccepted(c === true)} data-testid="issue-accept-changes" />
                      <FieldLabel htmlFor="is-accept" className="font-normal">我已检查这些图纸当前的绘制状态。继续发布。</FieldLabel>
                    </Field>
                  </div>
                )}
              </AlertDescription>
            </Alert>
            {/* C10: approvals checked against an older rule block a reissue until their signer acts. */}
            {status?.codeCheck && <IssueBlockedNotice check={status.codeCheck} />}
            <Field>
              <FieldLabel htmlFor="is-name">发布名称</FieldLabel>
              <Input id="is-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
              <FieldDescription>作为 PDF 标题打印，例如许可发布、投标集、附录 1。</FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="is-row" checked={addRow} onCheckedChange={(c) => setAddRow(c === true)} />
              <FieldLabel htmlFor="is-row" className="font-normal">为每张发布的图纸添加修订行</FieldLabel>
            </Field>
            {addRow && (
              <div className="grid grid-cols-[5rem_8rem_1fr] gap-2">
                <Field>
                  <FieldLabel htmlFor="is-rev">修订号</FieldLabel>
                  <Input id="is-rev" value={revNumber} maxLength={10} onChange={(e) => setRevNumber(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="is-date">日期</FieldLabel>
                  <Input id="is-date" value={revDate} maxLength={20} onChange={(e) => setRevDate(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="is-desc">说明</FieldLabel>
                  <Input id="is-desc" value={revText} maxLength={80} onChange={(e) => setRevText(e.target.value)} />
                </Field>
              </div>
            )}
            <SheetPicker
              sheets={sheets}
              picked={picked}
              disabled={busy}
              onChange={(next) => {
                setPicked(next)
                recheck()
              }}
            />
            <p className="text-xs text-muted-foreground">从已保存的 Rev {ready.revision} 发布。若在您点击发布前有人保存，则不会发布，并要求您重新检查。</p>
            {status && status.history.issues.length > 0 && (
              <FieldSet>
                <FieldLegend variant="label">之前的发布</FieldLegend>
                <ul className="flex flex-col gap-1 text-xs" data-testid="issue-history">
                  {status.history.issues.map((i) => (
                    <li key={i.issueId}>
                      <a className="underline" href={i.downloadUrl} target="_blank" rel="noopener noreferrer">{i.name}</a>，Rev {i.modelRevision}，{when(i.issuedAt)}
                      {i.issuedByName ? `，由 ${i.issuedByName}` : ''}（{i.sheets.length} 张图纸）
                      {/* V10: the issue's Verify pages, on demand. */}
                      {IssuedSheetLinks && (
                        <Button variant="link" size="sm" onClick={() => setVerifyIssue(verifyIssue === i.issueId ? null : i.issueId)} aria-expanded={verifyIssue === i.issueId} data-testid="issue-history-verify">
                          {verifyIssue === i.issueId ? '隐藏验证页面' : '验证页面'}
                        </Button>
                      )}
                      {IssuedSheetLinks && verifyIssue === i.issueId && <IssuedSheetLinks modelRef={projectId} issueId={i.issueId} withdraw={{ issueName: i.name, disabledReason: canIssue ? null : blockedReason }} />}
                    </li>
                  ))}
                </ul>
              </FieldSet>
            )}
          </FieldGroup>
        ) : null}
        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        <SetDialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>{issued ? '完成' : '取消'}</Button>
          {!issued && (
            <Button onClick={() => void issue()} disabled={busy || loading !== null || !ready || reason !== null} title={reason ?? undefined} data-testid="issue-set-confirm">
              {busy ? <Spinner data-icon="inline-start" /> : <Stamp data-icon="inline-start" />}
              {busy ? '正在发布…' : '发布图纸集'}
            </Button>
          )}
        </SetDialogFooter>
        {!issued && reason && ready && <p className="text-right text-xs text-muted-foreground" data-testid="issue-blocked-reason">{reason}</p>}
      </SetDialogContent>
    </SetDialog>
  )
}
