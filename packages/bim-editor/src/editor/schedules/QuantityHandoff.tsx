'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { elementsOfKind, freezeQuantityHandoff, quantityHandoff, type HandoffScopeItem, type ModelState } from '@permitzip/bim-kernel'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { Button } from '../../ui/button'
import { Badge } from '../../ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Input } from '../../ui/input'
import { NativeSelect } from '@permitzip/bim-ui'
import type { SubmitCommand } from '../views-sheets/types'
import { ReferenceMeasurements } from '../spaces/ReferenceMeasurements'
import { observeReferencePdfs } from '../spaces/reference-pdf'

type Props = {
  readonly model: ModelState
  readonly projectId: string
  readonly submit: SubmitCommand
  readonly editBlocked: string | null
}

export function QuantityHandoffButton(props: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>工程量交接</Button>
    {open && <QuantityHandoffDialog {...props} onClose={() => setOpen(false)} />}
  </>
}

function QuantityHandoffDialog({ model, projectId, submit, editBlocked, onClose }: Props & { readonly onClose: () => void }) {
  const host = useEditorHost()
  const underlays = useMemo(() => elementsOfKind(model.elements, 'drawing_underlay').filter((u) => u.source.format === 'pdf'), [model.elements])
  const [tab, setTab] = useState<'handoff' | 'reference'>('handoff')
  const [underlayId, setUnderlayId] = useState('')
  const [scope, setScope] = useState<readonly HandoffScopeItem[]>([])
  const [checked, setChecked] = useState<{ readonly underlays: typeof underlays; readonly digests: ReadonlyMap<string, string> } | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [notice, setNotice] = useState('')
  const [label, setLabel] = useState('')
  const [modelKey, setModelKey] = useState('')
  const [referenceKey, setReferenceKey] = useState('')
  const [tolerance, setTolerance] = useState('')
  const active = useRef<AbortController | null>(null)
  const latest = useRef(model)
  latest.current = model
  const port = host.data.underlays
  const report = useMemo(() => quantityHandoff(model, { scope, observedDigests: checked?.underlays === underlays ? checked.digests : undefined }), [checked, model, scope, underlays])
  const checking = checked?.underlays !== underlays
  const selected = underlays.find((u) => u.id === underlayId) ?? underlays[0]
  useEffect(() => {
    const controller = new AbortController()
    void observeReferencePdfs(port, projectId, underlays, controller.signal).then((digests) => {
      if (!controller.signal.aborted) setChecked({ digests, underlays })
    })
    return () => { controller.abort(); active.current?.abort() }
  }, [port, projectId, underlays])

  function addScope() {
    if (!label.trim() || scope.length === 100) return
    const pdf = report.pdfMeasurements.find((r) => referenceValue(r) === referenceKey)
    setScope([...scope, {
      label: label.trim(),
      ...(modelKey ? { modelKey: decodeURIComponent(modelKey) } : {}),
      ...(pdf ? { reference: { underlayId: pdf.underlayId, measurementId: pdf.id } } : {}),
      ...(tolerance && Number.isFinite(Number(tolerance)) && Number(tolerance) >= 0 ? { tolerance: Number(tolerance) } : {}),
    }])
    setLabel('')
    setModelKey('')
    setReferenceKey('')
    setTolerance('')
  }

  async function download() {
    const controller = new AbortController()
    active.current = controller
    setDownloading(true)
    setNotice('')
    try {
      const observedDigests = await observeReferencePdfs(port, projectId, underlays, controller.signal)
      if (latest.current !== model) {
        setNotice('检查期间模型已发生变化。请在下载前查看当前快照。')
        return
      }
      if (controller.signal.aborted) return
      const fresh = freezeQuantityHandoff(quantityHandoff(model, { scope, observedDigests }))
      if (fresh !== freezeQuantityHandoff(report)) {
        setChecked({ digests: observedDigests, underlays })
        setNotice('有数据源发生变化或无法核验。请查看新的状态后重新下载。')
        return
      }
      const url = URL.createObjectURL(new Blob([fresh], { type: 'application/json' }))
      try {
        const link = document.createElement('a')
        link.href = url
        link.download = `quantity-handoff-r${model.revision}.json`
        link.click()
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (err) {
      console.error('[quantity handoff] export failed', err)
      setNotice('工程量交接文件未能下载。')
    } finally { setDownloading(false) }
  }

  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>工程量交接</DialogTitle>
        <DialogDescription>请分别核对工作模型与追溯 PDF 证据。下载内容冻结您所见的内容（包括未保存的编辑）。它不是正式发布记录，不含任何费率或价格。</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === 'handoff' ? 'default' : 'outline'} aria-pressed={tab === 'handoff'} onClick={() => setTab('handoff')}>预检与导出</Button>
        <Button size="sm" variant={tab === 'reference' ? 'default' : 'outline'} aria-pressed={tab === 'reference'} onClick={() => setTab('reference')}>PDF 测量值</Button>
      </div>
      <div className="max-h-[65vh] space-y-3 overflow-y-auto p-1">
        {tab === 'reference' ? selected ? <>
          <NativeSelect aria-label="参考 PDF 页面" value={selected.id} onChange={(e) => setUnderlayId(e.target.value)}>
            {underlays.map((u) => <option key={u.id} value={u.id}>{u.source.name} · 第 {u.source.page} 页</option>)}
          </NativeSelect>
          <ReferenceMeasurements key={selected.id} projectId={projectId} underlay={selected} submit={submit} editBlocked={editBlocked} />
        </> : <p className="text-sm">暂无 PDF 底图。请在平面图的空间面板中添加 PDF 页面。</p> : <>
          <p className="text-sm">{report.modelQuantities.length} 行模型工程量 · 版本 {report.capture.revision} 及任何工作编辑。</p>
          <div className="flex flex-wrap gap-1">
            {Object.entries(report.referenceCounts).map(([status, count]) => <Badge key={status} variant="secondary">{count} 个 PDF {status}</Badge>)}
          </div>
          <p className="text-sm text-muted-foreground">PDF 测量值从不计入模型总计。待处理、过期、省略和未核验的行仅作为证据包含在内。</p>
          <h3 className="font-medium">待核对的范围</h3>
          <p className="text-sm text-muted-foreground">
            {report.scopeDeclared ? '结果仅适用于下方所列范围。' : '未声明范围。该快照无法证明所有内容均已测量。'} 请输入预期项目并选择其证据。两项均留空则标记为缺失范围。要将 PDF 测量值与模型行对比，请同时选择两者。
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="预期工程量" placeholder="预期工程量" className="w-48" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />
            <NativeSelect aria-label="模型工程量" className="max-w-60" value={modelKey} onChange={(e) => setModelKey(e.target.value)}>
              <option value="">无模型行</option>
              {report.modelQuantities.map((r) => <option key={r.key} value={encodeURIComponent(r.key)}>{[r.label, r.measure, r.size, r.stageId, r.typeId].filter(Boolean).join(' · ')} · {r.value} {r.unit}</option>)}
            </NativeSelect>
            <NativeSelect aria-label="PDF 测量值" className="max-w-60" value={referenceKey} onChange={(e) => setReferenceKey(e.target.value)}>
              <option value="">无 PDF 测量值</option>
              {report.pdfMeasurements.map((r) => <option key={referenceValue(r)} value={referenceValue(r)}>{r.label} · {r.value} {r.unit} · {r.status}</option>)}
            </NativeSelect>
            {modelKey && referenceKey && <Input type="number" min={0} step="any" aria-label="容差（模型行单位）" placeholder="容差（0）" className="w-36" value={tolerance} onChange={(e) => setTolerance(e.target.value)} />}
            <Button size="sm" variant="outline" disabled={!label.trim() || scope.length === 100 || downloading} onClick={addScope}>添加范围项</Button>
          </div>
          <ul className="space-y-1">
            {report.scope.map((row, i) => <li key={i} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"><span>{row.label}</span><Badge variant="secondary">{row.status}</Badge>{row.variance !== undefined ? <span>差异 {row.variance} {row.unit}</span> : null}<Button size="sm" variant="ghost" aria-label={`移除 ${row.label}`} onClick={() => setScope(scope.filter((_, n) => i !== n))} disabled={downloading}>移除</Button></li>)}
          </ul>
          {notice && <p role="status" className="text-sm">{notice}</p>}
          <Button size="sm" onClick={() => void download()} disabled={checking || downloading}>{checking || downloading ? '正在核验 PDF 数据源…' : '下载工程量快照（JSON）'}</Button>
        </>}
      </div>
    </DialogContent>
  </Dialog>
}

function referenceValue(row: { readonly underlayId: string; readonly id: string }): string {
  return JSON.stringify([row.underlayId, row.id])
}
