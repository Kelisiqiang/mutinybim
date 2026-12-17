'use client'

import { useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { Box, Download } from 'lucide-react'
import { toast } from 'sonner'
import {
  allUnderlays,
  asElementId,
  elementsOfKind,
  type ModelState,
} from '@permitzip/bim-kernel'
import {
  exportTo,
  type ExportArtifactRow,
  type ExportScope,
  type MeshArtifactManifest,
  type MeshExclusion,
  type MeshIdSample,
} from '@permitzip/bim-kernel/formats'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Label } from '../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { initPartGeometry } from '../../contracts/bim/part-geometry'

type Export3dFormat = 'glb' | 'obj' | 'stl' | 'dwg' | 'dxf'
type Export3dDetail = 'fine' | 'medium' | 'coarse'
type Export3dUnit = 'm' | 'mm' | 'in' | 'ft'
type Export3dUpAxis = 'y' | 'z'
type CadVersion = 'AC1015' | 'AC1018' | 'AC1024' | 'AC1032'
type CadMode = '3d' | '2d'
type ScopeChoice = 'selected' | 'model' | `level:${string}` | `view:${string}` | `sheet:${string}`

const isCadFormat = (f: Export3dFormat): f is 'dwg' | 'dxf' => f === 'dwg' || f === 'dxf'

interface ReferenceExclusions {
  readonly ifcLinks: readonly string[]
  readonly drawingUnderlays: readonly string[]
}

interface ExportContext {
  readonly model: ModelState
  readonly key: string
}

type ExportReview =
  | { readonly state: 'preparing'; readonly context: ExportContext }
  | { readonly state: 'outdated'; readonly context: ExportContext }
  | { readonly state: 'failed'; readonly context: ExportContext; readonly message: string }
  | { readonly state: 'review'; readonly context: ExportContext; readonly row: ExportArtifactRow; readonly manifest: MeshArtifactManifest | null;
      readonly scopeName: string; readonly blob: Blob | null; readonly references: ReferenceExclusions }
  | { readonly state: 'downloaded'; readonly context: ExportContext; readonly fileName: string }

const sameContext = (a: ExportContext, b: ExportContext) => a.model === b.model && a.key === b.key
const NO_GEOMETRY = '所选范围内没有匹配的 3D 几何。请选择已放置的构件、墙、板或风管/管道走向，或导出整个模型。'
const EXCLUSION_LABELS: Record<MeshExclusion, string> = {
  missing: '在此模型中未找到',
  planned: '已计划，未放置',
  'no-geometry': '无 3D 几何',
  'no-provider': '无几何提供器',
  'non-physical': '非物理对象',
  'void-only': '仅为洞口',
}
const SOURCE_FRAMES: Record<MeshArtifactManifest['sourceFrame'], string> = {
  model: '模型坐标',
  'part-type-local': '构件类型局部坐标',
  mixed: '模型与构件类型局部坐标',
  empty: '无已写入的几何',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function safeStem(raw: string): string {
  return (
    raw
      .normalize('NFKD')
      .replace(/[^A-Za-z0-9._ -]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/^[.-]+/, '')
      .slice(0, 64) || 'mutinybim-export'
  )
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  try {
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
  } finally {
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

function MeshIds({ sample }: { readonly sample: MeshIdSample }) {
  return <>
    {sample.ids.length > 0 && <span className="block break-all text-muted-foreground">{sample.ids.join(', ')}</span>}
    {sample.ids.length < sample.count && <span className="block text-muted-foreground">显示 {sample.ids.length} / {sample.count.toLocaleString()} 个 ID。</span>}
  </>
}

function ArtifactReview({ row, manifest, scopeName, references, sectionRef }: Pick<Extract<ExportReview, { state: 'review' }>, 'row' | 'manifest' | 'scopeName' | 'references'> & {
  readonly sectionRef: Ref<HTMLElement>
}) {
  if (!manifest) {
    const entities = row.counts.entities ?? 0
    const layers = row.counts.layers ?? 0
    return <section ref={sectionRef} aria-label="已准备的 CAD 导出" className="flex min-w-0 flex-col gap-2 rounded-md border border-border px-3 py-2 text-sm">
      <h3 className="font-medium">审阅已准备的 CAD 文件</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{row.fileName}</Badge>
        <span>{formatBytes(row.byteLength)} · {entities.toLocaleString()} 个实体 · {layers.toLocaleString()} 个图层</span>
      </div>
      <dl className="grid gap-1">
        <div><dt className="inline font-medium">范围 </dt><dd className="inline">{scopeName} · 保存的模型版本 {row.revision}</dd></div>
        <div><dt className="inline font-medium">保存的模型 ID </dt><dd className="inline break-all">{row.modelId}</dd></div>
        <div><dt className="inline font-medium">格式 </dt><dd className="inline">{row.target.toUpperCase()}（{row.mediaType}）</dd></div>
      </dl>
      {row.warnings.length > 0 && <div>
        <strong>写入器说明（{row.warnings.length.toLocaleString()}）</strong>
        <ul>{row.warnings.slice(0, 3).map((text, i) => <li key={i} className="break-words text-muted-foreground">{text}</li>)}</ul>
        {row.warnings.length > 3 && <p className="text-muted-foreground">仅显示前 3 条说明。</p>}
      </div>}
      <p className="break-all text-xs text-muted-foreground">文件摘要 {row.digest}</p>
    </section>
  }
  const origin = manifest.originMm
  const originLabel = origin ? `${manifest.centered ? '已重新居中' : '已保留'}. 导出原点位于源坐标：(${origin.join(', ')}) mm。` : '未写入原点。'
  return <section ref={sectionRef} aria-label="已准备的 3D 导出" className="flex min-w-0 flex-col gap-2 rounded-md border border-border px-3 py-2 text-sm">
    <h3 className="font-medium">审阅已准备的文件</h3>
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="secondary">{row.fileName}</Badge>
      <span>{formatBytes(row.byteLength)} · {(row.counts.triangles ?? 0).toLocaleString()} 个三角形</span>
    </div>
    <dl className="grid gap-1">
      <div><dt className="inline font-medium">范围 </dt><dd className="inline">{scopeName} · 保存的模型版本 {row.revision}</dd></div>
      <div><dt className="inline font-medium">保存的模型 ID </dt><dd className="inline break-all">{row.modelId}</dd></div>
      <div><dt className="inline font-medium">坐标 </dt><dd className="inline">{manifest.unit}，{manifest.upAxis.toUpperCase()}-up（右手系） · {SOURCE_FRAMES[manifest.sourceFrame]}。{originLabel}
        {row.target === 'stl' ? ' STL 不存储单位标签。' : ''}</dd></div>
      <div><dt className="inline font-medium">几何精度 </dt><dd className="inline">{manifest.detail}</dd></div>
    </dl>
    <div>
      <strong>已包含 {manifest.included.count.toLocaleString()} 个对象</strong>
      <MeshIds sample={manifest.included} />
    </div>
    {manifest.excluded.length > 0 ? <div>
      <strong>本范围内未写入</strong>
      <ul className="grid gap-1">
        {manifest.excluded.map((sample) => <li key={sample.reason}>
          {EXCLUSION_LABELS[sample.reason]}（{sample.count.toLocaleString()}）
          <MeshIds sample={sample} />
        </li>)}
      </ul>
    </div> : <p>本范围内未报告排除项。</p>}
    <div>
      <strong>本机导出引用的外部参考</strong>
      <p>链接的 IFC 模型和图纸底图并非保存模型中的几何。</p>
      <ul className="grid gap-1">
        <li>未写入的链接 IFC 参考：{references.ifcLinks.length.toLocaleString()}</li>
        <li>未写入的图纸底图：{references.drawingUnderlays.length.toLocaleString()}</li>
      </ul>
    </div>
    {row.warnings.length > 0 && <div>
      <strong>写入器说明（{row.warnings.length.toLocaleString()}）</strong>
      <ul>{row.warnings.slice(0, 3).map((text, i) => <li key={i} className="break-words text-muted-foreground">{text}</li>)}</ul>
      {row.warnings.length > 3 && <p className="text-muted-foreground">仅显示前 3 条说明。</p>}
    </div>}
    <p className="break-all text-xs text-muted-foreground">文件摘要 {row.digest}</p>
  </section>
}

export function Export3dDialog({
  model,
  isCurrentSavedModel,
  referenceIds = [],
  projectName,
  selectedIds = [],
  onClose,
}: {
  readonly model: ModelState
  readonly isCurrentSavedModel: () => boolean
  readonly referenceIds?: readonly string[]
  readonly projectName?: string
  readonly selectedIds?: readonly string[]
  readonly onClose: () => void
}) {
  const references = useMemo<ReferenceExclusions>(() => ({
    ifcLinks: [...new Set(referenceIds)].sort(),
    drawingUnderlays: allUnderlays(model.elements).filter((underlay) => !('deleted' in underlay && underlay.deleted)).map((underlay) => underlay.id).sort(),
  }), [model.elements, referenceIds])
  const levels = useMemo(
    () =>
      elementsOfKind(model.elements, 'level')
        .filter((l) => !('deleted' in l && l.deleted))
        .sort((a, b) => a.elevationMm - b.elevationMm),
    [model.elements],
  )
  const views = useMemo(
    () =>
      elementsOfKind(model.elements, 'view')
        .filter((v) => !('deleted' in v && v.deleted))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [model.elements],
  )
  const sheets = useMemo(
    () =>
      elementsOfKind(model.elements, 'sheet')
        .filter((s) => !('deleted' in s && s.deleted))
        .sort((a, b) => a.number.localeCompare(b.number)),
    [model.elements],
  )
  const hasSelection = selectedIds.length > 0
  const [format, setFormat] = useState<Export3dFormat>('glb')
  const [scopeChoice, setScopeChoice] = useState<ScopeChoice>(hasSelection ? 'selected' : 'model')
  const [detail, setDetail] = useState<Export3dDetail>('fine')
  const [unit, setUnit] = useState<Export3dUnit>('in')
  const [upAxis, setUpAxis] = useState<Export3dUpAxis>('y')
  const [cadVersion, setCadVersion] = useState<CadVersion>('AC1018')
  const [cadMode, setCadMode] = useState<CadMode>('3d')
  const [centerAtOrigin, setCenterAtOrigin] = useState<boolean>(hasSelection && selectedIds.length === 1)
  const [result, setResult] = useState<ExportReview | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const inputKey = JSON.stringify([model.modelId, model.revision, projectName, selectedIds, scopeChoice, format, detail, unit, upAxis, cadVersion, cadMode, centerAtOrigin, references])
  const context: ExportContext = { model, key: inputKey }
  const latest = useRef(context)
  latest.current = context
  const active = useRef<ExportContext | null>(null)
  const downloadable = useRef<Extract<ExportReview, { state: 'review' }> | null>(null)
  const reviewSection = useRef<HTMLElement | null>(null)
  const current = result && sameContext(result.context, context) ? result : null
  const preparing = current?.state === 'preparing'
  const ready = current?.state === 'review' && current.blob !== null
  const scopeProblem = scopeChoice === 'selected' && !hasSelection ? '当前选择为空。请选择其他导出范围。' :
    scopeChoice.startsWith('level:') && !levels.some((level) => `level:${level.id}` === scopeChoice) ? '该楼层已不可用。请选择其他导出范围。' :
    scopeChoice.startsWith('view:') && (!isCadFormat(format) || !views.some((v) => `view:${v.id}` === scopeChoice)) ? '请选择 DWG 或 DXF 格式（或其他范围）以导出 2D 视图。' :
    scopeChoice.startsWith('sheet:') && (!isCadFormat(format) || !sheets.some((s) => `sheet:${s.id}` === scopeChoice)) ? '请选择 DWG 或 DXF 格式（或其他范围）以导出图纸空间图纸。' : null
  useEffect(() => {
    const now = { model, key: inputKey }
    if (active.current && !sameContext(active.current, now)) active.current = null
    if (downloadable.current && !sameContext(downloadable.current.context, now)) downloadable.current = null
    setResult((old) => {
      if (!old || sameContext(old.context, now)) return old
      return old.state === 'review' || old.state === 'preparing' || old.state === 'outdated' ? { state: 'outdated', context: now } : null
    })
    setDownloadError(null)
  }, [model, inputKey])
  useEffect(() => () => { active.current = null; downloadable.current = null }, [])
  useEffect(() => {
    if (current?.state === 'review') reviewSection.current?.scrollIntoView?.({ block: 'nearest' })
  }, [current])

  const resetReview = () => {
    active.current = null
    downloadable.current = null
    setResult(null)
    setDownloadError(null)
  }
  const handleScopeChange = (next: ScopeChoice) => {
    resetReview()
    setScopeChoice(next)
    setCenterAtOrigin(next === 'selected' && selectedIds.length === 1)
  }

  const prepare = async () => {
    if (active.current || scopeProblem) return
    if (!isCurrentSavedModel()) {
      setResult({ state: 'outdated', context })
      return
    }
    const request = context
    active.current = request
    downloadable.current = null
    const isCurrent = () => active.current === request && sameContext(latest.current, request)
    const stillSaved = () => {
      if (isCurrentSavedModel()) return true
      if (isCurrent()) setResult({ state: 'outdated', context: request })
      return false
    }
    setResult({ state: 'preparing', context: request })
    setDownloadError(null)
    try {
      let scope: ExportScope
      let scopeName: string
      let stem = safeStem(projectName || model.modelId || 'building-model')
      if (scopeChoice === 'selected') {
        scope = { kind: 'elements', ids: selectedIds.map((id) => asElementId(id)) }
        scopeName = `选中的构件（${scope.ids.length.toLocaleString()}）`
        if (selectedIds.length === 1) {
          const el = model.elements[selectedIds[0]!]
          if (el && el.kind === 'part' && el.mark.trim()) stem = safeStem(el.mark)
          else if (el && el.kind === 'part_type' && el.definition.typeName.trim()) stem = safeStem(el.definition.typeName)
          else stem = safeStem(selectedIds[0]!)
        } else {
          stem = `${stem}-${selectedIds.length}-selected`
        }
      } else if (scopeChoice.startsWith('level:')) {
        const levelId = scopeChoice.slice('level:'.length)
        const level = levels.find((l) => l.id === levelId)
        scope = { kind: 'level', levelId: asElementId(levelId) }
        scopeName = `楼层：${level?.name ?? levelId} (${levelId})`
        stem = `${stem}-${safeStem(level?.name ?? levelId)}`
      } else if (scopeChoice.startsWith('view:')) {
        const viewId = scopeChoice.slice('view:'.length)
        const view = views.find((v) => v.id === viewId)
        scope = { kind: 'view', viewId: asElementId(viewId) }
        scopeName = `2D 视图：${view?.name ?? viewId}`
        stem = `${stem}-${safeStem(view?.name ?? viewId)}`
      } else if (scopeChoice.startsWith('sheet:')) {
        const sheetId = scopeChoice.slice('sheet:'.length)
        const sheet = sheets.find((s) => s.id === sheetId)
        scope = { kind: 'sheet', sheetId: asElementId(sheetId) }
        scopeName = `图纸：${sheet ? `${sheet.number} ${sheet.title}` : sheetId}`
        stem = `${stem}-${safeStem(sheet?.number ?? sheetId)}`
      } else {
        scope = { kind: 'model' }
        scopeName = '整个模型'
      }
      if (isCadFormat(format)) {
        await import('@permitzip/bim-cad')
      }
      await initPartGeometry()
      if (!isCurrent() || !stillSaved()) return
      const fileName = `${stem}.${format}`
      const { bytes, row } = exportTo(format, {
        model,
        project: { id: model.modelId || 'model', name: projectName || model.modelId || 'Building Model' },
        timeStamp: new Date().toISOString(),
        scope,
        fileName,
        options: {
          detail,
          centerAtOrigin,
          ...(format !== 'glb' ? { unit } : {}),
          ...(format === 'obj' ? { upAxis } : {}),
          ...(isCadFormat(format) ? { version: cadVersion, mode: cadMode } : {}),
        },
      })
      if (row.modelId !== model.modelId || row.revision !== model.revision || row.target !== format ||
          JSON.stringify(row.scope) !== JSON.stringify(scope) || row.byteLength !== bytes.byteLength) {
        throw new Error('准备的文件与已保存的模型及所选范围不匹配，未下载任何文件。')
      }
      const manifest = row.meshManifest ?? null
      if (!isCadFormat(format) && !manifest) throw new Error('写入器未返回审阅依据，未下载任何文件。')
      // Blob snapshots the bytes now. Confirmation only sends this one cached file, never runs the writer again.
      const hasContent = isCadFormat(format)
        ? bytes.byteLength > 0 && (row.counts.entities ?? 0) > 0
        : (manifest?.included.count ?? 0) > 0 && (row.counts.triangles ?? 0) > 0
      const blob = hasContent ? new Blob([new Uint8Array(bytes)], { type: row.mediaType }) : null
      if (isCurrent() && stillSaved()) {
        const review = { state: 'review', context: request, row, manifest, scopeName, references, blob } as const
        downloadable.current = blob ? review : null
        setResult(review)
      }
    } catch (err) {
      if (isCurrent()) {
        console.error('[Export3dDialog] 3D export failed', err)
        const message = err instanceof Error ? err.message : '3D 导出失败。'
        setResult({ state: 'failed', context: request, message })
        toast.error(message)
      }
    } finally {
      if (active.current === request) active.current = null
    }
  }

  const downloadPrepared = () => {
    if (current?.state !== 'review' || !current.blob || downloadable.current !== current || !sameContext(latest.current, current.context)) return
    downloadable.current = null
    if (!isCurrentSavedModel()) {
      setResult({ state: 'outdated', context })
      return
    }
    try {
      triggerDownload(current.blob, current.row.fileName)
      setResult({ state: 'downloaded', context: current.context, fileName: current.row.fileName })
      toast.success(`已开始下载 ${current.row.fileName}（${formatBytes(current.row.byteLength)}）。`)
    } catch (err) {
      if (sameContext(latest.current, current.context)) downloadable.current = current
      setDownloadError(err instanceof Error ? err.message : '下载失败，请重试已准备好的文件。')
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
        <DialogContent className="max-h-[85vh] grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Box className="size-4 text-muted-foreground" />
            导出 3D 模型 / AutoCAD DWG
          </DialogTitle>
          <DialogDescription>
            从已保存的版本 {model.revision} 导出。工作编辑与预览不包含在内。请选择整个模型、某个楼层、选中的对象，或某个 2D 视图/图纸。
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 min-w-0 grid-cols-1 gap-4 overflow-y-auto py-2">
          <div className="grid gap-2">
            <Label htmlFor="export-3d-format">格式</Label>
            <Select value={format} onValueChange={(v) => { resetReview(); const next = v as Export3dFormat; setFormat(next); if (!isCadFormat(next) && (scopeChoice.startsWith('view:') || scopeChoice.startsWith('sheet:'))) setScopeChoice('model') }}>
              <SelectTrigger id="export-3d-format" className="w-full min-w-0" data-testid="export-3d-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dwg">DWG — AutoCAD 二进制图纸（3D 模型、2D 平面/剖面或图纸）</SelectItem>
                <SelectItem value="dxf">DXF — AutoCAD 绘图交换格式（通用 CAD 互操作）</SelectItem>
                <SelectItem value="glb">GLB — glTF 2.0 二进制（SketchUp、Blender、Rhino、PBR 材质）</SelectItem>
                <SelectItem value="obj">OBJ — Wavefront OBJ（SketchUp、Rhino、自定义单位）</SelectItem>
                <SelectItem value="stl">STL — 二进制 STL（3D 打印、网格 CAD）</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="export-3d-scope">导出内容</Label>
            <Select value={scopeChoice} onValueChange={(v) => handleScopeChange(v as ScopeChoice)}>
              <SelectTrigger id="export-3d-scope" data-testid="export-3d-scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(hasSelection || scopeChoice === 'selected') && (
                  <SelectItem value="selected">
                    选中的构件（{selectedIds.length}）
                  </SelectItem>
                )}
                <SelectItem value="model">整个模型</SelectItem>
                {levels.map((l) => (
                  <SelectItem key={l.id} value={`level:${l.id}`}>
                    楼层：{l.name}
                  </SelectItem>
                ))}
                {isCadFormat(format) && views.map((v) => (
                  <SelectItem key={v.id} value={`view:${v.id}`}>
                    2D View: {v.name}
                  </SelectItem>
                ))}
                {isCadFormat(format) && sheets.map((s) => (
                  <SelectItem key={s.id} value={`sheet:${s.id}`}>
                    图纸：{s.number} — {s.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isCadFormat(format) && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="export-cad-version">AutoCAD 版本</Label>
                <Select value={cadVersion} onValueChange={(v) => { resetReview(); setCadVersion(v as CadVersion) }}>
                  <SelectTrigger id="export-cad-version" data-testid="export-cad-version">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="AC1018">AutoCAD 2004 (AC1018 · 兼容性最广)</SelectItem>
                    <SelectItem value="AC1032">AutoCAD 2018 (AC1032)</SelectItem>
                    <SelectItem value="AC1015">AutoCAD 2000 (AC1015)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {!scopeChoice.startsWith('view:') && !scopeChoice.startsWith('sheet:') && (
                <div className="grid gap-2">
                  <Label htmlFor="export-cad-mode">CAD 几何</Label>
                  <Select value={cadMode} onValueChange={(v) => { resetReview(); setCadMode(v as CadMode) }}>
                    <SelectTrigger id="export-cad-mode" data-testid="export-cad-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3d">3D 几何（AIA 专业图层）</SelectItem>
                      <SelectItem value="2d">2D 平面 XY 投影</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="export-3d-detail">几何精度</Label>
              <Select value={detail} onValueChange={(v) => { resetReview(); setDetail(v as Export3dDetail) }}>
                <SelectTrigger id="export-3d-detail" data-testid="export-3d-detail">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fine">精细（最高精度）</SelectItem>
                  <SelectItem value="medium">中等</SelectItem>
                  <SelectItem value="coarse">粗略（轻量）</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {format === 'glb' ? (
              <div className="grid gap-2">
                <Label>比例与轴向</Label>
                <div className="flex h-9 items-center rounded-md border border-input px-3 text-xs text-muted-foreground">
                  米，Y 轴向上（glTF 2.0 标准）
                </div>
              </div>
            ) : (
              <div className="grid gap-2">
                <Label htmlFor="export-3d-unit">单位</Label>
                <Select value={unit} onValueChange={(v) => { resetReview(); setUnit(v as Export3dUnit) }}>
                  <SelectTrigger id="export-3d-unit" data-testid="export-3d-unit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">英寸（in）</SelectItem>
                    <SelectItem value="ft">英尺（ft）</SelectItem>
                    <SelectItem value="mm">毫米（mm）</SelectItem>
                    <SelectItem value="m">米（m）</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {format === 'obj' && (
            <div className="grid gap-2">
              <Label htmlFor="export-3d-up">向上轴</Label>
              <Select value={upAxis} onValueChange={(v) => { resetReview(); setUpAxis(v as Export3dUpAxis) }}>
                <SelectTrigger id="export-3d-up">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="y">Y 轴向上（SketchUp、Blender、标准 OBJ）</SelectItem>
                  <SelectItem value="z">Z 轴向上（AutoCAD / Rhino CAD 坐标）</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex items-start gap-2.5 pt-1">
            <Checkbox
              id="export-3d-center"
              checked={centerAtOrigin}
              onCheckedChange={(checked) => { resetReview(); setCenterAtOrigin(checked === true) }}
            />
            <div className="grid gap-0.5 leading-snug">
              <Label htmlFor="export-3d-center" className="cursor-pointer font-normal">
                居中至原点 (0, 0, 0)，底面落在地面
              </Label>
              <p className="text-xs text-muted-foreground">
                在将单个设备导入 SketchUp 或其他模型时推荐使用。关闭可保留建筑坐标。
              </p>
            </div>
          </div>

          {(scopeProblem || downloadError || current?.state === 'failed' || (current?.state === 'review' && current.blob === null)) && (
            <Alert variant="destructive">
              <AlertTitle>导出失败</AlertTitle>
              <AlertDescription>{scopeProblem ?? downloadError ?? (current?.state === 'failed' ? current.message : NO_GEOMETRY)}</AlertDescription>
            </Alert>
          )}

          {current?.state === 'review' && <ArtifactReview row={current.row} manifest={current.manifest} scopeName={current.scopeName} references={current.references} sectionRef={reviewSection} />}
          {current?.state === 'outdated' && <p role="status" className="text-sm">模型或选择已更改，请重新准备导出预览。</p>}
          {current?.state === 'downloaded' && <p role="status" className="text-sm">已开始下载 {current.fileName}。</p>}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            关闭
          </Button>
          {ready ? <Button type="button" onClick={downloadPrepared} data-testid="export-3d-download">
            <Download className="mr-2 size-4" />确认并下载 {format.toUpperCase()}
          </Button> : <Button type="button" onClick={() => void prepare()} disabled={preparing || Boolean(scopeProblem)} data-testid="export-3d-prepare">
            {preparing ? (
              <>
                <Spinner className="mr-2 size-4" aria-hidden="true" />
                正在准备文件…
              </>
            ) : '准备导出预览'}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
