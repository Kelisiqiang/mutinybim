import { Fan, Flame, TableProperties, Thermometer } from 'lucide-react'
import { DEFAULT_FIELD_BLOCK_WIDTH_MM, sheetPaper, type ElementId, type Sheet, type Vec2 } from '@permitzip/bim-kernel'
import type { RibbonCommand } from '../ribbon/types'
import { newId, type SubmitCommand } from '../views-sheets/types'
import { VENTILATION_TABLE_TITLE, ZONE_VENTILATION_TEMPLATE, ZONE_VENTILATION_TITLE, type VentilationScope } from './pack'

/**
 * Ribbon commands for ventilation, as shapes the ui builder mounts:
 * Mechanical › Analyze › Ventilation opens the panel;
 * Sheet tab › Figures › Ventilation table places the live table on the open
 * sheet, beside Load summary. Each carries the reason it is disabled.
 */

export function ventilationPanelCommand(tabId: string, open: (() => void) | null, blocked: string | null): RibbonCommand {
  return {
    id: `${tabId}-ventilation`,
    label: '通风',
    icon: Fan,
    description: '并排展示每个空间在 IMC 与 ASHRAE 62.1 下的新风与排风量 (Vbz, Voz)，采用规范标记为 governing，并以服务各区域的机组对照各区域',
    keywords: ['outdoor air', 'oa', 'vbz', 'voz', 'imc 403', 'ashrae 62.1', 'exhaust', 'ventilation schedule', 'fresh air'],
    disabledReason: open ? blocked : '模型仍在加载中。',
    ...(open ? { run: open } : {}),
    testId: `ribbon-${tabId}-ventilation`,
  }
}

export function thermalLoadsPanelCommand(open: (() => void) | null, blocked: string | null): RibbonCommand {
  return {
    id: 'model-thermal-loads',
    label: '热工与负荷',
    icon: Thermometer,
    description: '场地设计日结合实时 ASHRAE 湿空气计算，3D 围护与凸性审查，空间/区域 HVAC 冷负荷与热负荷，以及多区域 ASHRAE 62.1 Ev',
    keywords: ['thermal', 'hvac loads', 'cooling', 'heating', 'energyplus', 'psychrometrics', 'design day', 'wwr', 'envelope', 'convex'],
    disabledReason: open ? blocked : '模型仍在加载中。',
    ...(open ? { run: open } : {}),
    testId: 'ribbon-model-thermal-loads',
  }
}

export function kitchenHeatPanelCommand(open: (() => void) | null, blocked: string | null): RibbonCommand {
  return {
    id: 'model-kitchen-heat',
    label: '厨房热负荷…',
    icon: Flame,
    description: '各空间因厨房设备获得的热量，来自公司或项目的厨房热表（附引用），或添加该表的入口',
    keywords: ['kitchen', 'heat gain', 'fryer', 'range', 'appliance', 'sensible', 'latent', 'btu', 'lookup table', 'loads'],
    disabledReason: open ? blocked : '模型仍在加载中。',
    ...(open ? { run: open } : {}),
    testId: 'ribbon-model-kitchen-heat',
  }
}

export function ventilationTableCommand(place: (() => void) | null | undefined, editBlocked: string | null): RibbonCommand {
  return {
    id: 'sheet-ventilation-table',
    label: '通风明细表',
    icon: TableProperties,
    description: '将实时通风明细表放到图纸上：按 governing 规范列出各空间与区域的新风与排风量，随每次编辑更新，图纸签发后冻结',
    keywords: ['ventilation schedule', 'outdoor air', 'imc', 'ashrae 62.1', 'block', 'table', 'oa'],
    disabledReason: place ? editBlocked : '请先打开一张图纸放置通风明细表：「视图与图纸 › 某张图纸」。',
    ...(place ? { run: place } : {}),
    testId: 'ribbon-sheet-ventilation-table',
  }
}

/** Where a new table lands when nobody picked a spot: the top-left quarter, clear of the title block. */
export function ventilationTableCorner(sheet: Sheet): Vec2 {
  const paper = sheetPaper(sheet)
  return { x: Math.round(Math.max(0, Math.min(paper.x / 8, paper.x - DEFAULT_FIELD_BLOCK_WIDTH_MM))), y: Math.round(paper.y / 8) }
}

/** One table block for a scope (the block spec's `table`, blocks/table-spec.ts). */
export function ventilationTableBlock(scope: VentilationScope) {
  return { template: 'Ventilation table', title: VENTILATION_TABLE_TITLE, table: { kind: 'ventilation' as const, scope } }
}

/**
 * Sheet › Figures › Ventilation table, today: one zone's summary as an
 * ordinary field block (works once the ventilation field provider is
 * registered). Returns the new item id, or the refusal in words.
 */
export function placeZoneVentilation(sheet: Sheet, zoneId: ElementId, submit: SubmitCommand, at: Vec2 = ventilationTableCorner(sheet)): { readonly itemId: string } | { readonly refusal: string } {
  const itemId = newId('blk')
  const refusal = submit({ type: 'add_field_block', itemId, sheetId: sheet.id, at, block: { template: ZONE_VENTILATION_TEMPLATE, title: ZONE_VENTILATION_TITLE, subjectId: zoneId } }, 'place zone ventilation')
  return refusal ? { refusal } : { itemId }
}
