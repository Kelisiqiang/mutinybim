'use client'

import { useMemo, useState } from 'react'
import { BrickWall, ChevronDown, Combine, Flame, Layers, Lock, LockOpen, PencilRuler, Plus, Rows3, ScanSearch, SquareSplitHorizontal, SquareDashed, Trash2, X, Zap } from 'lucide-react'
import { allUnderlays, checkUnderlayAlignment, childrenOf, elementsOfKind, isCalibrated, resolveUnderlayFrame, underlayHostLevelId, unitSystemOf, zonePurposeWords, type Command, type ElementId, type ModelState, type UnderlayAlignmentReport, type UnderlayColorMode, type UnderlayDisplayMode, type ZonePurpose } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../ui/alert-dialog'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../ui/select'
import { Skeleton } from '../../ui/skeleton'
import { Slider } from '../../ui/slider'
import { Switch } from '../../ui/switch'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { newElementId } from '../placement'
import { MakeCeilingFromHeightButton } from '../ceilings/MakeCeilingFromHeightButton'
import { SpaceLoadsDialog } from './SpaceLoadsDialog'
import { SpaceLinkedEnvelope } from './SpaceLinkedEnvelope'
import { LinkedCopiesReview } from './LinkedCopiesReview'
import { CodeZonesList } from './CodeZonesList'
import { UnderlaySourceCheck } from './UnderlaySourceCheck'
import { OpenRoomsAlert } from './OpenRoomsAlert'
import { ProposedRoomsReview } from './ProposedRoomsReview'
import { FireAreasReview } from './FireAreasReview'
import type { FireAreaControls } from './use-fire-areas'
import { SpaceBoundaryProperties } from './SpaceBoundaryProperties'
import type { ProposeControls } from './use-spaces-tool'
import { useWindowedRows, windowBoxStyle, windowSlice } from '../use-windowed-rows'
import { figuresLine, formatLoadAmount, LOAD_QUANTITIES, scopeFigures, type LoadScope } from './space-loads'
import { formatFt2, nextSpaceNumber, setUseCommand, SPACE_USES, spaceRows, spaceUsesIn, zoneFitHeading, zoneRows, zoneServers, type SpaceLoadsReader, type SpaceRow } from './space-rows'

const NO_USE = '__none__'
const NOBODY = '__nobody__'
const PURPOSES: ReadonlyArray<{ readonly value: ZonePurpose; readonly label: string }> = [
  { value: 'thermal', label: '热工（HVAC）' },
  { value: 'ventilation', label: '通风' },
  { value: 'electrical_load_region', label: '电气负荷区' },
  { value: 'lighting_control', label: '照明控制' },
  { value: 'fire_area', label: '防火分区' },
  { value: 'drainage_catchment', label: '排水汇水区' },
]
/** Purposes a zone can have but the "Make zone" picker doesn't offer (code zones come from equipment). */
const OTHER_PURPOSE_LABELS: Readonly<Partial<Record<ZonePurpose, string>>> = { code_clearance: '规范净距区' }

interface Props {
  /** Null while the model is loading. */
  readonly model: ModelState | null
  readonly error?: string | null
  readonly onRetry?: () => void
  /** The plan the person is on; spaces drawn and drawings added go on its level. */
  readonly levelId: ElementId | null
  readonly levelName: string | null
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: (command: Command, undoLabel: string) => string | null
  /** The Draw space tool is on (its button shows Stop). */
  readonly drawing: boolean
  readonly onDrawSpace: () => void
  readonly onRedrawSpace: (spaceId: ElementId) => void
  readonly onStopDrawing: () => void
  readonly onAddUnderlay: () => void
  readonly onCalibrate: (underlayId: ElementId) => void
  readonly onSelectSpace?: (spaceId: ElementId) => void
  /** Room from walls on the plan (use-spaces-tool). Absent: not offered. */
  readonly onRoomFromWalls?: () => void
  /** Separation line on the plan, then Split space. Absent: not offered. */
  readonly onSeparationLine?: () => void
  /** Select model elements (a room's wall, a room that opened); absent: rows only select spaces. */
  readonly onSelectElements?: (ids: readonly ElementId[]) => void
  /** Undo the last edit (offered on a room that opened). */
  readonly onUndo?: () => void
  /** Allocated vs actual per space from the loads layer, when it is mounted. */
  readonly loads?: SpaceLoadsReader
  /** "Propose rooms from this drawing" (use-spaces-tool). Absent: the action isn't offered. */
  readonly propose?: ProposeControls
  /** "Fire areas from rated walls" (use-spaces-tool). Absent: the action isn't offered. */
  readonly fireAreas?: FireAreaControls
  readonly onClose: () => void
  /** The project the model belongs to (add-ons' sections of a space's Loads read its tables). */
  readonly projectId?: string | null
}

/** The loads layer's figures for a row, when the engine has none of its own to say (estimate vs devices, never "allocated"). */
function loadText(row: SpaceRow): string | null {
  if (!row.loads) return null
  const parts = LOAD_QUANTITIES.flatMap((q) => {
    const a = row.loads?.allocated[q.key] ?? 0
    const b = row.loads?.actual[q.key] ?? 0
    return a === 0 && b === 0 ? [] : [`${q.label}: 估算 ${formatLoadAmount(q.key, a)}，已放置设备 ${formatLoadAmount(q.key, b)}`]
  })
  return parts.length > 0 ? parts.join(' · ') : null
}

/**
 * Building Model › Spaces (F3): the engineers' own spaces, drawn over the
 * architect's PDF or made from rooms, with use, area (from the outline) and
 * occupants; zones made from selected spaces and assigned to equipment; the
 * drawings placed under the current level with their scale state.
 */
/** Estimated height of one spaces table row (inputs and a select), px. */
const SPACE_ROW_PX = 45

export function SpacesPanel(props: Props) {
  const { model, error, onRetry, levelId, levelName, canEdit, blockedReason, submit, drawing, onDrawSpace, onRedrawSpace, onStopDrawing, onAddUnderlay, onCalibrate, onSelectSpace, onRoomFromWalls, onSeparationLine, onSelectElements, onUndo, loads, propose, fireAreas, onClose } = props
  const [detailFor, setDetailFor] = useState<ElementId | null>(null)
  const rows = useMemo(() => (model ? spaceRows(model, loads) : []), [model, loads])
  const windowRows = useWindowedRows(rows.length, SPACE_ROW_PX)
  const zones = useMemo(() => (model ? zoneRows(model) : []), [model])
  const modelId = model?.modelId
  const settings = model?.settings
  const uses = useMemo(() => (modelId && settings ? spaceUsesIn({ modelId, settings }) : SPACE_USES), [modelId, settings])
  const serversByPurpose = useMemo(() => {
    const out = new Map<ZonePurpose, ReturnType<typeof zoneServers>>()
    if (model) for (const { zone } of zones) if (!out.has(zone.purpose)) out.set(zone.purpose, zoneServers(model, zone.purpose))
    return out
  }, [model, zones])
  const figuresByScope = useMemo(() => {
    const out = new Map<ElementId, string>()
    if (!model) return out
    for (const r of rows) {
      const f = scopeFigures(model, { kind: 'space', id: r.id })
      if (f) out.set(r.id, figuresLine(f))
    }
    for (const { zone } of zones) {
      const f = scopeFigures(model, { kind: 'zone', id: zone.id })
      if (f) out.set(zone.id, figuresLine(f))
    }
    return out
  }, [model, rows, zones])
  const [loadsFor, setLoadsFor] = useState<LoadScope | null>(null)
  const underlays = useMemo(
    () =>
      model
        ? allUnderlays(model.elements).filter((u) => u.vectors !== undefined || (levelId !== null && underlayHostLevelId(u) === levelId))
        : [],
    [model, levelId],
  )
  const [alignmentById, setAlignmentById] = useState<Record<string, UnderlayAlignmentReport>>({})
  const roomCount = useMemo(() => (model ? elementsOfKind(model.elements, 'room').length : 0), [model])
  const [selected, setSelected] = useState<ReadonlySet<ElementId>>(new Set())
  const [zoneName, setZoneName] = useState('')
  const [zonePurpose, setZonePurpose] = useState<ZonePurpose>('thermal')
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null)
  const [confirm, setConfirm] = useState<{ title: string; body: string; command: Command; label: string; action?: string } | null>(null)

  const send = (command: Command, label: string): boolean => {
    const refused = submit(command, label)
    setNotice(refused ? { tone: 'error', text: refused } : null)
    return refused === null
  }

  const editReason = canEdit ? null : blockedReason
  const drawReason = editReason ?? (levelId ? null : '请先打开一张楼层平面图，在相应楼层上绘制空间。')
  const fromRoomsReason = editReason ?? (roomCount === 0 ? '此模型没有房间。请改为在图纸上描绘空间。' : null)

  const addRow = () => {
    if (!model) return
    const number = nextSpaceNumber(model, levelId)
    send({ type: 'create_space', spaces: [{ spaceId: newElementId('space'), number, name: `空间 ${number}`, ...(levelId ? { levelId } : {}) }] }, '添加空间')
  }
  const makeFromRooms = () => {
    if (send({ type: 'make_spaces_from_rooms', ...(levelId ? { levelId } : {}) }, '由房间生成空间')) setNotice({ tone: 'info', text: `已由房间生成空间${levelName ? `（${levelName}）` : ''}。` })
  }
  const makeZone = () => {
    const name = zoneName.trim() || `分区 ${zones.length + 1}`
    if (send({ type: 'create_zone', zoneId: newElementId('zone'), name, purpose: zonePurpose, spaceIds: [...selected] }, 'Make zone')) {
      setSelected(new Set())
      setZoneName('')
    }
  }

  const header = (
    <header className="flex items-center gap-2">
      <h2 className="text-sm font-semibold">空间{model && !error ? `：${rows.length}` : ''}</h2>
      <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="关闭空间" onClick={onClose}>
        <X />
      </Button>
    </header>
  )

  if (error)
    return (
      <section className="flex min-h-0 flex-col gap-3" aria-label="空间" data-testid="spaces-panel">
        {header}
        <Alert variant="destructive" data-testid="spaces-error">
          <AlertTitle>空间加载失败</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>{error}</span>
            {onRetry ? (
              <Button size="sm" variant="outline" onClick={onRetry}>
                重试
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      </section>
    )
  if (!model)
    return (
      <section className="flex min-h-0 flex-col gap-3" aria-label="空间" data-testid="spaces-panel" aria-busy="true">
        {header}
        <span className="sr-only">正在加载空间</span>
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </section>
    )

  return (
    <section className="flex min-h-0 flex-col gap-3" aria-label="空间" data-testid="spaces-panel">
      {header}
      <div className="flex flex-wrap gap-2">
        {drawing ? (
          <Button size="sm" variant="secondary" onClick={onStopDrawing} data-testid="spaces-stop-drawing">
            停止绘制 (Esc)
          </Button>
        ) : (
          <Button size="sm" onClick={onDrawSpace} disabled={drawReason !== null} title={drawReason ?? '点击平面图上空间的各个角点'} data-testid="spaces-draw">
            <PencilRuler data-icon="inline-start" />
            绘制空间
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onAddUnderlay} disabled={drawReason !== null} title={drawReason ?? '在此平面图下放置建筑师的 PDF 或图片以便描图'} data-testid="spaces-add-underlay">
          <Layers data-icon="inline-start" />
          添加图纸
        </Button>
        <Button size="sm" variant="outline" onClick={makeFromRooms} disabled={fromRoomsReason !== null} title={fromRoomsReason ?? '每个房间生成一个空间，随房间移动'} data-testid="spaces-from-rooms">
          <SquareDashed data-icon="inline-start" />
          由房间生成
        </Button>
        {onRoomFromWalls || onSeparationLine || propose || fireAreas ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" disabled={editReason !== null || drawing} title={editReason ?? (drawing ? '请先停止绘制。' : '由本平面图上的墙体生成、查找和分割房间，并查找防火分区')} data-testid="spaces-walls-menu">
                <BrickWall data-icon="inline-start" />
                由墙体生成房间
                <ChevronDown data-icon="inline-end" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuGroup>
                {onRoomFromWalls ? (
                  <DropdownMenuItem disabled={drawReason !== null} title={drawReason ?? undefined} onSelect={onRoomFromWalls} data-testid="spaces-room-from-walls">
                    <BrickWall />
                    由墙体生成房间
                    <span className="ml-auto text-xs text-muted-foreground">悬停后点击内部</span>
                  </DropdownMenuItem>
                ) : null}
                {propose ? (
                  <DropdownMenuItem disabled={propose.wallsReason !== null || propose.state.kind === 'review'} title={propose.wallsReason ?? (propose.state.kind === 'review' ? 'Finish the review open below first.' : undefined)} onSelect={propose.startFromWalls} data-testid="spaces-find-from-walls">
                    <ScanSearch />
                    由墙体查找房间
                    <span className="ml-auto text-xs text-muted-foreground">逐个复核</span>
                  </DropdownMenuItem>
                ) : null}
                {propose?.linkedWalls.shown ? (
                  <DropdownMenuCheckboxItem
                    checked={propose.linkedWalls.on}
                    onCheckedChange={propose.linkedWalls.toggle}
                    onSelect={(e) => e.preventDefault()}
                    title={propose.linkedWalls.note ?? "由墙体查找房间时也使用关联模型的墙体作为房间边界"}
                    data-testid="spaces-use-linked-walls"
                  >
                    使用关联模型的墙体
                    {propose.linkedWalls.note ? <span className="ml-auto text-xs text-muted-foreground">{propose.linkedWalls.note.startsWith('Still') ? '加载中…' : '不可用'}</span> : null}
                  </DropdownMenuCheckboxItem>
                ) : null}
                {fireAreas ? (
                  <DropdownMenuItem
                    disabled={fireAreas.reason !== null || fireAreas.state.kind !== 'idle'}
                    title={fireAreas.reason ?? (fireAreas.state.kind !== 'idle' ? '请先完成下方打开的防火分区复核。' : '查找本层由防火等级墙封闭的分区；每个分区作为防火分区接受')}
                    onSelect={fireAreas.start}
                    data-testid="spaces-fire-areas"
                  >
                    <Flame />
                    由防火等级墙生成防火分区
                    <span className="ml-auto text-xs text-muted-foreground">逐个接受</span>
                  </DropdownMenuItem>
                ) : null}
                {onSeparationLine ? (
                  <DropdownMenuItem disabled={drawReason !== null} title={drawReason ?? undefined} onSelect={onSeparationLine} data-testid="spaces-split">
                    <SquareSplitHorizontal />
                    分割空间
                    <span className="ml-auto text-xs text-muted-foreground">墙连墙画线</span>
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {propose ? (
          <Button
            size="sm"
            variant="outline"
            onClick={propose.start}
            disabled={(editReason ?? propose.reason) !== null || propose.state.kind === 'loading' || propose.state.kind === 'review'}
            title={editReason ?? propose.reason ?? '查找本平面图下方图纸上的封闭房间；在保存前你可接受或拒绝每个房间'}
            data-testid="spaces-propose-rooms"
          >
            <ScanSearch data-icon="inline-start" />
            由本图纸建议房间
          </Button>
        ) : null}
      </div>
      {propose ? <ProposedRoomsReview propose={propose} editReason={editReason} /> : null}
      {fireAreas ? <FireAreasReview fire={fireAreas} editReason={editReason} levelName={levelName} /> : null}
      {editReason ? <p className="text-xs text-muted-foreground">{editReason}</p> : null}

      <OpenRoomsAlert model={model} onSelect={onSelectElements} onUndo={onUndo} />

      {notice ? (
        <Alert variant={notice.tone === 'error' ? 'destructive' : 'default'} data-testid="spaces-notice">
          <AlertDescription>{notice.text}</AlertDescription>
        </Alert>
      ) : null}

      {underlays.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="spaces-underlays">
          <h3 className="text-xs font-medium text-muted-foreground">关联 CAD 与 PDF 图纸（{underlays.length}）</h3>
          <p className="text-xs text-muted-foreground" data-testid="spaces-underlay-where">矢量 CAD（DWG/DXF）与按比例 PDF 底图在其宿主 3D 平面中渲染于三维、平面图和剖面图。</p>
          {underlays.map((u) => {
            const calibrated = isCalibrated(u)
            const frame = model ? resolveUnderlayFrame(model.elements, u) : null
            const hiddenSet = new Set(u.hiddenLayers ?? [])
            const alignReport = alignmentById[u.id] ?? null
            return (
              <div key={u.id} className="flex flex-col gap-2 rounded border p-2" data-testid="spaces-underlay" data-underlay={u.id} data-calibrated={calibrated}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{u.source.name}{u.source.page ? `, p.${u.source.page}` : ''}</span>
                  <Badge variant="outline" className="text-[10px] uppercase">{u.source.format}</Badge>
                  {frame && <Badge variant="secondary" className="text-[10px]">{frame.hostLabel}</Badge>}
                  {calibrated ? <Badge variant="secondary" className="text-[10px]">已标定</Badge> : <Badge variant="destructive" className="text-[10px]">未标定</Badge>}
                  {u.vectors && model ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="ml-auto h-7 text-xs"
                      onClick={() => setAlignmentById((prev) => ({ ...prev, [u.id]: checkUnderlayAlignment(model, u.id) }))}
                      data-testid="underlay-check-alignment"
                    >
                      检查对齐
                    </Button>
                  ) : (
                    <Button size="sm" variant={calibrated ? 'ghost' : 'default'} className="ml-auto" onClick={() => onCalibrate(u.id)} disabled={editReason !== null || u.locked === true} title={u.locked ? '解锁后才能修改其比例。' : editReason ?? undefined} data-testid="spaces-calibrate">
                      {calibrated ? '重新标定' : '设置比例'}
                    </Button>
                  )}
                </div>
                {!calibrated ? <p className="text-xs text-muted-foreground">选取两个已知距离的点，或输入印刷比例。在此前绘制于此的空间不会描图。</p> : null}
                {(u.vectors?.externalDrawingCount ?? 0) > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    外部图纸声明：{u.vectors?.externalDrawingCount}。引用的文件未被打开。
                  </p>
                ) : null}
                {u.source.sourceFileDigest && u.source.format !== 'image' ? (
                  <UnderlaySourceCheck key={u.source.sourceFileDigest} name={u.source.name} digest={u.source.sourceFileDigest} />
                ) : null}
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="w-12">不透明度</span>
                  <Slider className="w-24" min={10} max={100} step={5} value={[u.opacityPct ?? 50]} disabled={editReason !== null} onValueCommit={(v) => send({ type: 'edit_underlay', underlayId: u.id, opacityPct: v[0] ?? 50 }, '底图不透明度')} aria-label={`${u.source.name} 的不透明度`} />
                  {u.vectors && (
                    <>
                      <Select
                        value={u.displayMode ?? 'background'}
                        disabled={editReason !== null}
                        onValueChange={(v) => send({ type: 'edit_underlay', underlayId: u.id, displayMode: v as UnderlayDisplayMode }, '底图层级')}
                      >
                        <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="background">背景</SelectItem>
                          <SelectItem value="foreground">前景</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select
                        value={u.colorMode ?? 'preserve'}
                        disabled={editReason !== null}
                        onValueChange={(v) => send({ type: 'edit_underlay', underlayId: u.id, colorMode: v as UnderlayColorMode }, '底图颜色')}
                      >
                        <SelectTrigger className="h-7 w-24 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="preserve">CAD 原色</SelectItem>
                          <SelectItem value="halftone">半调</SelectItem>
                          <SelectItem value="monochrome">单色</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  )}
                  <label className="flex items-center gap-1">
                    {u.locked ? <Lock className="size-3" /> : <LockOpen className="size-3" />}
                    <Switch checked={u.locked === true} disabled={editReason !== null} onCheckedChange={(v) => send({ type: 'edit_underlay', underlayId: u.id, locked: v }, v ? '锁定底图' : '解锁底图')} aria-label="锁定防止滑动" />
                    锁定
                  </label>
                  <label className="flex items-center gap-1">
                    <Switch checked={u.hidden !== true} disabled={editReason !== null} onCheckedChange={(v) => send({ type: 'edit_underlay', underlayId: u.id, hidden: !v }, v ? '显示底图' : '隐藏底图')} aria-label="显示底图" />
                    可见
                  </label>
                  <Button variant="ghost" size="icon-sm" aria-label={`移除 ${u.source.name}`} disabled={editReason !== null} onClick={() => setConfirm({ title: `移除 ${u.source.name}？`, body: '图纸将从此平面图移除。描图于其上的空间保留其轮廓。撤销可恢复。', command: { type: 'delete_underlays', underlayIds: [u.id] }, label: '移除底图' })}>
                    <Trash2 />
                  </Button>
                </div>
                {u.vectors && u.vectors.layers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[11px] text-muted-foreground">图层：</span>
                    {u.vectors.layers.slice(0, 12).map((layer) => {
                      const isHidden = hiddenSet.has(layer.name)
                      return (
                        <Button
                          key={layer.name}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={editReason !== null}
                          onClick={() => {
                            const next = new Set(hiddenSet)
                            if (isHidden) next.delete(layer.name)
                            else next.add(layer.name)
                            send({ type: 'edit_underlay', underlayId: u.id, hiddenLayers: [...next] }, '切换 CAD 图层')
                          }}
                          className={`h-5 gap-1 px-1.5 py-0 text-[10px] ${isHidden ? 'opacity-45 line-through' : 'bg-muted/40'}`}
                        >
                          {layer.color && <span className="inline-block size-2 rounded-full" style={{ backgroundColor: layer.color }} />}
                          {layer.name}
                        </Button>
                      )
                    })}
                    {u.vectors.layers.length > 12 && (
                      <span className="text-[10px] text-muted-foreground">另有 {u.vectors.layers.length - 12} 个</span>
                    )}
                  </div>
                )}
                {alignReport && (
                  <div className="flex flex-wrap items-center gap-2 rounded bg-muted/40 px-2 py-1 text-xs" data-testid="underlay-alignment-result">
                    <span className="font-medium text-success-700">{alignReport.alignedCount} 对齐</span>
                    <span className={alignReport.shiftedCount > 0 ? 'font-medium text-warning-700' : 'text-muted-foreground'}>{alignReport.shiftedCount} 偏移</span>
                    <span className="text-muted-foreground">{alignReport.unmatchedCount} 未匹配</span>
                    {alignReport.shiftedCount > 0 && onSelectElements && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto h-6 px-2 text-xs"
                        onClick={() => onSelectElements(alignReport.items.filter((i) => i.status === 'shifted').map((i) => i.elementId))}
                      >
                        选择偏移项
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <Empty className="border" data-testid="spaces-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Rows3 />
            </EmptyMedia>
            <EmptyTitle>尚无空间</EmptyTitle>
            <EmptyDescription>
              有两种起步方式。多数项目只有建筑师的 PDF：用<strong>添加图纸</strong>加入并设置比例，然后对每间房用<strong>绘制空间</strong>。若模型中有房间，<strong>由房间生成</strong>可为每个房间生成一个空间。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            <Button size="sm" onClick={onAddUnderlay} disabled={drawReason !== null} title={drawReason ?? undefined}>
              在图纸上描图
            </Button>
            <Button size="sm" variant="outline" onClick={makeFromRooms} disabled={fromRoomsReason !== null} title={fromRoomsReason ?? undefined}>
              由房间生成
            </Button>
            <Button size="sm" variant="ghost" onClick={addRow} disabled={editReason !== null} title={editReason ?? '现在即可在列表中输入空间；之后绘制'} data-testid="spaces-add-row">
              <Plus data-icon="inline-start" />
              添加行
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={addRow} disabled={editReason !== null} title={editReason ?? '现在即可在列表中输入空间；之后绘制'} data-testid="spaces-add-row">
            <Plus data-icon="inline-start" />
            添加行
          </Button>
        </div>
        <div ref={windowRows.scrollRef} className="min-h-0 overflow-auto" style={windowBoxStyle(windowRows)}>
          <Table data-testid="spaces-table">
            <TableCaption className="sr-only">各空间的使用、面积、人数与负荷</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead className="w-6">
                  <span className="sr-only">为分区勾选</span>
                </TableHead>
                <TableHead>编号</TableHead>
                <TableHead>名称</TableHead>
                <TableHead>楼层</TableHead>
                <TableHead>用途</TableHead>
                <TableHead className="text-right">面积</TableHead>
                <TableHead className="text-right">人数</TableHead>
                <TableHead>负荷</TableHead>
                <TableHead>
                  <span className="sr-only">操作</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {windowRows.padTop > 0 && <TableRow aria-hidden="true" className="border-0 hover:bg-transparent" style={{ height: windowRows.padTop }} />}
              {windowSlice(rows, windowRows).map(({ item: r, index }) => (
                <TableRow key={r.id} ref={windowRows.measure} data-index={index} data-testid="spaces-row" data-space={r.id} data-state={detailFor === r.id ? 'selected' : undefined} onClick={() => { setDetailFor(r.id); onSelectSpace?.(r.id) }}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(r.id)}
                      onCheckedChange={(v) => setSelected((s) => { const n = new Set(s); if (v === true) n.add(r.id); else n.delete(r.id); return n })}
                      aria-label={`为分区勾选 ${r.label}`}
                    />
                  </TableCell>
                  <TableCell>
                    <Input className="h-7 w-16" defaultValue={r.number} disabled={editReason !== null} aria-label="空间编号" onBlur={(e) => e.target.value.trim() !== r.number && send({ type: 'edit_space', spaceId: r.id, number: e.target.value.trim() }, '重编空间编号')} />
                  </TableCell>
                  <TableCell>
                    <Input className="h-7 w-32" defaultValue={r.name} disabled={editReason !== null} aria-label="空间名称" data-testid="spaces-name" onBlur={(e) => e.target.value.trim() !== r.name && send({ type: 'edit_space', spaceId: r.id, name: e.target.value.trim() }, '重命名空间')} />
                  </TableCell>
                  <TableCell className="text-xs">{r.levelName ?? '不在楼层上'}</TableCell>
                  <TableCell>
                    <Select
                      value={r.useId ?? NO_USE}
                      disabled={editReason !== null}
                      onValueChange={(v) => {
                        const c = setUseCommand(r.id, v === NO_USE ? null : v, uses, model ?? undefined)
                        if (typeof c === 'string') setNotice({ tone: 'error', text: c })
                        else send(c, '设置空间用途')
                      }}
                    >
                      <SelectTrigger className="h-7 w-44" aria-label={`${r.label} 的用途`} data-testid="spaces-use">
                        <SelectValue placeholder="选择用途" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value={NO_USE}>暂无用途</SelectItem>
                        </SelectGroup>
                        {[...new Set(uses.map((u) => u.category))].map((cat) => (
                          <SelectGroup key={cat}>
                            <SelectLabel>{cat}</SelectLabel>
                            {uses.filter((u) => u.category === cat).map((u) => (
                              <SelectItem key={u.id} value={u.id}>
                                {u.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-right tabular-nums" data-testid="spaces-area">
                    {formatFt2(r.areaFt2, unitSystemOf(model))}
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      className="h-7 w-16 text-right tabular-nums"
                      key={`${r.id}:${r.occupants ?? ''}`}
                      defaultValue={r.occupants ?? ''}
                      placeholder={r.useName ? '' : '选择用途'}
                      disabled={editReason !== null}
                      aria-label={`${r.label} 的人数${r.occupantsTyped ? '（手动输入）' : '（来自用途）'}`}
                      title={r.occupantsTyped ? '手动输入。清空可恢复为用途的默认值。' : '来自用途的默认密度。输入数字可覆盖。'}
                      data-testid="spaces-occupants"
                      onBlur={(e) => {
                        const t = e.target.value.trim()
                        if (t === '' && r.occupantsTyped) send({ type: 'edit_space', spaceId: r.id, occupants: null }, '人数取自用途')
                        else if (t !== '' && Number(t) !== r.occupants) {
                          const n = Number(t)
                          if (!Number.isInteger(n) || n < 0) setNotice({ tone: 'error', text: '人数必须是整数。' })
                          else send({ type: 'edit_space', spaceId: r.id, occupants: n }, '设置人数')
                        }
                      }}
                    />
                  </TableCell>
                  <TableCell className="max-w-56 text-xs">
                    {(() => {
                      const line = figuresByScope.get(r.id) ?? loadText(r)
                      return (
                        <div className="flex flex-col items-start gap-0.5">
                          <Button
                            variant={line ? 'link' : 'outline'}
                            size="sm"
                            className={line ? 'h-auto whitespace-normal p-0 text-left text-xs' : 'h-7'}
                            aria-label={line ? `${r.label} 的负荷：${line}` : `为 ${r.label} 添加负荷`}
                            title={line ? '查看、修改或添加负荷' : '照明、插座或任意负荷，可按总量或每平方英尺'}
                            data-testid="spaces-loads"
                            onClick={(e) => {
                              e.stopPropagation()
                              setLoadsFor({ kind: 'space', id: r.id, label: r.label })
                            }}
                          >
                            {line ? null : <Plus data-icon="inline-start" />}
                            {line ?? '添加负荷'}
                          </Button>
                          <span className="text-muted-foreground">{r.zones.length > 0 ? r.zones.join(', ') : r.madeBy}</span>
                        </div>
                      )
                    })()}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" aria-label={`${r.areaFt2 === null ? '绘制' : '重绘'} ${r.label}`} title={drawReason ?? (r.areaFt2 === null ? '在平面图上绘制' : '重绘其轮廓')} disabled={drawReason !== null} onClick={() => onRedrawSpace(r.id)}>
                      <PencilRuler />
                    </Button>
                    <MakeCeilingFromHeightButton model={model} spaceId={r.id} label={r.label} editReason={editReason} submit={submit} />
                    {childrenOf(model.elements, r.id).length > 0 ? (
                      <Button variant="ghost" size="icon-sm" aria-label={`将 ${r.label} 合并回一个房间`} title={editReason ?? '移除分隔线并将子房间连同负荷合并回来'} disabled={editReason !== null} data-testid="spaces-merge-back" onClick={(e) => { e.stopPropagation(); setConfirm({ title: `将 ${r.label} 合并回一个房间？`, body: '分隔线与子房间将被移除；负荷回到房间。撤销可再次分割。', command: { type: 'merge_space_children', spaceId: r.id }, label: '合并回来', action: '合并回来' }) }}>
                        <Combine />
                      </Button>
                    ) : null}
                    <Button variant="ghost" size="icon-sm" aria-label={`删除 ${r.label}`} disabled={editReason !== null} onClick={() => setConfirm({ title: `删除 ${r.label}？`, body: '它将从所有分区中移除。撤销可恢复。', command: { type: 'delete_spaces', spaceIds: [r.id] }, label: '删除空间' })}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {windowRows.padBottom > 0 && <TableRow aria-hidden="true" className="border-0 hover:bg-transparent" style={{ height: windowRows.padBottom }} />}
            </TableBody>
          </Table>
        </div>
        </>
      )}

      {detailFor && model.elements[detailFor]?.kind === 'space' ? (
        <div className="flex flex-col gap-2 border-t pt-2" data-testid="spaces-detail">
          <h3 className="text-xs font-medium text-muted-foreground">{rows.find((r) => r.id === detailFor)?.label ?? '空间'}</h3>
          <SpaceBoundaryProperties
            model={model}
            spaceId={detailFor}
            canEdit={editReason === null}
            blockedReason={editReason ?? undefined}
            onDispatch={(c, label) => submit(c, label ?? '更新空间边界')}
            onSelectElement={onSelectElements ? (id) => onSelectElements([id]) : undefined}
          />
          <SpaceLinkedEnvelope model={model} spaceId={detailFor} submit={submit} editReason={editReason} />
        </div>
      ) : null}

      <LinkedCopiesReview model={model} submit={submit} editReason={editReason} />

      {rows.length > 0 || zones.length > 0 ? (
        <div className="flex flex-col gap-2 border-t pt-2" data-testid="spaces-zones">
          <h3 className="text-xs font-medium text-muted-foreground">分区</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="h-8 w-36" placeholder={`分区 ${zones.length + 1}`} value={zoneName} onChange={(e) => setZoneName(e.target.value)} aria-label="新分区名称" data-testid="spaces-zone-name" />
            <Select value={zonePurpose} onValueChange={(v) => setZonePurpose(PURPOSES.find((p) => p.value === v)?.value ?? 'thermal')}>
              <SelectTrigger className="h-8 w-44" aria-label="分区用途">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {PURPOSES.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button size="sm" onClick={makeZone} disabled={editReason !== null || selected.size === 0} title={editReason ?? (selected.size === 0 ? '请先勾选构成该分区的空间。' : undefined)} data-testid="spaces-make-zone">
              由 {selected.size} 个已选空间生成分区
            </Button>
          </div>
          {zones.length === 0 ? (
            <p className="text-xs text-muted-foreground">尚无分区。勾选上方空间，命名分区并创建。然后选择服务它的设备。</p>
          ) : (
            zones.map(({ zone, servedByMark, spaceLabels, boundsLine }) => {
              const servers = serversByPurpose.get(zone.purpose) ?? { fits: [], others: [] }
              const zoneLine = figuresByScope.get(zone.id)
              return (
              <div key={zone.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="spaces-zone" data-zone={zone.id}>
                <span className="font-medium">{zone.name}</span>
                <Badge variant="outline">{PURPOSES.find((p) => p.value === zone.purpose)?.label ?? OTHER_PURPOSE_LABELS[zone.purpose] ?? zonePurposeWords(zone.purpose)}</Badge>
                <span className="text-xs text-muted-foreground" data-testid="spaces-zone-covers">{boundsLine ?? (spaceLabels.length === 0 ? '无空间' : spaceLabels.join(', '))}</span>
                <Select
                  value={zone.servedBy ?? NOBODY}
                  disabled={editReason !== null}
                  onValueChange={(v) => send({ type: 'edit_zone', zoneId: zone.id, servedBy: v === NOBODY ? null : v }, '将分区分配给设备')}
                >
                  <SelectTrigger className="ml-auto h-7 w-44" aria-label={`服务 ${zone.name} 的设备`} data-testid="spaces-zone-served-by">
                    <SelectValue placeholder="服务设备…">{servedByMark ? `由 ${servedByMark} 服务` : '未分配'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={NOBODY}>未分配</SelectItem>
                    </SelectGroup>
                    {servers.fits.length === 0 && servers.others.length === 0 ? (
                      <SelectGroup>
                        <SelectItem value="__none_available__" disabled>
                          尚无带标记的设备
                        </SelectItem>
                      </SelectGroup>
                    ) : (
                      <>
                        <SelectGroup data-testid="spaces-zone-fits">
                          <SelectLabel>{zoneFitHeading(zone.purpose)}</SelectLabel>
                          {servers.fits.length === 0 ? (
                            <SelectItem value="__no_fit__" disabled>
                              暂无：有风量、风管连接或 HVAC 负荷的设备将列于此
                            </SelectItem>
                          ) : (
                            servers.fits.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.label}
                              </SelectItem>
                            ))
                          )}
                        </SelectGroup>
                        {servers.others.length > 0 ? (
                          <SelectGroup data-testid="spaces-zone-others">
                            <SelectLabel>其他设备</SelectLabel>
                            {servers.others.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        ) : null}
                      </>
                    )}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7"
                  aria-label={zoneLine ? `${zone.name} 的负荷：${zoneLine}` : `为 ${zone.name} 添加负荷`}
                  title={zoneLine ?? '负荷分摊在整个分区上'}
                  data-testid="spaces-zone-loads"
                  onClick={() => setLoadsFor({ kind: 'zone', id: zone.id, label: zone.name })}
                >
                  <Zap data-icon="inline-start" />
                  负荷
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`删除 ${zone.name}`} disabled={editReason !== null} onClick={() => setConfirm({ title: `删除 ${zone.name}？`, body: '其空间保留。撤销可恢复分区。', command: { type: 'delete_zones', zoneIds: [zone.id] }, label: '删除分区' })}>
                  <Trash2 />
                </Button>
                {zoneLine ? <p className="basis-full text-xs text-muted-foreground" data-testid="spaces-zone-figures">{zoneLine}</p> : null}
              </div>
              )
            })
          )}
        </div>
      ) : null}

      <CodeZonesList model={model} levelId={levelId} editReason={editReason} send={send} />

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirm) send(confirm.command, confirm.label)
                setConfirm(null)
              }}
            >
              {confirm?.action ?? '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SpaceLoadsDialog scope={loadsFor} model={model} canEdit={canEdit} blockedReason={blockedReason} submit={submit} onClose={() => setLoadsFor(null)} projectId={props.projectId ?? null} />
    </section>
  )
}
