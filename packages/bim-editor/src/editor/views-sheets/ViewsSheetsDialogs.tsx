'use client'

import { useEffect, useState } from 'react'
import { STANDARD_SCALES, TITLE_BLOCK_TYPES, disciplineLabel, formatParameterValue, listDisciplines, sheetPaperSize, standardProjectParameter, type ProjectParameterDef, type Sheet, type TitleBlockRow, type TitleBlockType, type ViewElement } from '@permitzip/bim-kernel'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui/alert-dialog'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { RadioGroup, RadioGroupItem } from '../../ui/radio-group'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { VIEW_TYPE_LABEL, newId, type CreatableViewType } from './types'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { loadTitleBlocksFrom, type TitleBlockChoice } from './title-blocks-client'
import { ParameterInput } from './ParameterInput'
import { SHEET_DISCIPLINE_NONE, sheetDisciplineChoices, suggestSheetDiscipline } from './sheet-category'
import { PAPER_NAMES, builtInTitleBlockLabel, isoSheetPaperLabel } from './sheet-paper-label'
import { TitleBlockGraphicDialog, createStarterGraphicTitleBlock } from './TitleBlockGraphicDialog'

const SHEET_FIELDS: ReadonlyArray<{ key: string; label: string; hint?: string }> = [
  { key: 'project_name', label: '项目' },
  { key: 'project_number', label: '项目编号' },
  { key: 'client', label: '业主' },
  { key: 'address', label: '项目地址' },
  { key: 'drawn_by', label: '绘图' },
  { key: 'checked_by', label: '校核' },
  { key: 'date', label: '日期' },
  { key: 'status', label: '状态' },
]

/** What a firm (library) title block adds to the strip: owner and consultants, the seal, the issue purpose. */
const LIBRARY_SHEET_FIELDS: ReadonlyArray<{ key: string; label: string; hint?: string }> = [
  { key: 'project_state', label: '项目状态', hint: '两个字母（VA）；打印事务所的注册编号' },
  { key: 'owner', label: '业主', hint: '名称、城市' },
  { key: 'architect', label: '建筑师', hint: '名称、城市' },
  { key: 'structural', label: '结构', hint: '名称、城市' },
  { key: 'civil', label: '岩土', hint: '名称、城市' },
  { key: 'engineer_name', label: '注册工程师' },
  { key: 'engineer_license', label: '执照编号' },
  { key: 'engineer_state', label: '执照州' },
  { key: 'issue_purpose', label: '用途', hint: '留空则打印状态' },
]

/** A sheet field's type: the project parameter of the same key (a date picker for Date, a list for Status), else text. */
function fieldDef(f: { key: string; label: string; hint?: string }): ProjectParameterDef {
  const standard = standardProjectParameter(f.key)
  return { ...(standard ?? { key: f.key, valueType: 'text', group: 'project' }), label: f.label, ...(f.hint ? { hint: f.hint } : {}) }
}

/** Paper as a person says it: 42" x 30". */
const paperWords = (paper: { readonly x: number; readonly y: number }) => `${Math.round(paper.x / 25.4)}" x ${Math.round(paper.y / 25.4)}"`

const BUILT_IN = 'builtin:'
const LIBRARY = 'library:'
const SHEET_GRAPHIC = 'sheet:graphic'

/** The title blocks a sheet can take: the built-in ones, then the firm library's (default first). */
function useLibraryTitleBlocks(): { readonly choices: readonly TitleBlockChoice[]; readonly note: string | null; readonly loading: boolean } {
  const titleBlocks = useEditorHost().data.titleBlocks
  const [state, setState] = useState<{ choices: readonly TitleBlockChoice[]; note: string | null; loading: boolean }>({ choices: [], note: null, loading: true })
  useEffect(() => {
    let live = true
    loadTitleBlocksFrom(titleBlocks)
      .then((list) => live && setState({ choices: list.choices, note: null, loading: false }))
      .catch((err: unknown) => {
        console.error('[SheetDialog] library title blocks failed to load', err)
        if (live) setState({ choices: [], note: `事务所标题栏无法加载（${err instanceof Error ? err.message : '未知错误'}）；内置标题栏仍可用。`, loading: false })
      })
    return () => {
      live = false
    }
  }, [titleBlocks])
  return state
}

/** Runs a save; a returned string is the refusal shown in the form (the form stays filled in). */
type Save = () => string | null | Promise<string | null>

function useSave(onDone: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (save: Save) => {
    setBusy(true)
    setError(null)
    try {
      const refusal = await save()
      if (refusal) setError(refusal)
      else onDone()
    } catch (err) {
      console.error('[ViewsSheetsDialogs] save failed', err)
      setError(err instanceof Error ? err.message : '无法保存。请重试。')
    } finally {
      setBusy(false)
    }
  }
  return { error, busy, run, setError }
}

function ScaleSelect({ id, value, onChange }: { id: string; value: number; onChange: (scale: number) => void }) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {STANDARD_SCALES.map((s) => (
            <SelectItem key={s.scale} value={String(s.scale)}>
              {s.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

const ALL_DISCIPLINES = '__all__'

function newViewDisciplineChoices(): ReadonlyArray<{ readonly value: string; readonly label: string }> {
  return [
    { value: ALL_DISCIPLINES, label: '协调 / 全部' },
    ...listDisciplines()
      .filter((d) => d.id !== 'documentation' && d.id !== 'general')
      .map((d) => ({ value: d.id, label: d.parent ? `${disciplineLabel(d.parent)} › ${d.label}` : d.label })),
  ]
}

export function NewViewDialog({
  viewType,
  levels,
  onCancel,
  onCreate,
}: {
  viewType: Exclude<CreatableViewType, 'section' | 'elevation'>
  levels: readonly string[]
  onCancel: () => void
  onCreate: (input: { name: string; level: string | null; scale: number; discipline: string | null }) => string | null | Promise<string | null>
}) {
  const needsLevel = viewType === 'floor_plan' || viewType === 'ceiling_plan'
  const disciplines = newViewDisciplineChoices()
  const [level, setLevel] = useState(levels[0] ?? '')
  const [discipline, setDiscipline] = useState<string>(ALL_DISCIPLINES)
  const suggested = (lvl: string, disc: string) => {
    const discWord = disc !== ALL_DISCIPLINES ? disciplineLabel(disc) : null
    if (viewType === 'floor_plan') return `${lvl || '楼层'} ${discWord ?? '机械'}平面图`
    if (viewType === 'ceiling_plan') return `${lvl || '楼层'} ${discWord ? `${discWord} ` : ''}天花平面图`
    if (viewType === 'three_d') return discWord ? `3D - ${discWord}` : '3D - 协调'
    return discWord ? `${discWord} 详图` : '详图'
  }
  const [name, setName] = useState(suggested(levels[0] ?? '', ALL_DISCIPLINES))
  const [nameTouched, setNameTouched] = useState(false)
  const [scale, setScale] = useState(viewType === 'detail' ? 8 : 48)
  const { error, busy, run } = useSave(onCancel)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (needsLevel && !level.trim()) return
    void run(() =>
      onCreate({
        name: name.trim(),
        level: needsLevel ? level.trim() : null,
        scale,
        discipline: discipline === ALL_DISCIPLINES ? null : discipline,
      }),
    )
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>新建{VIEW_TYPE_LABEL[viewType].toLowerCase()}</DialogTitle>
            <DialogDescription>
              {viewType === 'detail'
                ? '仅用于绘图的视图：绘制线条、文字和尺寸，然后放置到图纸上。'
                : viewType === 'three_d'
                  ? '工作成果保存的 3D 视图。放在图纸上时以轴测轮廓线打印。'
                  : '显示一个楼层，按你设置的高度切口，下方是链接模型。'}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {needsLevel && (
              <Field>
                <FieldLabel htmlFor="nv-level">楼层</FieldLabel>
                {levels.length > 0 ? (
                  <Select
                    value={level}
                    onValueChange={(v) => {
                      setLevel(v)
                      if (!nameTouched) setName(suggested(v, discipline))
                    }}
                  >
                    <SelectTrigger id="nv-level">
                      <SelectValue placeholder="选择楼层" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {levels.map((l) => (
                          <SelectItem key={l} value={l}>
                            {l}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : (
                  <Input id="nv-level" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="L1" required />
                )}
                <FieldDescription>{levels.length > 0 ? '楼层来自链接的建筑师模型。' : '尚无链接模型楼层；请输入你的管线系统使用的楼层名称（如 L1）。'}</FieldDescription>
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="nv-discipline">专业</FieldLabel>
              <Select
                value={discipline}
                onValueChange={(v) => {
                  setDiscipline(v)
                  if (!nameTouched) setName(suggested(level, v))
                }}
              >
                <SelectTrigger id="nv-discipline" data-testid="new-view-discipline">
                  <SelectValue placeholder="选择专业" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {disciplines.map((d) => (
                      <SelectItem key={d.value} value={d.value} data-testid={`new-view-discipline-${d.value}`}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>在浏览器中组织视图，并以墨色突出显示本专业的内容。</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="nv-name">名称</FieldLabel>
              <Input
                id="nv-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setNameTouched(true)
                }}
                required
                maxLength={120}
                autoFocus
              />
            </Field>
            {viewType !== 'three_d' && (
              <Field>
                <FieldLabel htmlFor="nv-scale">比例</FieldLabel>
                <ScaleSelect id="nv-scale" value={scale} onChange={setScale} />
              </Field>
            )}
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || (needsLevel && !level.trim())}>
              {busy && <Spinner data-icon="inline-start" />}
              创建并打开
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SheetDialog({
  sheet,
  suggestedNumber,
  projectValues = {},
  onProjectInfo,
  onCancel,
  onSave,
}: {
  /** Absent: a new sheet. */
  sheet: Sheet | null
  suggestedNumber: string
  /** The project's facts (Sheets › Project info), stored form: a blank field prints these. */
  projectValues?: Readonly<Record<string, string>>
  /** Open Project info, where the facts every sheet prints are filled in once. */
  onProjectInfo?: () => void
  onCancel: () => void
  /** `titleBlockRow`: a firm title block copied onto the sheet; null: the built-in `titleBlock`. `discipline` and `group` are null when cleared. */
  onSave: (input: { number: string; name: string; titleBlock: TitleBlockType; titleBlockRow: TitleBlockRow | null; fields: Record<string, string>; discipline: string | null; group: string | null }) => string | null | Promise<string | null>
}) {
  const [number, setNumber] = useState(sheet?.number ?? suggestedNumber)
  const [name, setName] = useState(sheet?.title ?? '机械平面图')
  const [disciplineTouched, setDisciplineTouched] = useState(sheet != null)
  const [discipline, setDiscipline] = useState(() => {
    const stored = sheet?.props?.discipline?.trim()
    if (sheet) return stored || SHEET_DISCIPLINE_NONE
    return suggestSheetDiscipline(suggestedNumber) ?? SHEET_DISCIPLINE_NONE
  })
  const [group, setGroup] = useState(sheet?.props?.group ?? '')
  const choices = sheetDisciplineChoices(discipline === SHEET_DISCIPLINE_NONE ? [] : [discipline])
  const [titleBlock, setTitleBlock] = useState<TitleBlockType>(sheet?.props?.titleBlock ?? 'arch_d_mutinybim')
  const library = useLibraryTitleBlocks()
  const keptRow = sheet?.props?.titleBlockRow ?? null
  // Absent: not picked yet — a new sheet starts on the firm default once the library answers.
  const [picked, setPicked] = useState<string | null>(sheet ? (keptRow ? `${LIBRARY}${keptRow.id}` : `${BUILT_IN}${sheet.props?.titleBlock ?? 'arch_d_mutinybim'}`) : null)
  const firmDefault = library.choices.find((c) => c.isDefault)
  const choice = picked ?? (firmDefault ? `${LIBRARY}${firmDefault.id}` : library.loading ? null : `${BUILT_IN}arch_d_mutinybim`)
  const libraryChoice = choice?.startsWith(LIBRARY) ? library.choices.find((c) => `${LIBRARY}${c.id}` === choice) : undefined
  // The sheet's own copy stays as it was unless another title block is picked.
  const [graphic, setGraphic] = useState<TitleBlockRow | null>(null)
  const [editing, setEditing] = useState<Pick<TitleBlockRow, 'name' | 'definition'> | null>(null)
  const row = choice === SHEET_GRAPHIC ? graphic
    : choice?.startsWith(LIBRARY) ? (keptRow && choice === `${LIBRARY}${keptRow.id}` ? keptRow : (libraryChoice?.row ?? null)) : null
  const [fields, setFields] = useState<Record<string, string>>(() => ({ ...(sheet?.props?.fields ?? {}) }))
  const { error, busy, run } = useSave(onCancel)
  const onNumber = (value: string) => {
    setNumber(value)
    if (disciplineTouched) return
    setDiscipline(suggestSheetDiscipline(value) ?? SHEET_DISCIPLINE_NONE)
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const browserGroup = group.trim()
    void run(() =>
      onSave({
        number: number.trim(),
        name: name.trim(),
        titleBlock,
        titleBlockRow: row,
        fields,
        discipline: discipline === SHEET_DISCIPLINE_NONE ? null : discipline,
        group: browserGroup ? browserGroup.slice(0, 80) : null,
      }),
    )
  }
  const pick = (value: string) => {
    // In a form, the dropdown reports an empty pick when its value moves to an option that has not rendered
    // yet (the firm default, as the library answers). Nobody can pick "nothing" here.
    if (value === '') return
    setPicked(value)
    const builtIn = TITLE_BLOCK_TYPES.find((t) => `${BUILT_IN}${t}` === value)
    if (builtIn) setTitleBlock(builtIn)
  }
  if (editing) return (
    <TitleBlockGraphicDialog
      open
      initialName={editing.name}
      initialDefinition={editing.definition}
      canPublish={false}
      onClose={() => setEditing(null)}
      onApplyToSheet={(input) => {
        // Each edit is a sheet-local copy. Never reuse the source library row's identity.
        setGraphic({ ...input, id: newId('sheet-title-block'), revision: 1 })
        setPicked(SHEET_GRAPHIC)
        setEditing(null)
      }}
    />
  )
  const shownFields = row ? [...SHEET_FIELDS.filter((f) => f.key !== 'client' && f.key !== 'status'), ...LIBRARY_SHEET_FIELDS] : SHEET_FIELDS
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{sheet ? `图纸 ${sheet.number}` : '新建图纸'}</DialogTitle>
            <DialogDescription>{sheet ? '编号、名称、类别和标题栏。' : '打开后，从面板拖入视图。类别跟随图纸编号（E、M、P…），直到你选择一个。'}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <div className="grid grid-cols-3 gap-3">
              <Field>
                <FieldLabel htmlFor="sh-number">编号</FieldLabel>
                <Input id="sh-number" value={number} onChange={(e) => onNumber(e.target.value)} required maxLength={40} autoFocus={!sheet} />
              </Field>
              <Field className="col-span-2">
                <FieldLabel htmlFor="sh-name">名称</FieldLabel>
                <Input id="sh-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="sh-discipline">专业</FieldLabel>
                <Select
                  value={discipline}
                  onValueChange={(value) => {
                    setDiscipline(value)
                    setDisciplineTouched(true)
                  }}
                >
                  <SelectTrigger id="sh-discipline" data-testid="sheet-discipline" data-value={discipline}>
                    <SelectValue placeholder="无（其他）" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={SHEET_DISCIPLINE_NONE} data-testid="sheet-discipline-none">
                        无（其他）
                      </SelectItem>
                      {choices.map((d) => (
                        <SelectItem key={d.value} value={d.value} data-testid={`sheet-discipline-${d.value}`}>
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>在图纸侧边栏中为本图纸分组。无则在浏览器组设置前归入「其他」。</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="sh-group">浏览器组</FieldLabel>
                <Input id="sh-group" data-testid="sheet-browser-group" value={group} onChange={(e) => setGroup(e.target.value)} maxLength={80} placeholder="可选" />
                <FieldDescription>填写后即为侧边栏标题。留空则按专业分组；当两者都未设置时归入「其他」。</FieldDescription>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="sh-tb">标题栏</FieldLabel>
              <Select value={choice ?? undefined} onValueChange={pick} disabled={choice === null}>
                <SelectTrigger id="sh-tb">
                  <SelectValue placeholder="正在加载事务所标题栏…" />
                </SelectTrigger>
                <SelectContent>
                  {graphic && <SelectItem value={SHEET_GRAPHIC}>{graphic.name}（本图纸副本）</SelectItem>}
                  {library.choices.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>事务所库</SelectLabel>
                      {library.choices.map((c) => (
                        <SelectItem key={c.id} value={`${LIBRARY}${c.id}`}>
                          {c.name}
                          {c.isDefault ? '（默认）' : ''}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {keptRow && !library.choices.some((c) => c.id === keptRow.id) && (
                    <SelectGroup>
                      <SelectLabel>本图纸</SelectLabel>
                      <SelectItem value={`${LIBRARY}${keptRow.id}`}>{keptRow.name}</SelectItem>
                    </SelectGroup>
                  )}
                  <SelectGroup>
                    <SelectLabel>内置</SelectLabel>
                    {TITLE_BLOCK_TYPES.map((t) => (
                      <SelectItem key={t} value={`${BUILT_IN}${t}`}>
                        {builtInTitleBlockLabel(t)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                disabled={choice === null || busy}
                onClick={() => setEditing(row ?? {
                  name: `${PAPER_NAMES[titleBlock]} graphic`,
                  definition: {
                    ...createStarterGraphicTitleBlock('right'),
                    paperName: PAPER_NAMES[titleBlock],
                    paperMm: sheetPaperSize({ props: { titleBlock } }),
                  },
                })}
              >
                {row ? '编辑标题栏图形' : '新建图形标题栏'}
              </Button>
              {library.note ? <FieldDescription>{library.note}</FieldDescription> : <FieldDescription>事务所标题栏和默认项：设置 › MutinyBIM 库 › 标题栏。</FieldDescription>}
            </Field>
            <FieldDescription>
              字段留空时打印项目信息，一次填写供所有图纸使用
              {onProjectInfo ? (
                <>
                  {' '}
                  在{' '}
                  <Button type="button" variant="link" className="h-auto p-0" onClick={onProjectInfo} data-testid="sheet-dialog-project-info">
                    项目信息
                  </Button>
                </>
              ) : null}
              中。
            </FieldDescription>
            <div className="grid grid-cols-2 gap-3">
              {shownFields.map((f) => {
                const def = fieldDef(f)
                // A blank issue purpose prints the status (the title block's rule), so it says so.
                const fromProject = projectValues[f.key] || (f.key === 'issue_purpose' ? fields.status || projectValues.status : undefined)
                return (
                  <Field key={f.key}>
                    <FieldLabel htmlFor={`sh-f-${f.key}`}>{f.label}</FieldLabel>
                    <ParameterInput def={def} id={`sh-f-${f.key}`} value={fields[f.key] ?? ''} fallback={fromProject ? formatParameterValue(def, fromProject) : undefined} onChange={(v) => setFields((prev) => ({ ...prev, [f.key]: v }))} />
                    {f.hint && <FieldDescription>{f.hint}</FieldDescription>}
                  </Field>
                )
              })}
            </div>
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button type="submit" disabled={busy || !number.trim() || !name.trim() || choice === null} title={choice === null ? '正在等待事务所标题栏加载' : undefined}>
              {busy && <Spinner data-icon="inline-start" />}
              {sheet ? '保存' : '创建并打开'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RenameViewDialog({ view, onCancel, onRename }: { view: ViewElement; onCancel: () => void; onRename: (name: string) => string | null }) {
  const [name, setName] = useState(view.name)
  const { error, busy, run } = useSave(onCancel)
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void run(() => onRename(name.trim()))
          }}
        >
          <DialogHeader>
            <DialogTitle>重命名视图</DialogTitle>
            <DialogDescription>新名称显示在放置此视图的每张图纸上。</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="rv-name">名称</FieldLabel>
            <Input id="rv-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus />
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || name.trim() === view.name}>
              重命名
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteDialog({
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string
  description: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => string | null
}) {
  const [error, setError] = useState<string | null>(null)
  return (
    <AlertDialog open onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={(e) => {
              e.preventDefault()
              const refusal = onConfirm()
              if (refusal) setError(refusal)
              else onCancel()
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export type PrintChoice = 'saved' | 'wait'

/**
 * Print a sheet. When your own unsaved edits touch this sheet (its views, the
 * levels they show, its notes), choose explicitly: print what is saved now, or
 * wait for those edits to save first.
 */
export function PrintDialog({
  sheet,
  savedRevision,
  pendingOnSheet,
  onCancel,
  onPrint,
}: {
  sheet: Sheet
  savedRevision: number
  pendingOnSheet: number
  onCancel: () => void
  onPrint: (choice: PrintChoice) => Promise<string | null>
}) {
  const [choice, setChoice] = useState<PrintChoice>(pendingOnSheet > 0 ? 'wait' : 'saved')
  const { error, busy, run } = useSave(onCancel)
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>打印 {sheet.number} 为 PDF</DialogTitle>
          <DialogDescription>按真实比例的矢量 PDF，{isoSheetPaperLabel(sheet) ?? paperWords(sheetPaperSize(sheet))}。打印不会签发图纸。</DialogDescription>
        </DialogHeader>
        {pendingOnSheet > 0 ? (
          <RadioGroup value={choice} onValueChange={(v) => setChoice(v === 'saved' ? 'saved' : 'wait')} className="gap-3">
            <div className="flex items-start gap-2">
              <RadioGroupItem id="pr-wait" value="wait" />
              <Label htmlFor="pr-wait" className="flex flex-col items-start gap-0.5 font-normal">
                <span className="font-medium">等待我未保存的编辑，然后打印</span>
                <span className="text-xs text-muted-foreground">
                  本图纸上 {pendingOnSheet} 项更改尚未保存。若有一项被拒绝，则不会打印并显示原因。
                </span>
              </Label>
            </div>
            <div className="flex items-start gap-2">
              <RadioGroupItem id="pr-saved" value="saved" />
              <Label htmlFor="pr-saved" className="flex flex-col items-start gap-0.5 font-normal">
                <span className="font-medium">打印最后保存的版本（第 {savedRevision} 版）</span>
                <span className="text-xs text-muted-foreground">不含仍在处理中的更改。</span>
              </Label>
            </div>
          </RadioGroup>
        ) : (
          <p className="text-sm">本图纸上的内容已全部保存。打印自第 {savedRevision} 版开始。</p>
        )}
        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            取消
          </Button>
          <Button onClick={() => void run(() => onPrint(choice))} disabled={busy} data-testid="print-pdf-confirm">
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? (choice === 'wait' && pendingOnSheet > 0 ? '等待编辑保存…' : '正在绘制 PDF…') : '打印 PDF'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
