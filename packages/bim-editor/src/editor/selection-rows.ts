import { headlineKindValue, lengthText, type BimElement, type UnitSystem } from '@permitzip/bim-kernel'
import { feetText } from './placement'

const MM_PER_INCH = 25.4

/** The kind's headline value with the label and unit its add-on gives it; `prefix` for a root kind's total. */
function headlineRow(el: BimElement, prefix = ''): [string, string] {
  const h = headlineKindValue(el)
  const label = h ? h.spec.label : '数值'
  return [prefix ? `${prefix}${label.toLowerCase()}` : label, h ? `${Math.round(h.value)} ${h.spec.unit}` : '—']
}

/** A run profile's size: whole inches (`14" × 10"`, `12" round`), or millimetres in a metric model (`356 × 254 mm`, `305 mm round`). */
export function profileSizeText(profile: { readonly shape: string; readonly width?: number; readonly height?: number; readonly diameter?: number }, units: UnitSystem = 'imperial'): string {
  if (units === 'metric') {
    if (profile.shape === 'rect') return `${lengthText(profile.width ?? 0, 'metric').replace(/ mm$/, '')} × ${lengthText(profile.height ?? 0, 'metric')}`
    return `${lengthText(profile.diameter ?? 0, 'metric')} round`
  }
  return profile.shape === 'rect' ? `${Math.round((profile.width ?? 0) / MM_PER_INCH)}" × ${Math.round((profile.height ?? 0) / MM_PER_INCH)}"` : `${Math.round((profile.diameter ?? 0) / MM_PER_INCH)}" round`
}

/** The Selection panel's title and rows for an element with no Inspector of its own, lengths in the model's units. */
export function selectionRows(el: BimElement, units: UnitSystem = 'imperial'): { title: string; rows: [string, string][] } {
  switch (el.kind) {
    case 'duct_segment': {
      const length = Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y)
      return { title: '送风管路', rows: [['尺寸', profileSizeText(el.profile, units)], ['长度', feetText(length, units)], headlineRow(el), ['构件', el.id]] }
    }
    case 'tap':
      return { title: '支管接管点', rows: [['干管上的位置', `${feetText(el.s, units)}（距起点）`], ['构件', el.id]] }
    case 'elbow':
      return { title: '弯头', rows: [['构件', el.id]] }
    case 'terminal':
      return { title: `散流器 ${el.mark}`, rows: [['类型', el.typeName], headlineRow(el), ['构件', el.id]] }
    case 'equipment':
      return { title: `${el.mark} — ${el.typeName}`, rows: [headlineRow(el, '总计'), ['构件', el.id]] }
    default:
      return { title: el.kind, rows: [['构件', el.id]] }
  }
}

