'use client'

import { useMemo, useState } from 'react'
import { BookOpen, Layers, LayoutList, Puzzle, Search } from 'lucide-react'
import {
  BLOCK_MAX_LINES,
  DEFAULT_DETAIL_SCALE,
  VIEW_TITLE_BAND_MM,
  detailAssemblies,
  detailAssemblyById,
  detailAssemblyCommands,
  disciplineLabel,
  listDisciplines,
  sheetDrawingArea,
  type Command,
  type DetailAssemblyDef,
  type ModelState,
  type Sheet,
  type Vec2,
} from '@permitzip/bim-kernel'
import { withModelStatePacks } from '@permitzip/bim-kernel/packs'
import {
  builtinLibraryBundle,
  detailAssemblyItemSchema,
  specSheetItemSchema,
  standardLegendItemSchema,
  type DetailAssemblyItem,
  type SpecSheetItem,
  type StandardLegendItem,
} from '@permitzip/bim-library'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { FieldDescription } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { newId, type SubmitCommand } from './types'

export type SheetContentKind = 'spec_sheet' | 'standard_legend' | 'detail_assembly'

export type SheetContentLibraryEntry =
  | {
      readonly kind: 'spec_sheet'
      readonly id: string
      readonly name: string
      readonly discipline: string
      readonly subtitle: string
      readonly item: SpecSheetItem
    }
  | {
      readonly kind: 'standard_legend'
      readonly id: string
      readonly name: string
      readonly discipline: string
      readonly subtitle: string
      readonly item: StandardLegendItem
    }
  | {
      readonly kind: 'detail_assembly'
      readonly id: string
      readonly name: string
      readonly discipline: string
      readonly subtitle: string
      readonly assembly: DetailAssemblyDef
      readonly libraryItem?: DetailAssemblyItem
    }

export interface SheetContentLibraryDialogProps {
  readonly sheet: Sheet
  readonly model: ModelState
  readonly submit: SubmitCommand
  readonly onClose: () => void
  readonly onPlaced: (placedIds: readonly string[]) => void
}

type BatchStep = Extract<Command, { readonly type: 'batch_edits' }>['commands'][number]

const ALL_DISCIPLINES = '__all__'
const PLACEMENT_GAP_MM = 12
const SPEC_BLOCK_SIZE: Vec2 = { x: 165, y: 120 }
const LEGEND_BLOCK_SIZE: Vec2 = { x: 155, y: 110 }
const MAX_LINE_CHARS = 380

function escapeTemplateChars(text: string): string {
  return text.replace(/([\\{}\[\]])/g, '\\$1')
}

function clampLine(text: string): string {
  const clean = escapeTemplateChars(text.replace(/\s+/g, ' ').trim())
  return clean.length <= MAX_LINE_CHARS ? clean : `${clean.slice(0, MAX_LINE_CHARS - 1)}…`
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim())
}

/**
 * Flatten a `spec_sheet` library item's `definition` into field-block template
 * lines, preserving CSI section numbers, headings, and clauses cleanly within
 * `BLOCK_MAX_LINES`.
 */
export function flattenSpecSheetToTemplate(name: string, definition: Readonly<Record<string, unknown>>): string {
  const lines: string[] = []
  const codeBasis = typeof definition.codeBasis === 'string' ? definition.codeBasis.trim() : ''
  if (codeBasis) lines.push(clampLine(`CODE BASIS: ${codeBasis}`))

  const rawSections = definition.sections
  if (Array.isArray(rawSections) && rawSections.length > 0) {
    for (const raw of rawSections) {
      if (typeof raw !== 'object' || raw === null) continue
      const sec = raw as Readonly<Record<string, unknown>>
      const csi = typeof sec.csiNumber === 'string' ? sec.csiNumber.trim() : ''
      const heading = typeof sec.heading === 'string' ? sec.heading.trim() : typeof sec.title === 'string' ? sec.title.trim() : ''
      const headerLine = [csi, heading].filter(Boolean).join(' - ')
      if (headerLine) lines.push(clampLine(headerLine))
      const clauses = [...asStringList(sec.clauses), ...asStringList(sec.notes), ...asStringList(sec.items)]
      clauses.forEach((clause, idx) => {
        lines.push(clampLine(`${idx + 1}. ${clause}`))
      })
    }
  } else {
    const flatNotes = asStringList(definition.notes)
    if (flatNotes.length > 0) {
      flatNotes.forEach((note, idx) => {
        lines.push(clampLine(`${idx + 1}. ${note}`))
      })
    } else if (typeof definition.template === 'string' && definition.template.trim().length > 0) {
      for (const rawLine of definition.template.split(/\r?\n/)) {
        const trimmed = rawLine.trim()
        if (trimmed) lines.push(clampLine(trimmed))
      }
    }
  }

  if (lines.length === 0) return clampLine(name)
  return lines.slice(0, BLOCK_MAX_LINES).join('\n')
}

function isInlineAssemblyDef(value: unknown): value is DetailAssemblyDef {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Readonly<Record<string, unknown>>
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.discipline === 'string' &&
    typeof r.category === 'string' &&
    typeof r.widthMm === 'number' &&
    typeof r.heightMm === 'number' &&
    Array.isArray(r.items)
  )
}

/** Collect every built-in, add-on, and registered sheet-content item for `model`. */
export function collectSheetContentEntries(model: ModelState): readonly SheetContentLibraryEntry[] {
  return withModelStatePacks(model, () => {
    const bundle = builtinLibraryBundle()
    const entries: SheetContentLibraryEntry[] = []
    const seenAssemblyIds = new Set<string>()

    for (const raw of bundle.specSheets ?? []) {
      const parsed = specSheetItemSchema.safeParse(raw)
      if (!parsed.success || parsed.data.deprecated) continue
      const item = parsed.data
      entries.push({
        kind: 'spec_sheet',
        id: item.id,
        name: item.name,
        discipline: item.discipline ?? 'general',
        subtitle: item.codeBasis ?? item.description ?? (item.csiDivision ? `CSI Division ${item.csiDivision}` : 'Specification sheet'),
        item,
      })
    }

    for (const raw of bundle.standardLegends ?? []) {
      const parsed = standardLegendItemSchema.safeParse(raw)
      if (!parsed.success || parsed.data.deprecated) continue
      const item = parsed.data
      entries.push({
        kind: 'standard_legend',
        id: item.id,
        name: item.name,
        discipline: item.discipline ?? item.definition.discipline ?? 'general',
        subtitle: item.description ?? 'Live model-driven symbol and system legend',
        item,
      })
    }

    for (const raw of bundle.detailAssemblies ?? []) {
      const parsed = detailAssemblyItemSchema.safeParse(raw)
      if (!parsed.success || parsed.data.deprecated) continue
      const item = parsed.data
      const assembly =
        (item.assemblyId ? detailAssemblyById(item.assemblyId) : undefined) ??
        (isInlineAssemblyDef(item.definition) ? item.definition : undefined)
      if (!assembly) continue
      seenAssemblyIds.add(assembly.id)
      entries.push({
        kind: 'detail_assembly',
        id: item.id,
        name: item.name,
        discipline: item.discipline ?? assembly.discipline,
        subtitle: assembly.standardRef ?? item.description ?? assembly.description ?? assembly.category,
        assembly: item.defaultScale !== undefined ? { ...assembly, defaultScale: item.defaultScale } : assembly,
        libraryItem: item,
      })
    }

    for (const assembly of detailAssemblies()) {
      if (seenAssemblyIds.has(assembly.id)) continue
      seenAssemblyIds.add(assembly.id)
      entries.push({
        kind: 'detail_assembly',
        id: `assembly:${assembly.id}`,
        name: assembly.name,
        discipline: assembly.discipline,
        subtitle: assembly.standardRef ?? assembly.description ?? assembly.category,
        assembly,
      })
    }

    return entries
  })
}

/**
 * Pack selected sheet-content items inside `sheetDrawingArea(sheet)` and build
 * a single atomic `batch_edits` command placing every selected spec sheet,
 * live legend, and detail assembly viewport.
 */
export function buildSheetContentPlacementBatch(
  sheet: Sheet,
  model: ModelState,
  entries: readonly SheetContentLibraryEntry[],
  makeId: (prefix: string) => string = newId,
): { readonly command: Extract<Command, { readonly type: 'batch_edits' }>; readonly placedIds: readonly string[] } | null {
  if (entries.length === 0) return null
  const area = sheetDrawingArea(sheet)
  const roomW = Math.max(40, area.max.x - area.min.x)
  const roomH = Math.max(40, area.max.y - area.min.y)
  const knownDisciplines = withModelStatePacks(model, () => new Set(listDisciplines().map((d) => d.id)))

  const steps: BatchStep[] = []
  const placedIds: string[] = []
  let cursorX = area.min.x
  let cursorY = area.min.y
  let shelfH = 0

  const allocate = (size: Vec2, extraBottom = 0): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } => {
    const w = Math.min(size.x, roomW)
    const h = Math.min(size.y, Math.max(20, roomH - extraBottom))
    if (cursorX > area.min.x && cursorX + w > area.max.x) {
      cursorX = area.min.x
      cursorY += shelfH + PLACEMENT_GAP_MM
      shelfH = 0
    }
    const maxY = Math.max(area.min.y, area.max.y - h - extraBottom)
    const y = Math.min(cursorY, maxY)
    const x = Math.min(cursorX, Math.max(area.min.x, area.max.x - w))
    cursorX += w + PLACEMENT_GAP_MM
    shelfH = Math.max(shelfH, h + extraBottom)
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, w, h }
  }

  for (const entry of entries) {
    if (entry.kind === 'spec_sheet') {
      const slot = allocate(SPEC_BLOCK_SIZE)
      const itemId = makeId('spec')
      // Flatten `definition.sections` into a live field block template so placement succeeds
      // atomically and prints cleanly on screen and in PDF.
      steps.push({
        type: 'add_field_block',
        itemId,
        sheetId: sheet.id,
        at: { x: slot.x, y: slot.y },
        block: {
          template: flattenSpecSheetToTemplate(entry.item.name, entry.item.definition),
          title: entry.item.name.slice(0, 120),
        },
      })
      placedIds.push(itemId)
      continue
    }

    if (entry.kind === 'standard_legend') {
      const slot = allocate(LEGEND_BLOCK_SIZE)
      const itemId = makeId('leg')
      steps.push({
        type: 'add_field_block',
        itemId,
        sheetId: sheet.id,
        at: { x: slot.x, y: slot.y },
        block: {
          template: entry.item.name,
          title: (entry.item.title ?? entry.item.name).slice(0, 120),
          table: entry.item.definition,
        },
      })
      placedIds.push(itemId)
      continue
    }

    const assembly = entry.assembly
    const scale = assembly.defaultScale ?? DEFAULT_DETAIL_SCALE
    const estW = Math.min(200, Math.max(60, assembly.widthMm / scale))
    const estH = Math.min(160, Math.max(50, assembly.heightMm / scale))
    const slot = allocate({ x: estW, y: estH }, VIEW_TITLE_BAND_MM)
    const viewId = makeId('detview')
    const viewportId = makeId('vp')
    const viewDiscipline = knownDisciplines.has(assembly.discipline) ? assembly.discipline : undefined

    steps.push({
      type: 'create_view',
      viewId,
      name: assembly.name.slice(0, 120),
      viewType: 'detail',
      props: {
        scale,
        ...(viewDiscipline ? { discipline: viewDiscipline } : {}),
      },
    })
    const expanded = withModelStatePacks(model, () =>
      detailAssemblyCommands(assembly, {
        ownerId: viewId,
        idPrefix: `${viewId}-d`,
        origin: { x: 0, y: 0 },
        detailGroup: assembly.id,
      }),
    )
    for (const cmd of expanded) steps.push(cmd)
    steps.push({
      type: 'set_view_crop',
      viewId,
      fit: true,
    })
    steps.push({
      type: 'place_viewport',
      viewportId,
      sheetId: sheet.id,
      viewId,
      center: {
        x: Math.round((slot.x + slot.w / 2) * 100) / 100,
        y: Math.round((slot.y + slot.h / 2) * 100) / 100,
      },
      scale,
    })
    placedIds.push(viewportId)
  }

  return {
    command: {
      type: 'batch_edits',
      label: `Place ${entries.length} sheet content item${entries.length === 1 ? '' : 's'} on ${sheet.number}`,
      commands: steps,
    },
    placedIds,
  }
}

const KIND_META: Readonly<Record<SheetContentKind, { readonly label: string; readonly icon: typeof BookOpen }>> = {
  spec_sheet: { label: 'Spec sheet', icon: BookOpen },
  standard_legend: { label: 'Legend', icon: LayoutList },
  detail_assembly: { label: 'Detail assembly', icon: Puzzle },
}

/**
 * Sheets › Content Library: multi-select browser for reusable specification
 * sheets, live discipline legends, and 2D detail assemblies. Places every
 * checked item inside `sheetDrawingArea(sheet)` as a single atomic
 * `batch_edits` command so one Ctrl+Z removes the entire placement cleanly.
 */
export function SheetContentLibraryDialog({ sheet, model, submit, onClose, onPlaced }: SheetContentLibraryDialogProps) {
  const entries = useMemo(() => collectSheetContentEntries(model), [model])
  const [search, setSearch] = useState('')
  const [discipline, setDiscipline] = useState<string>(ALL_DISCIPLINES)
  const [kindFilter, setKindFilter] = useState<SheetContentKind | 'all'>('all')
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)

  const disciplineOptions = useMemo(() => {
    const ids = Array.from(new Set(entries.map((e) => e.discipline))).sort()
    return ids.map((id) => ({ id, label: disciplineLabel(id) }))
  }, [entries])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return entries.filter((entry) => {
      if (discipline !== ALL_DISCIPLINES && entry.discipline !== discipline) return false
      if (kindFilter !== 'all' && entry.kind !== kindFilter) return false
      if (!needle) return true
      const hay = `${entry.name} ${entry.subtitle} ${entry.discipline} ${KIND_META[entry.kind].label}`.toLowerCase()
      return hay.includes(needle)
    })
  }, [entries, discipline, kindFilter, search])

  const selectedEntries = useMemo(() => entries.filter((e) => selectedIds.has(e.id)), [entries, selectedIds])

  const toggleItem = (id: string) => {
    setError(null)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (selectedEntries.length === 0) return
    setError(null)
    const built = buildSheetContentPlacementBatch(sheet, model, selectedEntries)
    if (!built) return
    const refusal = submit(built.command, built.command.label)
    if (refusal) {
      setError(refusal)
      return
    }
    onPlaced(built.placedIds)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex max-h-[min(82vh,720px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        data-testid="sheet-content-library-dialog"
      >
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          {/* Pinned header */}
          <div className="shrink-0 border-b border-border bg-background px-6 pt-6 pb-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Layers className="size-4 text-muted-foreground" />
                Sheet Content Library
              </DialogTitle>
              <DialogDescription>
                Choose specifications, live legends, and standard detail assemblies to place on {sheet.number}. Checked items pack into the sheet drawing area as one atomic edit.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search specifications, legends, or details…"
                  className="pl-8"
                  data-testid="sheet-content-library-search"
                />
              </div>
              <Select value={discipline} onValueChange={setDiscipline}>
                <SelectTrigger className="w-full sm:w-48" data-testid="sheet-content-library-discipline">
                  <SelectValue placeholder="All disciplines" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={ALL_DISCIPLINES}>All disciplines</SelectItem>
                    {disciplineOptions.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['spec_sheet', 'Spec sheets'],
                  ['standard_legend', 'Legends'],
                  ['detail_assembly', 'Detail assemblies'],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={kindFilter === value ? 'secondary' : 'ghost'}
                  onClick={() => setKindFilter(value)}
                  data-testid={`sheet-content-filter-${value}`}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          {/* Scrollable body */}
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3" data-testid="sheet-content-library-list">
            {filtered.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-10 text-center text-sm text-muted-foreground"
                data-testid="sheet-content-library-empty"
              >
                No sheet content items match this filter.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {filtered.map((entry) => {
                  const checked = selectedIds.has(entry.id)
                  const meta = KIND_META[entry.kind]
                  const Icon = meta.icon
                  return (
                    <label
                      key={entry.id}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-card px-3 py-2.5 transition-colors hover:bg-muted/50"
                      data-testid={`sheet-content-row-${entry.id}`}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleItem(entry.id)}
                        className="mt-0.5"
                        data-testid={`sheet-content-check-${entry.id}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{entry.name}</span>
                          <Badge variant="outline" className="text-[11px]">
                            {meta.label}
                          </Badge>
                          <Badge variant="secondary" className="text-[11px]">
                            {disciplineLabel(entry.discipline)}
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{entry.subtitle}</p>
                      </div>
                    </label>
                  )
                })}
              </div>
            )}
          </div>

          {/* Pinned footer */}
          <div className="shrink-0 border-t border-border bg-muted/30 px-6 py-4">
            {error && (
              <FieldDescription className="mb-3 text-destructive" role="alert" data-testid="sheet-content-library-error">
                {error}
              </FieldDescription>
            )}
            <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
              <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="sheet-content-library-count">
                <span>
                  {selectedEntries.length} item{selectedEntries.length === 1 ? '' : 's'} selected
                </span>
                {selectedEntries.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedIds(new Set())}
                    data-testid="sheet-content-library-clear"
                  >
                    Clear
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={selectedEntries.length === 0}
                  data-testid="sheet-content-library-place"
                >
                  Place on {sheet.number}
                </Button>
              </div>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
