'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { DETAIL_LINE_STYLES, HATCH_PATTERNS, REGION_TONES, detailComponent, detailLineStyleOf, documentIndex, lineStyleFor, type BatchCommand, type DetailLineStyleId, type DrawingItem, type HatchPattern, type ModelState, type RegionFill, type RegionTone, type ViewCommand } from '@permitzip/bim-kernel'
import { Button } from '../../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../../ui/field'
import { Input } from '../../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { Switch } from '../../../ui/switch'
import { newId } from '../types'

const REGION_HATCH_LABEL: Record<HatchPattern, string> = {
  solid: '实心填充',
  diagonal: '斜线',
  diagonal_reverse: '反向斜线',
  crosshatch: '网格线',
  horizontal: '水平线',
  vertical: '垂直线',
  dots: '点',
  concrete: '混凝土',
  earth: '土',
  insulation_rigid: '硬保温',
  masonry: '砌体 / 加气块',
  steel_section: '型钢截面',
  gravel: '碎石',
  sand: '砂 / 抹灰',
  gypsum: '石膏板',
  wood_grain: '木纹',
  metal_deck: '金属屋面板',
  roofing_membrane: '屋面卷材',
  acoustic: '吸音内衬',
}
const REGION_TONE_LABEL: Record<RegionTone, string> = {
  ink: '墨色（黑色）',
  halftone: '半调色（50% 灰）',
  screened: '筛色（32% 灰）',
}

/**
 * Drawn items selected in a drawing (one, or several with Shift+click): line
 * style, a region's Edit Boundary, detail group, copy into another view or
 * sheet, delete. Each is one kernel command (a batch for several), the same
 * agents send.
 */

const SHAPE_WORD: Record<string, string> = { line: '详图线', rect: '矩形', cloud: '修订云线', arc: '弧线', circle: '圆', polyline: '多段线', spline: '样条曲线', region: '区域', component: '构件', repeat: '重复详图', batt: '保温管线', dimension: '尺寸标注', tag: '标记', text: '注释' }
const STYLED = new Set(['line', 'rect', 'arc', 'circle', 'polyline', 'spline', 'region'])

function batch(commands: ViewCommand[], label: string): ViewCommand | BatchCommand | null {
  if (commands.length === 0) return null
  return commands.length === 1 && commands[0] ? commands[0] : { type: 'batch_documents', label, commands }
}

export function DetailSelectionProperties({
  items,
  model,
  ownerId,
  canEdit,
  blockedReason,
  send,
  onCleared,
  editingBoundary = false,
  onEditBoundary,
}: {
  items: readonly DrawingItem[]
  model: ModelState
  ownerId: string
  canEdit: boolean
  blockedReason: string
  send: (command: ViewCommand | BatchCommand, label: string) => boolean
  onCleared: () => void
  /** A region's boundary is being sketched right now. */
  editingBoundary?: boolean
  /** Start Edit Boundary on this region. */
  onEditBoundary?: (itemId: string) => void
}) {
  const [groupName, setGroupName] = useState('')
  const n = items.length
  const first = items[0]
  if (!first) return null
  const what = n === 1 ? (first.component ? (detailComponent(first.component.symbolId)?.name ?? '构件') : (SHAPE_WORD[first.shape] ?? first.shape)) : `${n} 个绘图项目`
  const styled = items.filter((i) => STYLED.has(i.shape) && !i.fill?.masking)
  const styleIds = new Set(styled.map((i) => detailLineStyleOf(i.lineStyle) ?? 'custom'))
  const styleId = styleIds.size === 1 ? [...styleIds][0] : undefined
  const pinned = items.filter((i) => i.pinned).length
  const groups = [...new Set(items.flatMap((i) => (i.detailGroup ? [i.detailGroup] : [])))]
  const index = documentIndex(model)
  const targets = [
    ...index.views.filter((v) => !v.deleted && v.id !== ownerId && v.viewType !== 'three_d' && v.viewType !== 'schedule').map((v) => ({ id: v.id as string, label: v.name })),
    ...index.sheets.filter((sh) => !sh.deleted && sh.id !== ownerId).map((sh) => ({ id: sh.id as string, label: `图纸 ${sh.number} ${sh.title}` })),
  ]
  const restyle = (id: DetailLineStyleId) => {
    const lineStyle = lineStyleFor(id)
    const command = batch(
      styled.map((i) => ({ type: 'update_drawing_item', itemId: i.id, lineStyle })),
      `重设 ${styled.length} 个项目的线型`,
    )
    if (command) send(command, 'change the line style')
  }
  const regroup = (group: string | null) => {
    const command = batch(
      items.map((i) => ({ type: 'update_drawing_item', itemId: i.id, detailGroup: group })),
      group ? `将 ${n} 个项目编组为 ${group}` : `取消 ${n} 个项目的编组`,
    )
    if (command) send(command, group ? `group as ${group}` : 'ungroup')
  }
  return (
    <div className="flex flex-col gap-3" data-testid="detail-selection">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{what}</span>
      {!canEdit && <span className="text-xs text-muted-foreground">{blockedReason}</span>}
      {n > 1 && <span className="text-xs text-muted-foreground">Shift+点击添加或移除项目。「修改」工具对全部项目生效。</span>}
      {pinned > 0 && (
        <span className="text-xs text-muted-foreground" data-testid="detail-pinned">
          {pinned === n ? (n === 1 ? '已固定' : '全部固定') : `${pinned}/${n} 已固定`}：移动、修剪、分割和删除拒绝{pinned === 1 ? '该项目' : '这些项目'}。「修改 › 取消固定」可解除。
        </span>
      )}
      {styled.length > 0 && (
        <Field>
          <FieldLabel htmlFor="detail-line-style">线型</FieldLabel>
          <Select value={styleId === 'custom' || !styleId ? '' : styleId} onValueChange={(v) => { const style = DETAIL_LINE_STYLES.find((x) => x.id === v); if (style) restyle(style.id) }} disabled={!canEdit}>
            <SelectTrigger id="detail-line-style" size="sm" data-testid="detail-line-style">
              <SelectValue placeholder={styleId === 'custom' ? '自定义' : '混合'} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {DETAIL_LINE_STYLES.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      {n === 1 && first.shape === 'region' && (
        <>
          <Field>
            <FieldLabel htmlFor="detail-region-hatch">填充图案</FieldLabel>
            <Select
              value={first.fill?.masking ? 'masking' : (first.fill?.pattern ?? 'diagonal')}
              disabled={!canEdit || first.pinned === true}
              onValueChange={(v) => {
                const nextFill: RegionFill =
                  v === 'masking'
                    ? { pattern: 'solid', grey: 1, masking: true, boundary: false }
                    : {
                        pattern: v as HatchPattern,
                        boundary: first.fill?.boundary ?? true,
                        ...(first.fill?.tone ? { tone: first.fill.tone } : {}),
                        ...(first.fill?.spacingMm ? { spacingMm: first.fill.spacingMm } : {}),
                      }
                send({ type: 'update_drawing_item', itemId: first.id, fill: nextFill }, 'change the fill pattern')
              }}
            >
              <SelectTrigger id="detail-region-hatch" size="sm" data-testid="detail-region-hatch">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="masking">遮罩区域（不透明白）</SelectItem>
                  {HATCH_PATTERNS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {REGION_HATCH_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {!first.fill?.masking && (
            <Field>
              <FieldLabel htmlFor="detail-region-tone">填充色调</FieldLabel>
              <Select
                value={first.fill?.tone ?? 'ink'}
                disabled={!canEdit || first.pinned === true}
                onValueChange={(v) => {
                  const tone = REGION_TONES.find((t) => t === v) ?? 'ink'
                  const base: RegionFill = first.fill ?? { pattern: 'diagonal' }
                  const { tone: _prev, ...rest } = base
                  const nextFill: RegionFill = tone === 'ink' ? rest : { ...rest, tone }
                  send({ type: 'update_drawing_item', itemId: first.id, fill: nextFill }, 'change the fill tone')
                }}
              >
                <SelectTrigger id="detail-region-tone" size="sm" data-testid="detail-region-tone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {REGION_TONES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {REGION_TONE_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          {!first.fill?.masking && (
            <Field orientation="horizontal">
              <FieldLabel htmlFor="detail-region-boundary">显示边界线</FieldLabel>
              <Switch
                id="detail-region-boundary"
                checked={first.fill?.boundary !== false}
                disabled={!canEdit || first.pinned === true}
                onCheckedChange={(checked) => {
                  const base: RegionFill = first.fill ?? { pattern: 'diagonal' }
                  send({ type: 'update_drawing_item', itemId: first.id, fill: { ...base, boundary: checked } }, checked ? 'show region boundary' : 'hide region boundary')
                }}
                data-testid="detail-region-boundary"
              />
            </Field>
          )}
        </>
      )}
      {n === 1 && first.shape === 'region' && onEditBoundary && (
        <Field>
          <Button variant="outline" size="sm" disabled={!canEdit || editingBoundary || first.pinned === true} onClick={() => onEditBoundary(first.id)} data-testid="detail-edit-boundary">
            编辑边界
          </Button>
          <FieldDescription>{!canEdit ? blockedReason : first.pinned ? '先取消固定（修改 › 取消固定）。' : editingBoundary ? '在绘图上方的工具条中完成或取消编辑。' : '拖动角点、添加或移除角点，然后完成（Enter）或取消（Esc）。'}</FieldDescription>
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="detail-group">详图组</FieldLabel>
        {groups.length > 0 ? (
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm" data-testid="detail-group-name">
              {groups.join(', ')}
            </span>
            <Button variant="outline" size="sm" disabled={!canEdit} onClick={() => regroup(null)} data-testid="detail-ungroup">
              取消编组
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Input id="detail-group" value={groupName} placeholder="例如：吊架" onChange={(e) => setGroupName(e.target.value)} className="h-8" disabled={!canEdit} />
            <Button variant="outline" size="sm" disabled={!canEdit || !groupName.trim()} onClick={() => regroup(groupName.trim())} data-testid="detail-group-apply">
              编组
            </Button>
          </div>
        )}
        <FieldDescription>编组的项目一起选择、移动和复制。</FieldDescription>
      </Field>
      {targets.length > 0 && (
        <Field>
          <FieldLabel htmlFor="detail-copy-to">复制到</FieldLabel>
          <Select
            value=""
            disabled={!canEdit}
            onValueChange={(to) => {
              const target = targets.find((t) => t.id === to)
              if (target && send({ type: 'copy_drawing_items', itemIds: items.map((i) => i.id), toOwnerId: to, offset: { x: 0, y: 0 }, idPrefix: newId('cp') }, `copy into ${target.label}`)) toastCopied(target.label, n)
            }}
          >
            <SelectTrigger id="detail-copy-to" size="sm" data-testid="detail-copy-to">
              <SelectValue placeholder="另一个视图或图纸…" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {targets.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>复制项保持其位置；复制项之间的尺寸随复制项。</FieldDescription>
        </Field>
      )}
      <Button
        variant="outline"
        size="sm"
        className="text-danger-600"
        disabled={!canEdit}
        onClick={() => {
          const command = batch(items.map((i) => ({ type: 'delete_drawing_item', itemId: i.id })), `删除 ${n} 个项目`)
          if (command && send(command, '删除')) onCleared()
        }}
        data-testid="detail-delete"
      >
        删除
      </Button>
      <span className="text-xs text-muted-foreground">Delete 键也可删除。按 Ctrl+Z 可恢复。</span>
    </div>
  )
}

function toastCopied(label: string, n: number) {
  toast.success(`已复制 ${n} 个项目到 ${label}。从「视图与图纸」面板打开。`)
}
