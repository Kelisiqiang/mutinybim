'use client'

import { useEffect, useState, type MouseEvent } from 'react'
import { isCalibrated, measureReferencePoints, referenceMeasurementStatus, REFERENCE_MEASUREMENT_MAX_POINTS, type DrawingUnderlay, type ReferenceMeasurementKind, type ReferenceMeasurementReview, type Vec2 } from '@permitzip/bim-kernel'
import { formatMeasure, PROFILE_METRIC_MM } from '@permitzip/bim-units'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Badge } from '../../ui/badge'
import { NativeSelect } from '@permitzip/bim-ui'
import { normalizedToSource } from '../../contracts/bim/underlays/formats'
import { newElementId } from '../placement'
import type { SubmitCommand } from '../views-sheets/types'
import { CalibrateUnderlayDialog } from './CalibrateUnderlayDialog'
import { readReferencePdf } from './reference-pdf'

export function ReferenceMeasurements({ projectId, underlay, submit, editBlocked }: {
  readonly projectId: string
  readonly underlay: DrawingUnderlay
  readonly submit: SubmitCommand
  readonly editBlocked: string | null
}) {
  const port = useEditorHost().data.underlays
  const { provider, ref, page: pageNo, format } = underlay.source
  const [page, setPage] = useState<(Awaited<ReturnType<typeof readReferencePdf>> & { href: string }) | null>(null)
  const [failure, setFailure] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<ReferenceMeasurementKind>('count')
  const [points, setPoints] = useState<readonly Vec2[]>([])
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [calibrating, setCalibrating] = useState(false)
  const [highlight, setHighlight] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [coordinates, setCoordinates] = useState({ x: '', y: '' })
  useEffect(() => {
    const controller = new AbortController()
    let href: string | undefined
    setPage(null)
    setPoints([])
    setFailure('')
    void readReferencePdf(port, projectId, { provider, ref, page: pageNo, format, name: '' }, controller.signal).then((value) => {
      if (controller.signal.aborted) return
      href = URL.createObjectURL(value.blob)
      setPage({ ...value, href })
    }, (err: unknown) => {
      if (!controller.signal.aborted) setFailure(err instanceof Error ? err.message : '无法核对该 PDF。')
    })
    return () => { controller.abort(); if (href) URL.revokeObjectURL(href) }
  }, [port, projectId, provider, ref, pageNo, format, reload])

  const calibrated = isCalibrated(underlay) ? underlay.calibration : null
  const ready = Boolean(page && calibrated && underlay.source.sourceDigest === page.digest)
  const pageSize = { x: page?.info.width ?? 0, y: page?.info.height ?? 0 }
  const value = measureReferencePoints(kind, points, pageSize, calibrated?.mmPerUnit ?? 0)
  const rows = underlay.referenceMeasurements ?? []
  const selected = rows.find((row) => row.id === highlight && row.source.sourceDigest === page?.digest && row.source.ref === ref && row.source.page === pageNo)
  const displayPoints = selected?.points ?? points
  const displayKind = selected?.kind ?? kind
  const canDraw = ready && !editBlocked && points.length < REFERENCE_MEASUREMENT_MAX_POINTS
  function addPoint(point: Vec2) {
    if (!canDraw || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.y < 0 || point.x > pageSize.x || point.y > pageSize.y) return
    setHighlight(null)
    setPoints((ps) => [...ps, point])
  }
  function pick(event: MouseEvent<HTMLImageElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width > 0 && box.height > 0) addPoint(normalizedToSource({ x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }, pageSize.x, pageSize.y))
  }
  async function checkCurrent(): Promise<string | null> {
    setError(null)
    if (!page) return null
    setVerifying(true)
    try {
      const current = await readReferencePdf(port, projectId, underlay.source, new AbortController().signal)
      if (current.digest !== page.digest || current.info.width !== pageSize.x || current.info.height !== pageSize.y) {
        setError('打开期间 PDF 页面发生了变化。请核对其替换版本后重新绘制。')
        setReload((n) => n + 1)
        return null
      }
      return current.digest
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法核对该 PDF。')
      return null
    } finally { setVerifying(false) }
  }
  async function pinPage() {
    const digest = await checkCurrent()
    if (digest === null || !page) return
    setError(submit({ type: 'replace_reference_pdf', underlayId: underlay.id, source: { format: 'pdf', provider, ref, page: page.info.page, name: underlay.source.name, sourceDigest: digest } }, '固定 PDF 参考测量'))
  }
  async function record() {
    if (!ready || !calibrated || typeof value === 'string') return
    const digest = await checkCurrent()
    if (digest === null) return
    const refused = submit({ type: 'record_reference_measurement', underlayId: underlay.id, measurementId: newElementId('measurement'), label, kind, expectedDigest: digest, expectedMmPerUnit: calibrated.mmPerUnit, pageSize, points: [...points] }, '记录 PDF 测量')
    setError(refused)
    if (!refused) { setPoints([]); setLabel('') }
  }
  async function review(measurementId: string, review: ReferenceMeasurementReview) {
    const digest = review === 'accepted' ? await checkCurrent() : null
    if (review === 'accepted' && !digest) return
    const refused = submit({ type: 'review_reference_measurement', underlayId: underlay.id, measurementId, review, ...(digest ? { observedDigest: digest } : {}), note }, '复核 PDF 测量')
    setError(refused)
    if (!refused) setNote('')
  }

  return (
    <section aria-label="PDF 参考测量" className="flex flex-col gap-3">
      {editBlocked && <p className="text-sm text-muted-foreground">{editBlocked}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {failure ? <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-sm">{failure}</p><Button size="sm" variant="outline" onClick={() => setReload((n) => n + 1)}>重试页面</Button></div> : null}
      {!page && !failure ? <p role="status" className="text-sm">正在核对页面…</p> : null}
      {page ? <>
        <p className="text-xs text-muted-foreground">{underlay.source.name} · 第 {page.info.page} 页 · {page.digest.startsWith('preview-') ? '预览字节已核对' : '由宿主识别的 PDF 字节'}</p>
        {underlay.source.sourceDigest !== page.digest ? <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">{underlay.source.sourceDigest ? '此页面与保存的参考不一致。旧测量将失效。' : '在取测量之前请先固定此页面。'}</p>
          <Button size="sm" variant="outline" onClick={() => void pinPage()} disabled={Boolean(editBlocked) || verifying || underlay.locked}>采用当前页面并重置比例</Button>
        </div> : !calibrated ? <Button size="sm" variant="outline" className="self-start" onClick={() => setCalibrating(true)} disabled={Boolean(editBlocked) || underlay.locked}>设置比例</Button> : null}
        <div className="max-h-[45vh] overflow-auto rounded-md border">
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- exact verified page bytes */}
            <img className={`block w-full select-none ${canDraw ? 'cursor-crosshair' : ''}`} src={page.href} alt={`${underlay.source.name} 第 ${page.info.page} 页`} onClick={pick} draggable={false} />
            <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${pageSize.x} ${pageSize.y}`} preserveAspectRatio="none">
              {displayKind === 'area' && displayPoints.length >= 3
                ? <polygon points={displayPoints.map((p) => `${p.x},${pageSize.y - p.y}`).join(' ')} fill="none" stroke="var(--mutiny-selection)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                : displayKind !== 'count' && <polyline points={displayPoints.map((p) => `${p.x},${pageSize.y - p.y}`).join(' ')} fill="none" stroke="var(--mutiny-selection)" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
              {displayPoints.map((p, i) => <circle key={i} cx={p.x} cy={pageSize.y - p.y} r={Math.max(pageSize.x, pageSize.y) / 160} fill="var(--mutiny-selection)" />)}
            </svg>
          </div>
        </div>
        {ready && !editBlocked ? <>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect aria-label="测量类型" value={kind} onChange={(event) => { setKind(event.target.value as ReferenceMeasurementKind); setPoints([]); setHighlight(null) }}>
              <option value="count">数量</option><option value="length">长度</option><option value="area">面积</option>
            </NativeSelect>
            <Input aria-label="测量名称" className="w-44" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="测量名称" />
            <Button size="sm" variant="outline" onClick={() => { setPoints((ps) => ps.slice(0, -1)); setHighlight(null) }} disabled={points.length === 0 || verifying}>撤销点</Button>
            <Button size="sm" onClick={() => void record()} disabled={!label.trim() || typeof value === 'string' || verifying}>记录待复核</Button>
            <span className="text-xs text-muted-foreground" role="status">{typeof value === 'string' ? value : formatMeasure(value, PROFILE_METRIC_MM)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="页面 x（点）" type="number" placeholder="页面 x" className="w-24" value={coordinates.x} onChange={(e) => setCoordinates((c) => ({ ...c, x: e.target.value }))} />
            <Input aria-label="页面 y（自下而上的点）" type="number" placeholder="页面 y" className="w-24" value={coordinates.y} onChange={(e) => setCoordinates((c) => ({ ...c, y: e.target.value }))} />
            <Button size="sm" variant="outline" disabled={!canDraw || !coordinates.x || !coordinates.y} onClick={() => addPoint({ x: Number(coordinates.x), y: Number(coordinates.y) })}>添加页面点</Button>
            <span className="text-xs text-muted-foreground">PDF 点坐标自左下角起</span>
          </div>
        </> : null}
      </> : null}
      {rows.length > 0 && !editBlocked ? <Input aria-label="复核原因" placeholder="接受或忽略的原因" value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} /> : null}
      <ul className="space-y-1">
        {rows.map((row) => {
          const status = referenceMeasurementStatus(underlay, row, page?.digest)
          return <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span>{row.label} · {formatMeasure(row.quantity, PROFILE_METRIC_MM)}</span><Badge variant="secondary">{status}</Badge>
            {row.source.sourceDigest === page?.digest && row.source.ref === ref && row.source.page === pageNo ? <Button variant="link" size="sm" onClick={() => setHighlight(row.id)}>在页面上显示</Button> : null}
            {!editBlocked && status === 'pending' ? <Button variant="outline" size="sm" onClick={() => void review(row.id, 'accepted')} disabled={!ready || !note.trim() || verifying}>接受</Button> : null}
            {!editBlocked && status !== 'omitted' ? <Button variant="ghost" size="sm" onClick={() => void review(row.id, 'omitted')} disabled={!note.trim() || verifying}>忽略</Button> : null}
            {!editBlocked && status === 'omitted' ? <Button variant="ghost" size="sm" onClick={() => void review(row.id, 'pending')} disabled={!note.trim() || verifying}>重新打开</Button> : null}
            <span className="basis-full text-xs text-muted-foreground">{row.source.name} · 第 {row.source.page} 页{row.reviewNote ? ` · ${row.reviewNote}` : ''}</span>
          </li>
        })}
      </ul>
      {calibrating && page && <CalibrateUnderlayDialog open onOpenChange={setCalibrating} projectId={projectId} underlay={underlay} modelAt={underlay.calibration?.modelOrigin ?? { x: 0, y: 0 }} submit={submit} verifiedPage={{ value: { ...page.info, imageUrl: page.href }, digest: page.digest }} />}
    </section>
  )
}
