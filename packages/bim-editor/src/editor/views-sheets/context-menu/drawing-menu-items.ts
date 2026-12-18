import { elementsOfKind, elementViewCategory, organizationOf, VIEW_CATEGORY_LABELS, viewLevelElements, type BimElement, type ModelState, type ViewCategory, type ViewElement } from '@permitzip/bim-kernel'
import { similarStartFor } from '../../create-similar'

/**
 * Right-click on a printed drawing or a sheet (the product owner, C6: "Right-click also
 * isn't supported yet"). What was under the pointer decides the menu; every
 * item is an operation the model already has. Pure, so the menu is tested
 * without a canvas.
 */

/** What the right-click landed on. */
export type DrawingMenuTarget =
  | { readonly kind: 'element'; readonly elementId: string }
  | { readonly kind: 'viewport'; readonly viewportId: string; readonly view: ViewElement }
  | { readonly kind: 'paper' }

export type DrawingMenuAction = 'properties' | 'select_like' | 'hide_element_in_view' | 'hide_in_view' | 'lock_element' | 'lock_category' | 'create_similar' | 'zoom_fit' | 'open_view' | 'remove_from_sheet' | 'add_view'

export interface DrawingMenuItem {
  readonly id: DrawingMenuAction
  readonly label: string
  /** A short line under the label saying what it will do. */
  readonly hint?: string
  /** Set when the item can't run here, in the person's words; the item shows greyed with this reason. */
  readonly disabledReason?: string
  /** Asks first (taking a view off a sheet). */
  readonly confirm?: { readonly title: string; readonly description: string; readonly confirmLabel: string }
  /** Starts a new group (a separator above it). */
  readonly groupStart?: boolean
}

export interface DrawingMenu {
  readonly title: string
  readonly items: readonly DrawingMenuItem[]
}

export interface DrawingMenuContext {
  readonly model: ModelState
  /** The drawing the right-click was in (the open plan or section, or the view being edited on the sheet); null on bare sheet paper. */
  readonly view: ViewElement | null
  readonly onSheet: boolean
  readonly canEdit: boolean
  readonly blockedReason: string
  /** Model selection works in this drawing (the surface passed its edit bridge). */
  readonly canSelect: boolean
  /** The surface handles Create similar from a drawing. */
  readonly canCreateSimilar: boolean
  /** The surface can place a view on this sheet from a list. */
  readonly canAddView: boolean
}

const SELECT_UNAVAILABLE = "无法在此图纸中选择。请打开平面图或剖面图进行选择。"
const CREATE_SIMILAR_UNAVAILABLE = "尚无法从本图纸启动“创建相似”。请在 3D 视图中选中它，然后按 C 再按 S。"
const ADD_VIEW_HOW = '从“视图和图纸”面板将视图或明细表拖到图纸上以放置。'

function live(el: BimElement | undefined): el is BimElement {
  return el !== undefined && !('deleted' in el && el.deleted)
}

/**
 * The element a right-click acts on, from what was under the pointer (nearest
 * first). A placed part wins over whatever touches it (the short piece into
 * its connection), so the menu acts on the whole part.
 */
export function menuElementOf(model: ModelState, ids: readonly string[]): BimElement | null {
  const found = ids.map((id) => model.elements[id]).filter(live)
  return found.find((el) => el.kind === 'part') ?? found[0] ?? null
}

/** Ids drawn in this view that are like `el`: a part's same type; anything else, the same kind (and the same domain for routed pieces). */
export function likeThisIds(model: ModelState, view: ViewElement | null, el: BimElement): string[] {
  const pool: readonly BimElement[] = view ? viewLevelElements(model, view) : elementsOfKind(model.elements, el.kind)
  const domainOf = (e: BimElement): string | null => ('domain' in e && typeof e.domain === 'string' ? e.domain : null)
  return pool
    .filter(live)
    .filter((e) => (el.kind === 'part' ? e.kind === 'part' && e.typeId === el.typeId : e.kind === el.kind && domainOf(e) === domainOf(el)))
    .map((e) => e.id)
}

/** Hide only this element in this view: adds its id to the view's hiddenElementIds. */
export function hideElementInViewPatch(view: ViewElement, el: BimElement): { readonly hiddenElementIds: readonly string[] } {
  const hidden = view.props?.hiddenElementIds ?? []
  return { hiddenElementIds: hidden.includes(el.id) ? hidden : [...hidden, el.id] }
}

/** Hide category in view: the element's category added to the view's hidden categories; null when it has none this view can hide. */
export function hideInViewPatch(model: ModelState, view: ViewElement, el: BimElement): { readonly category: ViewCategory; readonly label: string; readonly hiddenCategories: readonly ViewCategory[] } | null {
  const category = elementViewCategory(model.elements, el)
  if (!category) return null
  const hidden = view.props?.hiddenCategories ?? []
  return { category, label: VIEW_CATEGORY_LABELS[category], hiddenCategories: hidden.includes(category) ? hidden : [...hidden, category] }
}

/** The element in words, for the menu's title ("SD-9", a part's type name, or its category). */
export function elementTitle(model: ModelState, el: BimElement): string {
  if ('mark' in el && typeof el.mark === 'string' && el.mark) return el.mark
  if (el.kind === 'part') {
    const type = model.elements[el.typeId]
    if (type?.kind === 'part_type') return type.definition.typeName
  }
  const category = elementViewCategory(model.elements, el)
  return category ? VIEW_CATEGORY_LABELS[category] : '模型构件'
}

const ZOOM_FIT: DrawingMenuItem = { id: 'zoom_fit', label: '缩放到合适大小', hint: 'F', groupStart: true }

export function drawingMenuItems(target: DrawingMenuTarget, ctx: DrawingMenuContext): DrawingMenu {
  if (target.kind === 'viewport') {
    const schedule = target.view.viewType === 'schedule'
    return {
      title: target.view.name,
      items: [
        { id: 'open_view', label: schedule ? '打开明细表' : '打开视图' },
        {
          id: 'remove_from_sheet',
          label: '从图纸移除…',
          hint: `${schedule ? '明细表' : '视图'}本身仍保留在“视图和图纸”中。`,
          ...(ctx.canEdit ? {} : { disabledReason: ctx.blockedReason }),
          confirm: { title: `将 ${target.view.name} 从本图纸移除？`, description: `${schedule ? '明细表' : '视图'}仍保留在“视图和图纸”中；仅移除其在本图纸上的位置。撤销可将其恢复。`, confirmLabel: '从图纸移除' },
        },
        ZOOM_FIT,
      ],
    }
  }
  if (target.kind === 'paper') {
    const items: DrawingMenuItem[] = []
    if (ctx.onSheet) items.push({ id: 'add_view', label: '添加视图…', ...(!ctx.canEdit ? { disabledReason: ctx.blockedReason } : ctx.canAddView ? {} : { disabledReason: ADD_VIEW_HOW }) })
    items.push({ ...ZOOM_FIT, groupStart: items.length > 0 })
    return { title: ctx.onSheet ? '图纸' : (ctx.view?.name ?? '图纸'), items }
  }

  const el = ctx.model.elements[target.elementId]
  if (!live(el)) return { title: '图纸', items: [{ ...ZOOM_FIT, groupStart: false }] }
  const title = elementTitle(ctx.model, el)
  const like = likeThisIds(ctx.model, ctx.view, el)
  const hide = ctx.view ? hideInViewPatch(ctx.model, ctx.view, el) : null
  const similar = similarStartFor(el)
  const hideElementWhy = !ctx.canEdit
    ? ctx.blockedReason
    : !ctx.view
      ? '双击图纸上的视图（或打开它）可更改其显示内容。'
      : ctx.view.props?.hiddenElementIds?.includes(el.id)
        ? `${title} 已在此视图中隐藏。`
        : null
  const hideWhy = !ctx.canEdit
    ? ctx.blockedReason
    : !ctx.view
      ? '双击图纸上的视图（或打开它）可更改其显示内容。'
      : !hide
        ? '此视图无法隐藏该构件的类别。'
        : ctx.view.props?.hiddenCategories?.includes(hide.category)
          ? `${hide.label} 已在此视图中隐藏。`
          : null
  const org = organizationOf(ctx.model)
  const elLocked = org.lockedElementIds.has(el.id)
  const elCat = elementViewCategory(ctx.model.elements, el)
  const catLocked = elCat ? org.lockedCategories.has(elCat) : false
  const catLabel = elCat ? VIEW_CATEGORY_LABELS[elCat] : null
  const similarWhy = !ctx.canEdit ? ctx.blockedReason : similar.kind === 'refused' ? similar.reason : !ctx.canCreateSimilar ? CREATE_SIMILAR_UNAVAILABLE : null
  return {
    title,
    items: [
      { id: 'properties', label: '属性', hint: '选中并显示其属性。', ...(ctx.canSelect ? {} : { disabledReason: SELECT_UNAVAILABLE }) },
      { id: 'select_like', label: '选择所有同类', hint: `此视图中共 ${like.length} 个`, ...(ctx.canSelect ? {} : { disabledReason: SELECT_UNAVAILABLE }) },
      { id: 'hide_element_in_view', label: '在视图中隐藏', hint: `仅在此视图中隐藏 ${title}。`, ...(hideElementWhy ? { disabledReason: hideElementWhy } : {}) },
      { id: 'hide_in_view', label: hide ? `隐藏类别（${hide.label}）` : '隐藏类别', ...(hide ? { hint: `在此视图中隐藏所有 ${hide.label}。` } : {}), ...(hideWhy ? { disabledReason: hideWhy } : {}) },
      {
        id: 'lock_element',
        label: elLocked ? '解锁构件' : '锁定构件',
        hint: elLocked ? `可再次更改 ${title}。` : `防止移动、编辑或删除 ${title}（包括智能体的操作）。`,
        groupStart: true,
        ...(ctx.canEdit ? {} : { disabledReason: ctx.blockedReason }),
      },
      ...(elCat && catLabel
        ? [
            {
              id: 'lock_category' as const,
              label: catLocked ? `解锁类别（${catLabel}）` : `锁定类别（${catLabel}）`,
              hint: catLocked ? `可再次更改所有 ${catLabel.toLowerCase()} 元素。` : `在整个模型中锁定所有 ${catLabel.toLowerCase()} 构件。`,
              ...(ctx.canEdit ? {} : { disabledReason: ctx.blockedReason }),
            },
          ]
        : []),
      { id: 'create_similar', label: '创建相似', hint: 'C S', groupStart: true, ...(similarWhy ? { disabledReason: similarWhy } : {}) },
      ZOOM_FIT,
    ],
  }
}
