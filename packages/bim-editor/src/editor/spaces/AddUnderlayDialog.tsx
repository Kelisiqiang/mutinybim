'use client'

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { FileImage, FileText, FileX, Layers, Upload } from 'lucide-react'
import {
  elementsOfKind,
  payloadDigest,
  type CadUnit,
  type Command,
  type ElementId,
  type ModelState,
  type UnderlayColorMode,
  type UnderlayDisplayMode,
  type UnderlayPlacement,
  type UnderlayVectorData,
} from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '../../ui/item'
import { Label } from '../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Skeleton } from '../../ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui/tabs'
import type { UnderlayCandidate } from '../../contracts/bim/underlays/formats'
import { newElementId } from '../placement'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { underlayPageInfoFrom, useUnderlayCandidatesFrom } from './use-underlays'

interface Props {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly projectId: string
  /** Optional full model state so the user can pick any level, reference plane, or section/elevation view plane. */
  readonly model?: ModelState | null
  /** The level it goes on by default (the plan the person is on). */
  readonly levelId: ElementId | null
  readonly levelName: string | null
  readonly submit: (command: Command, undoLabel: string) => string | null
  /** Placed: open calibration for it next (for uncalibrated raster/workspace drawings). */
  readonly onPlaced: (underlayId: ElementId) => void
}

type HostChoice = `level:${string}` | `ref:${string}` | `view:${string}`

interface ParsedLocalCad {
  readonly fileName: string
  readonly format: 'dwg' | 'dxf' | 'pdf'
  readonly sourceFileDigest: string
  readonly page?: number
  readonly pageCount?: number
  readonly vectors: UnderlayVectorData
  readonly warnings: readonly string[]
}

const PAPER_SCALES = [
  `1/8" = 1'-0"`,
  `1/4" = 1'-0"`,
  `3/16" = 1'-0"`,
  `3/32" = 1'-0"`,
  `1/2" = 1'-0"`,
  `1" = 1'-0"`,
  '1:100',
  '1:50',
  '1:200',
] as const

/**
 * Link CAD (`.dwg` / `.dxf`), scaled vector PDF, or workspace PDF/image underlays
 * onto a Level, vertical Reference Plane, or Section/Elevation View Plane.
 */
export function AddUnderlayDialog({ open, onOpenChange, projectId, model, levelId, levelName, submit, onPlaced }: Props) {
  const underlays = useEditorHost().data.underlays
  const { files } = useUnderlayCandidatesFrom(underlays, projectId, open)
  const [tab, setTab] = useState<'local' | 'workspace'>(() => (underlays ? 'workspace' : 'local'))

  // Workspace tab state
  const [picked, setPicked] = useState<UnderlayCandidate | null>(null)
  const [page, setPage] = useState('1')
  const [pageCount, setPageCount] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Local CAD / Vector PDF tab state
  const [localParsed, setLocalParsed] = useState<ParsedLocalCad | null>(null)
  const [localBusy, setLocalBusy] = useState(false)
  const [pdfPage, setPdfPage] = useState('1')
  const [cadUnit, setCadUnit] = useState<CadUnit>('in')
  const [paperScale, setPaperScale] = useState<string>(`1/8" = 1'-0"`)
  const [displayMode, setDisplayMode] = useState<UnderlayDisplayMode>('background')
  const [colorMode, setColorMode] = useState<UnderlayColorMode>('halftone')
  const [hostChoice, setHostChoice] = useState<HostChoice | ''>('')
  const [viewOnlyId, setViewOnlyId] = useState<string>('__all__')

  const levels = useMemo(
    () =>
      model
        ? elementsOfKind(model.elements, 'level')
            .slice()
            .sort((a, b) => a.elevationMm - b.elevationMm)
        : [],
    [model],
  )
  const refPlanes = useMemo(
    () => (model ? elementsOfKind(model.elements, 'reference_plane') : []),
    [model],
  )
  const sectionViews = useMemo(
    () =>
      model
        ? elementsOfKind(model.elements, 'view').filter(
            (v) => v.viewType === 'section' || v.viewType === 'elevation',
          )
        : [],
    [model],
  )
  const allViews = useMemo(
    () => (model ? elementsOfKind(model.elements, 'view') : []),
    [model],
  )

  // The defaults apply once per opening. `levels` changes identity on every model save, so
  // re-applying them on each change would snap the person's chosen tab back.
  const defaultsApplied = useRef(false)
  useEffect(() => {
    if (!open) {
      defaultsApplied.current = false
      setPicked(null)
      setPage('1')
      setPageCount(null)
      setError(null)
      setLocalParsed(null)
      setLocalBusy(false)
      setPdfPage('1')
      setViewOnlyId('__all__')
      return
    }
    const defaultHost: HostChoice | '' = levelId
      ? `level:${levelId}`
      : levels[0]
        ? `level:${levels[0].id}`
        : ''
    if (!defaultsApplied.current) {
      defaultsApplied.current = true
      setTab(underlays ? 'workspace' : 'local')
      setHostChoice(defaultHost)
    } else {
      // A chosen host stays while it is still offered (a level, ref plane or section deleted
      // meanwhile falls back to the default); an empty one takes the default as levels arrive.
      const offered = new Set<string>([
        ...levels.map((l) => `level:${l.id}`),
        ...refPlanes.map((r) => `ref:${r.id}`),
        ...sectionViews.map((v) => `view:${v.id}`),
      ])
      setHostChoice((current) => (current && offered.has(current) ? current : defaultHost))
    }
  }, [open, levelId, levels, refPlanes, sectionViews, underlays])

  useEffect(() => {
    if (!picked || picked.format !== 'pdf') {
      setPageCount(picked ? 1 : null)
      return
    }
    let live = true
    setPageCount(null)
    underlayPageInfoFrom(underlays, projectId, picked.fileId, 1)
      .then((info) => live && setPageCount(info.pageCount))
      .catch((err: unknown) => {
        console.error('[AddUnderlayDialog] reading the PDF failed', { fileId: picked.fileId, err })
        if (live) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      live = false
    }
  }, [underlays, projectId, picked])

  const handleLocalFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setLocalBusy(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      // Hash before opening the vectors. The digest identifies the actual file,
      // even when two revisions produce identical supported linework.
      const sourceFileDigest = payloadDigest(bytes)
      const lower = file.name.toLowerCase()
      const cad = await import('@permitzip/bim-cad')
      if (lower.endsWith('.dwg') || lower.endsWith('.dxf')) {
        const parsed = cad.parseCadFile(bytes, { fileName: file.name })
        setLocalParsed({
          fileName: file.name,
          format: parsed.format,
          sourceFileDigest,
          vectors: parsed.vectors,
          warnings: parsed.warnings,
        })
        if (parsed.cadUnit) setCadUnit(parsed.cadUnit)
      } else if (lower.endsWith('.pdf')) {
        const wantedPage = Math.max(1, Number.parseInt(pdfPage, 10) || 1)
        const parsed = await cad.parseVectorPdf(bytes, { page: wantedPage })
        setLocalParsed({
          fileName: file.name,
          format: 'pdf',
          sourceFileDigest,
          page: parsed.page,
          pageCount: parsed.pageCount,
          vectors: parsed.vectors,
          warnings: parsed.warnings,
        })
      } else {
        throw new Error('请选择 .dwg、.dxf 或矢量 .pdf 文件。')
      }
    } catch (err) {
      console.error('[AddUnderlayDialog] parsing CAD/PDF file failed', err)
      setLocalParsed(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLocalBusy(false)
    }
  }

  const placeLocalCad = () => {
    if (!localParsed) return
    const fallbackLevel = levelId ?? levels[0]?.id ?? null
    if (!fallbackLevel) {
      setError('请先创建楼层，再链接 CAD 或 PDF 图纸。')
      return
    }
    let targetLevelId: ElementId = fallbackLevel
    let placement: UnderlayPlacement = { kind: 'level', levelId: fallbackLevel }
    if (hostChoice.startsWith('level:')) {
      targetLevelId = hostChoice.slice('level:'.length) as ElementId
      placement = { kind: 'level', levelId: targetLevelId }
    } else if (hostChoice.startsWith('ref:')) {
      const refId = hostChoice.slice('ref:'.length) as ElementId
      const rp = refPlanes.find((r) => r.id === refId)
      targetLevelId = rp?.levelId ?? fallbackLevel
      placement = { kind: 'reference_plane', referencePlaneId: refId }
    } else if (hostChoice.startsWith('view:')) {
      const viewId = hostChoice.slice('view:'.length) as ElementId
      placement = { kind: 'view_plane', viewId }
    }

    const underlayId = newElementId('underlay') as ElementId
    const calibration =
      localParsed.format === 'pdf'
        ? { method: 'stated_scale' as const, scale: paperScale }
        : { method: 'cad_units' as const, unit: cadUnit }
    const vectors: UnderlayVectorData =
      localParsed.format === 'pdf' ? localParsed.vectors : { ...localParsed.vectors, cadUnit }

    const refused = submit(
      {
        type: 'place_underlay',
        underlayId,
        levelId: targetLevelId,
        source: {
          format: localParsed.format,
          provider: 'local.cad',
          ref: `${underlayId}.${localParsed.format}`,
          ...(localParsed.format === 'pdf' ? { page: localParsed.page ?? 1 } : {}),
          name: localParsed.fileName,
          sourceFileDigest: localParsed.sourceFileDigest,
        },
        placement,
        ...(viewOnlyId !== '__all__' ? { viewOnlyId: viewOnlyId as ElementId } : {}),
        displayMode,
        colorMode,
        vectors,
        calibration,
        opacityPct: colorMode === 'halftone' ? 55 : 80,
        locked: true,
      },
      `链接 ${localParsed.format.toUpperCase()}（${localParsed.fileName}）`,
    )
    if (refused) {
      setError(refused)
      return
    }
    onOpenChange(false)
  }

  const pageNo = Number.parseInt(page, 10)
  const pageProblem = picked?.format === 'pdf' && pageCount !== null && (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > pageCount) ? `请选择 1 到 ${pageCount} 之间的页码。` : null
  const placeReason = !levelId ? '请先打开楼层平面图：图纸将放置在该平面图的楼层上。' : !picked ? '请先选择图纸。' : pageProblem ?? (picked.format === 'pdf' && pageCount === null && !error ? '正在读取 PDF…' : null)

  const placeWorkspace = async () => {
    if (!picked || !levelId || placeReason) return
    setBusy(true)
    try {
      const info = await underlayPageInfoFrom(underlays, projectId, picked.fileId, picked.format === 'pdf' ? pageNo : 1)
      const underlayId = newElementId('underlay') as ElementId
      const refused = submit(
        {
          type: 'place_underlay',
          underlayId,
          levelId,
          // oss-clean: legacy-host-id: the underlay source id stored on models today; a host-supplied id replaces this in a later change.
          source: { format: info.format, provider: 'polygnotos.workspace', ref: picked.fileId, ...(info.format === 'pdf' ? { page: info.page } : {}), name: picked.name },
          placement: { kind: 'level', levelId },
          opacityPct: 50,
        },
        '添加底图',
      )
      if (refused) {
        setError(refused)
        return
      }
      onOpenChange(false)
      onPlaced(underlayId)
    } catch (err) {
      console.error('[AddUnderlayDialog] placing the drawing failed', { fileId: picked.fileId, err })
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="add-underlay-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="size-4 text-muted-foreground" />
            链接 CAD（DWG / DXF）或按比例 PDF
          </DialogTitle>
          <DialogDescription>
            将 DWG、DXF 或矢量 PDF 按比例放置在楼层、参考平面或剖面/立面平面上 — 在三维、平面图和剖面中可见。
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => { setTab(v as 'local' | 'workspace'); setError(null) }}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="local" data-testid="underlay-tab-local">链接 CAD / 矢量 PDF</TabsTrigger>
            <TabsTrigger value="workspace" data-testid="underlay-tab-workspace">项目工作区</TabsTrigger>
          </TabsList>

          <TabsContent value="local" className="flex flex-col gap-3 pt-2">
            <div className="grid gap-1.5">
              <Label htmlFor="cad-file-input">CAD 或矢量 PDF 文件（.dwg、.dxf、.pdf）</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="cad-file-input"
                  type="file"
                  accept=".dwg,.dxf,.pdf,application/pdf,image/vnd.dwg,image/vnd.dxf"
                  onChange={(e) => void handleLocalFile(e)}
                  disabled={localBusy}
                  data-testid="cad-file-input"
                />
              </div>
              {localBusy && <p className="text-xs text-muted-foreground">正在读取矢量几何与图层…</p>}
            </div>

            {localParsed && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs" data-testid="cad-parsed-summary">
                <Upload className="size-3.5 text-muted-foreground" />
                <span className="font-medium">{localParsed.fileName}</span>
                <Badge variant="secondary">{localParsed.format.toUpperCase()}</Badge>
                <span>{localParsed.vectors.segments.length.toLocaleString()} 段</span>
                <span>· {localParsed.vectors.layers.length} 个图层</span>
                {localParsed.vectors.texts && localParsed.vectors.texts.length > 0 && (
                  <span>· {localParsed.vectors.texts.length} 个文字标注</span>
                )}
              </div>
            )}

            {localParsed && localParsed.warnings.length > 0 && (
              <Alert data-testid="cad-intake-warnings">
                <AlertTitle>部分图纸内容可能无法显示</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {localParsed.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="cad-host-plane">3D 宿主平面</Label>
                <Select value={hostChoice} onValueChange={(v) => setHostChoice(v as HostChoice)}>
                  <SelectTrigger id="cad-host-plane" data-testid="cad-host-plane">
                    <SelectValue placeholder="选择楼层、参考平面或剖面" />
                  </SelectTrigger>
                  <SelectContent>
                    {levels.map((l) => (
                      <SelectItem key={l.id} value={`level:${l.id}`}>楼层：{l.name}</SelectItem>
                    ))}
                    {refPlanes.map((r) => (
                      <SelectItem key={r.id} value={`ref:${r.id}`}>参考平面：{r.name ?? r.id}</SelectItem>
                    ))}
                    {sectionViews.map((v) => (
                      <SelectItem key={v.id} value={`view:${v.id}`}>剖面/立面：{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {localParsed?.format === 'pdf' ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="cad-paper-scale">图纸比例</Label>
                  <Select value={paperScale} onValueChange={setPaperScale}>
                    <SelectTrigger id="cad-paper-scale" data-testid="cad-paper-scale">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAPER_SCALES.map((s) => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <Label htmlFor="cad-unit">CAD 绘图单位</Label>
                  <Select value={cadUnit} onValueChange={(v) => setCadUnit(v as CadUnit)}>
                    <SelectTrigger id="cad-unit" data-testid="cad-unit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in">英寸（in）</SelectItem>
                      <SelectItem value="ft">英尺（ft）</SelectItem>
                      <SelectItem value="mm">毫米（mm）</SelectItem>
                      <SelectItem value="cm">厘米（cm）</SelectItem>
                      <SelectItem value="m">米（m）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="cad-display-mode">绘图顺序</Label>
                <Select value={displayMode} onValueChange={(v) => setDisplayMode(v as UnderlayDisplayMode)}>
                  <SelectTrigger id="cad-display-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="background">背景</SelectItem>
                    <SelectItem value="foreground">前景</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="cad-color-mode">颜色</Label>
                <Select value={colorMode} onValueChange={(v) => setColorMode(v as UnderlayColorMode)}>
                  <SelectTrigger id="cad-color-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="halftone">半调</SelectItem>
                    <SelectItem value="preserve">保留 CAD 原色</SelectItem>
                    <SelectItem value="monochrome">单色</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="cad-view-only">可见性</Label>
                <Select value={viewOnlyId} onValueChange={setViewOnlyId}>
                  <SelectTrigger id="cad-view-only">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">三维及匹配视图</SelectItem>
                    {allViews.map((v) => (
                      <SelectItem key={v.id} value={v.id}>仅：{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="workspace" className="flex flex-col gap-3 pt-2">
            {files.state === 'loading' ? (
              <div className="flex flex-col gap-2" aria-busy="true">
                <span className="sr-only">正在加载项目的图纸</span>
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : files.state === 'error' ? (
              <Alert variant="destructive">
                <AlertTitle>图纸加载失败</AlertTitle>
                <AlertDescription>{files.message}</AlertDescription>
              </Alert>
            ) : files.value.length === 0 ? (
              <Empty className="border" data-testid="add-underlay-empty">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileText />
                  </EmptyMedia>
                  <EmptyTitle>本项目中暂无图纸</EmptyTitle>
                  <EmptyDescription>切换到「链接 CAD / 矢量 PDF」可直接从电脑链接 DWG、DXF 或 PDF，或将文件上传到项目工作区。</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ItemGroup className="max-h-72 overflow-auto" role="listbox" aria-label="图纸">
                {files.value.map((f) => (
                  <Item
                    key={f.fileId}
                    variant={picked?.fileId === f.fileId ? 'outline' : 'default'}
                    size="sm"
                    role="option"
                    aria-selected={picked?.fileId === f.fileId}
                    aria-disabled={f.unsupportedReason !== null}
                    data-testid="add-underlay-file"
                    data-file={f.fileId}
                    onClick={() => {
                      if (f.unsupportedReason) return
                      setPicked(f)
                      setError(null)
                      setPage('1')
                    }}
                    className={f.unsupportedReason ? 'opacity-70' : 'cursor-pointer'}
                  >
                    <ItemMedia variant="icon">{f.unsupportedReason ? <FileX /> : f.format === 'image' ? <FileImage /> : <FileText />}</ItemMedia>
                    <ItemContent>
                      <ItemTitle>{f.name}</ItemTitle>
                      <ItemDescription>{f.unsupportedReason ?? (f.format === 'pdf' ? 'PDF' : f.format === 'image' ? '图片' : f.format.toUpperCase())}</ItemDescription>
                    </ItemContent>
                    {picked?.fileId === f.fileId ? <ItemActions className="text-xs text-muted-foreground">已选</ItemActions> : null}
                  </Item>
                ))}
              </ItemGroup>
            )}
            {picked?.format === 'pdf' ? (
              <Field>
                <FieldLabel htmlFor="underlay-page">页码</FieldLabel>
                <Input id="underlay-page" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} className="w-24" data-testid="add-underlay-page" />
                <FieldDescription>{pageCount === null ? '正在读取 PDF…' : `本 PDF 共 ${pageCount} 页。`}</FieldDescription>
              </Field>
            ) : null}
          </TabsContent>
        </Tabs>

        {error ? (
          <Alert variant="destructive" data-testid="add-underlay-error">
            <AlertTitle>无法链接该图纸</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {tab === 'local' ? (
            <Button onClick={placeLocalCad} disabled={!localParsed || localBusy} data-testid="add-underlay-link-cad">
              链接到模型
            </Button>
          ) : (
            <Button onClick={() => void placeWorkspace()} disabled={placeReason !== null || busy} title={placeReason ?? undefined} data-testid="add-underlay-place">
              {busy ? '放置中…' : `放置到 ${levelName ?? '平面图'} 下`}
            </Button>
          )}
        </DialogFooter>
        {tab === 'workspace' && placeReason && picked ? <p className="text-xs text-muted-foreground">{placeReason}</p> : null}
      </DialogContent>
    </Dialog>
  )
}
