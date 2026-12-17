'use client'

import { useMemo, useState } from 'react'
import { DIMENSION_UNITS, TAG_TEMPLATES, TERMINATORS, clearSpotForTag, detailsLinkedToElement, dimensionLabels, documentIndex, formatSeeDetailRef, organizationOf, styleOf, tagHasLeader, tagLines, tagLinkedDetail, tagSituation, tagStyleCategoryOf, tagStyleName, unitSystemOf, type DimSpec, type DrawingItem, type ModelState, type TagSpec, type UnitSystem, type Vec2, type ViewElement } from '@permitzip/bim-kernel'
import { CopyPlus, ExternalLink } from 'lucide-react'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Switch } from '../../ui/switch'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { withLeader } from './annotation-tools'

/**
 * Properties of a selected dimension or tag. Every change is one kernel
 * command (update_drawing_item), the same one agents send, so it saves, undoes
 * and conflicts like any other edit.
 */

const TEMPLATE_LABEL: Record<(typeof TAG_TEMPLATES)[number], string> = {
  auto: '自动（由内容决定）',
  duct_size: '风管尺寸',
  duct_size_insulation: '带保温的风管尺寸',
  pipe_size: '管道尺寸',
  pipe_size_insulation: '带保温的管道尺寸',
  mark: '标记',
  air_terminal: '风口：标记与 CFM',
  equipment: '设备标记',
  fixture: '装置标记',
  fields: '所选字段',
  gas_pipe: '燃气管：尺寸与长度',
  name_number: '房间或空间：名称与编号',
}

const UNIT_LABEL: Record<(typeof DIMENSION_UNITS)[number], string> = { ft_in: '英尺与英寸 (1\'-6")', ft: '十进制英尺 (100.25\')', in: '英寸 (18")', mm: '毫米', m: '米' }

const KIND_LABEL: Record<DimSpec['kind'], string> = {
  linear: '线性尺寸标注',
  aligned: '对齐尺寸标注',
  angular: '角度尺寸标注',
  radial: '半径',
  diameter: '直径',
  arc_length: '弧长',
  spot_elevation: '点标高',
  spot_coordinate: '点坐标',
}

/** A text field that saves on Enter or when it loses focus, and only when the words changed. Keyed by its saved value, so a new value starts a fresh draft. */
function SavedInput(props: { id: string; value: string; placeholder: string; disabled: boolean; onSave: (v: string) => void }) {
  return <DraftInput key={props.value} {...props} />
}

function DraftInput({ id, value, placeholder, disabled, onSave }: { id: string; value: string; placeholder: string; disabled: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  const commit = () => {
    if (draft !== value) onSave(draft)
  }
  return (
    <Input
      id={id}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') setDraft(value)
      }}
    />
  )
}

export function AnnotationProperties({
  item,
  model,
  view,
  canEdit,
  blockedReason,
  onDim,
  onTag,
  onMoveTag,
  onDelete,
  onTagsBatch,
  onOpenTagStyles,
  onCreateSimilar,
  onOpenView,
}: {
  item: DrawingItem
  model: ModelState
  view: ViewElement | null
  canEdit: boolean
  blockedReason: string
  onDim: (dim: DimSpec) => void
  onTag: (tag: TagSpec) => void
  /** Put the tag's head here (view frame), e.g. the first clear spot beside its element. */
  onMoveTag?: (at: Vec2) => void
  onDelete: () => void
  /** Many tags in one edit (giving tags a style). */
  onTagsBatch?: (updates: ReadonlyArray<{ readonly itemId: string; readonly tag: TagSpec }>, label: string) => void
  /** Open Tag styles, on this style when given. */
  onOpenTagStyles?: (styleId: string | null) => void
  /** Start the Tag tool set to tag the next element like this one (C S). */
  onCreateSimilar?: () => void
  /** Open a linked detail view directly from a tag. */
  onOpenView?: (viewId: string) => void
}) {
  const dim = item.dim
  const tag = item.tag
  if (!dim && !tag) return null
  return (
    <div className="flex flex-col gap-3" data-testid="annotation-properties">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{dim ? KIND_LABEL[dim.kind] : '标签'}</span>
      {!canEdit && <span className="text-xs text-muted-foreground">{blockedReason}</span>}
      {dim && <DimensionFields dim={dim} prints={dimensionLabels(model, view, item)} units={unitSystemOf(model)} canEdit={canEdit} onDim={onDim} />}
      {tag && <TagFields item={item} model={model} tag={tag} prints={tagLines(model, tag)} canEdit={canEdit} onTag={onTag} onTagsBatch={onTagsBatch} onOpenTagStyles={onOpenTagStyles} />}
      {tag && <TagLook model={model} tag={tag} canEdit={canEdit} onTag={onTag} onCreateSimilar={onCreateSimilar} onOpenView={onOpenView} />}
      {tag && view && onMoveTag && <TagPlacement item={item} model={model} view={view} canEdit={canEdit} onMoveTag={onMoveTag} />}
      <Button variant="outline" size="sm" className="text-danger-600" disabled={!canEdit} onClick={onDelete} data-testid="annotation-delete">
        删除
      </Button>
      <span className="text-xs text-muted-foreground">按 Delete 键也可将其删除。Ctrl+Z 可恢复。</span>
    </div>
  )
}

function DimensionFields({ dim, prints, units, canEdit, onDim }: { dim: DimSpec; prints: readonly string[]; units: UnitSystem; canEdit: boolean; onDim: (dim: DimSpec) => void }) {
  // A style that names no units shows the model's (mm on a metric model), as the dimension prints.
  const style = styleOf(dim, units)
  const follows = (dim.refs ?? []).filter((r) => r).length
  const set = (patch: Partial<DimSpec>) => onDim({ ...dim, ...patch })
  const without = (key: 'textOverride' | 'prefix' | 'suffix', value: string) => {
    const { [key]: _gone, ...rest } = dim
    return value.trim() ? { ...rest, [key]: value } : rest
  }
  return (
    <>
      <span className="text-sm" data-testid="dimension-prints">
        {prints.join('  ·  ') || '—'}
      </span>
      <span className="text-xs text-muted-foreground">
        {follows > 0 ? `跟随模型上的 ${follows} 个点：这些点移动时它会随之更新。` : '测量固定点（不随模型变化）。'}
      </span>
      <Field>
        <FieldLabel htmlFor="dim-override">文本替代值</FieldLabel>
        <SavedInput id="dim-override" value={dim.textOverride ?? ''} placeholder="如：EQ 或 VERIFY" disabled={!canEdit} onSave={(v) => onDim(without('textOverride', v))} />
      </Field>
      <div className="flex gap-2">
        <Field>
          <FieldLabel htmlFor="dim-prefix">前缀</FieldLabel>
          <SavedInput id="dim-prefix" value={dim.prefix ?? ''} placeholder="MIN. " disabled={!canEdit} onSave={(v) => onDim(without('prefix', v))} />
        </Field>
        <Field>
          <FieldLabel htmlFor="dim-suffix">后缀</FieldLabel>
          <SavedInput id="dim-suffix" value={dim.suffix ?? ''} placeholder=" CLR" disabled={!canEdit} onSave={(v) => onDim(without('suffix', v))} />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="dim-units">单位</FieldLabel>
        <Select value={style.units} onValueChange={(v) => set({ style: { ...dim.style, units: DIMENSION_UNITS.find((u) => u === v) ?? style.units } })} disabled={!canEdit}>
          <SelectTrigger id="dim-units" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {DIMENSION_UNITS.map((u) => (
                <SelectItem key={u} value={u}>
                  {UNIT_LABEL[u]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>端点样式</FieldLabel>
        <ToggleGroup type="single" size="sm" variant="outline" value={style.terminator} disabled={!canEdit} onValueChange={(v) => v && set({ style: { ...dim.style, terminator: TERMINATORS.find((t) => t === v) ?? style.terminator } })}>
          {TERMINATORS.map((t) => (
            <ToggleGroupItem key={t} value={t} aria-label={`${t} 端点`}>
              {t === 'tick' ? '刻度' : t === 'arrow' ? '箭头' : '圆点'}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <FieldDescription>文本在图纸上为 {(style.textSizeMm / 25.4).toFixed(3)}&quot; 高，任何视图比例下均如此。</FieldDescription>
      </Field>
    </>
  )
}

const NO_STYLE = 'none'

/** Where the tag sits: whether it runs into other annotations or lines, and a button that moves it to the first clear spot. */
function TagPlacement({ item, model, view, canEdit, onMoveTag }: { item: DrawingItem; model: ModelState; view: ViewElement; canEdit: boolean; onMoveTag: (at: Vec2) => void }) {
  const showsModel = view.viewType === 'floor_plan' || view.viewType === 'ceiling_plan' || view.viewType === 'section' || view.viewType === 'elevation'
  const situation = useMemo(() => (showsModel ? tagSituation(model, view.id, item) : null), [model, view, item, showsModel])
  const spot = useMemo(() => (showsModel && situation && !situation.clear ? clearSpotForTag(model, view.id, item.id) : null), [model, view, item, showsModel, situation])
  if (!situation) return null
  const crowded = [situation.overlaps.length > 0 ? `与 ${situation.overlaps.length} 个其他标注重叠` : null, situation.crossesLines > 0 ? `穿过 ${situation.crossesLines} 条线` : null].filter(Boolean).join('，')
  const why = !canEdit ? '无法编辑此视图' : situation.clear ? '标签已处于无遮挡位置' : !spot ? '没有与其构件相邻的空白处；请手动拖动或缩小裁剪范围' : undefined
  return (
    <div className="flex flex-col gap-1.5" data-testid="tag-placement">
      <span className={situation.clear ? 'text-xs text-muted-foreground' : 'text-xs text-warning-700'} data-testid="tag-placement-state">
        {situation.clear ? '标签与其他标签、批注和线条无遮挡。' : `此标签${crowded}。`}
      </span>
      <Button variant="outline" size="sm" className="self-start" disabled={why !== undefined} title={why} data-testid="tag-move-clear" onClick={() => spot && onMoveTag(spot.at)}>
        移到无遮挡处
      </Button>
      <span className="text-xs text-muted-foreground">也可直接拖动标签头部；其文字随构件保留。Ctrl+Z 可恢复。</span>
    </div>
  )
}

/** Tags in the same view on the same kind of element as this one (what "use on all" reaches). */
function siblingTags(model: ModelState, item: DrawingItem): DrawingItem[] {
  const own = item.tag ? model.elements[item.tag.elementId] : undefined
  const kind = own ? tagStyleCategoryOf(model, own) : null
  if (!kind) return []
  return (documentIndex(model).itemsByOwner.get(item.ownerId) ?? []).filter((it) => {
    if (it.deleted || !it.tag) return false
    const el = model.elements[it.tag.elementId]
    return el !== undefined && tagStyleCategoryOf(model, el) === kind
  })
}

function TagFields({
  item,
  model,
  tag,
  prints,
  canEdit,
  onTag,
  onTagsBatch,
  onOpenTagStyles,
}: {
  item: DrawingItem
  model: ModelState
  tag: TagSpec
  prints: readonly string[] | null
  canEdit: boolean
  onTag: (tag: TagSpec) => void
  onTagsBatch?: (updates: ReadonlyArray<{ readonly itemId: string; readonly tag: TagSpec }>, label: string) => void
  onOpenTagStyles?: (styleId: string | null) => void
}) {
  const styles = organizationOf(model).tagStyles
  const styleName = tagStyleName(model, tag)
  const siblings = siblingTags(model, item)
  const kindEl = model.elements[tag.elementId]
  const kind = kindEl ? tagStyleCategoryOf(model, kindEl) : null
  const pending = tag.styleId ? siblings.filter((s) => s.tag?.styleId !== tag.styleId) : []
  return (
    <>
      <span className="text-sm" data-testid="tag-prints">
        {prints ? prints.join(' / ') : '该标签所标注的构件已不存在。'}
      </span>
      <Field>
        <FieldLabel htmlFor="tag-style">样式</FieldLabel>
        <Select
          value={tag.styleId && styleName ? tag.styleId : NO_STYLE}
          disabled={!canEdit}
          onValueChange={(v) => {
            if (v === NO_STYLE) {
              const { styleId: _gone, ...rest } = tag
              onTag(rest)
            } else if (v !== tag.styleId) onTag({ ...tag, styleId: v })
          }}
        >
          <SelectTrigger id="tag-style" size="sm" data-testid="tag-style-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={NO_STYLE}>无样式（在下方选择显示内容）</SelectItem>
              {styles.filter((s) => !s.entry.appliesTo?.length || (kind !== null && s.entry.appliesTo.includes(kind)) || s.id === tag.styleId).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.entry.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>{styleName ? `其文字、尺寸、框和引线来自“${styleName}”。更改样式即可更改所有使用该样式的标签。` : '样式是可命名的标签外观，可在多个标签上复用。'}</FieldDescription>
      </Field>
      <div className="flex flex-wrap gap-2">
        {onOpenTagStyles && (
          <Button variant="outline" size="sm" onClick={() => onOpenTagStyles(tag.styleId ?? null)} data-testid="tag-edit-styles">
            {styleName ? '编辑此样式' : '标签样式…'}
          </Button>
        )}
        {onTagsBatch && tag.styleId && styleName && kind && (
          <Button
            variant="outline"
            size="sm"
            disabled={!canEdit || pending.length === 0}
            data-testid="tag-style-apply-all"
            title={pending.length === 0 ? `此视图中的每个 ${kind.replace(/_/g, ' ')} 标签均已使用“${styleName}”` : undefined}
            onClick={() => onTagsBatch(pending.flatMap((s) => (s.tag ? [{ itemId: s.id, tag: { ...s.tag, styleId: tag.styleId } }] : [])), `在 ${pending.length} 个标签上使用“${styleName}”`)}
          >
            {pending.length === 0 ? '此类标签均已使用它' : `另在 ${pending.length} 个${kind.replace(/_/g, ' ')}标签上使用`}
          </Button>
        )}
      </div>
      {!styleName && (
      <Field>
        <FieldLabel htmlFor="tag-template">显示内容</FieldLabel>
        <Select value={tag.template} onValueChange={(v) => onTag({ ...tag, template: TAG_TEMPLATES.find((t) => t === v) ?? tag.template })} disabled={!canEdit}>
          <SelectTrigger id="tag-template" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {TAG_TEMPLATES.filter((t) => t !== 'fields').map((t) => (
                <SelectItem key={t} value={t}>
                  {TEMPLATE_LABEL[t]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>文字来自构件，构件变化时随之更新。</FieldDescription>
      </Field>
      )}
    </>
  )
}

/** The tag's leader, its bend, its background, optional "SEE DETAIL" reference, and Create similar: what a person reaches for on a single tag whatever its style. */
function TagLook({ model, tag, canEdit, onTag, onCreateSimilar, onOpenView }: { model: ModelState; tag: TagSpec; canEdit: boolean; onTag: (tag: TagSpec) => void; onCreateSimilar?: () => void; onOpenView?: (viewId: string) => void }) {
  const leader = tagHasLeader(model, tag)
  const styled = tag.styleId !== undefined && tagStyleName(model, tag) !== null
  const linkedDetails = useMemo(() => detailsLinkedToElement(model, tag.elementId), [model, tag.elementId])
  const activeDetail = useMemo(() => tagLinkedDetail(model, tag), [model, tag])
  return (
    <div className="flex flex-col gap-2" data-testid="tag-look">
      <Field orientation="horizontal">
        <Switch id="tag-leader" checked={leader} disabled={!canEdit} onCheckedChange={(checked) => onTag(withLeader(model, tag, checked))} data-testid="tag-leader" />
        <FieldLabel htmlFor="tag-leader">引线指向构件</FieldLabel>
      </Field>
      {styled && tag.leaderOverride !== undefined && <FieldDescription>此标签{tag.leaderOverride ? '显示' : '隐藏'}引线，不受样式控制。</FieldDescription>}
      <Field orientation="horizontal">
        <Switch
          id="tag-elbow"
          checked={tag.elbow !== undefined}
          disabled={!canEdit || !leader}
          onCheckedChange={(checked) => {
            const { elbow: _bend, ...rest } = tag
            onTag(checked ? { ...rest, elbow: 'auto' } : rest)
          }}
          data-testid="tag-elbow"
        />
        <FieldLabel htmlFor="tag-elbow">弯曲引线（肘形）</FieldLabel>
      </Field>
      {!leader && <FieldDescription>开启引线后才能弯曲。在图纸上拖动肘点或附着点即可移动。</FieldDescription>}
      <Field orientation="horizontal">
        <Switch
          id="tag-mask"
          checked={tag.mask === true}
          disabled={!canEdit}
          onCheckedChange={(checked) => {
            const { mask: _was, ...rest } = tag
            onTag(checked ? { ...rest, mask: true } : rest)
          }}
          data-testid="tag-mask"
        />
        <FieldLabel htmlFor="tag-mask">不透明背景</FieldLabel>
      </Field>
      <FieldDescription>在屏幕上和打印时隐藏标签文字背后的线条。</FieldDescription>
      {(linkedDetails.length > 0 || tag.showDetailRef) && (
        <div className="flex flex-col gap-2 pt-1" data-testid="tag-detail-ref-section">
          <Field orientation="horizontal">
            <Switch
              id="tag-show-detail-ref"
              checked={tag.showDetailRef === true}
              disabled={!canEdit}
              onCheckedChange={(checked) => {
                const { showDetailRef: _was, detailViewId: _oldView, ...rest } = tag
                onTag(checked ? { ...rest, showDetailRef: true, ...(linkedDetails[0] ? { detailViewId: linkedDetails[0].viewId } : {}) } : rest)
              }}
              data-testid="tag-show-detail-ref"
            />
            <FieldLabel htmlFor="tag-show-detail-ref">显示详图链接（SEE DETAIL）</FieldLabel>
          </Field>
          {tag.showDetailRef && linkedDetails.length > 1 && (
            <Field>
              <FieldLabel htmlFor="tag-detail-view">关联详图</FieldLabel>
              <Select
                value={activeDetail?.viewId ?? linkedDetails[0]?.viewId}
                disabled={!canEdit}
                onValueChange={(v) => onTag({ ...tag, showDetailRef: true, detailViewId: v })}
              >
                <SelectTrigger id="tag-detail-view" size="sm" data-testid="tag-detail-view-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {linkedDetails.map((d) => (
                      <SelectItem key={d.viewId} value={d.viewId}>
                        {d.refCode} — {d.viewName}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          {activeDetail && (
            <FieldDescription>
              {tag.showDetailRef ? `向此标签追加“${formatSeeDetailRef(activeDetail)}”。在图纸上双击标签可跳转到详图。` : `构件链接到 ${activeDetail.refCode}（${activeDetail.viewName}）。`}
            </FieldDescription>
          )}
          {activeDetail && onOpenView && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => onOpenView(activeDetail.viewId)}
              data-testid="tag-open-linked-detail"
            >
              打开 {activeDetail.refCode}
              <ExternalLink data-icon="inline-end" className="size-3" />
            </Button>
          )}
        </div>
      )}
      {onCreateSimilar && (
        <Button variant="outline" size="sm" className="self-start" disabled={!canEdit} onClick={onCreateSimilar} data-testid="tag-create-similar">
          <CopyPlus data-icon="inline-start" />
          创建相似标签（C S）
        </Button>
      )}
    </div>
  )
}
