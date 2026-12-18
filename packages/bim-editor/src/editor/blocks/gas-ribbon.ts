import { Flame } from 'lucide-react'
import { type BlockTableInput } from '@permitzip/bim-kernel'
import { GAS_TABLE_TITLE } from '@permitzip/bim-pack-plumbing'
import type { RibbonCommand } from '../ribbon/types'

/**
 * Sheet tab › Figures › Gas schedule: the live gas schedule (each gas load's
 * input, what it adds to the project, cfh at the gas system's heating value,
 * the counted total), beside Load summary, Ventilation and Pressurization.
 * The same block a report shows; frozen at issue like every block.
 */

export function gasScheduleCommand(place: (() => void) | null | undefined, editBlocked: string | null): RibbonCommand {
  return {
    id: 'sheet-gas-schedule',
    label: '燃气明细表',
    icon: Flame,
    description: '在图纸上放置实时燃气明细表：每个燃气负荷与器具及其 MBH 输入、对项目总和的贡献、按燃气热值计的 cfh，以及电表选型所用的计入总计；随每次编辑更新，图纸集发布时冻结',
    keywords: ['gas', 'mbh', 'cfh', 'gas load', 'meter', 'appliance', 'schedule', 'table', 'block'],
    disabledReason: place ? editBlocked : '打开图纸以放置燃气明细表：视图与图纸 › 一张图纸。',
    ...(place ? { run: place } : {}),
    testId: 'ribbon-sheet-gas-schedule',
  }
}

/** The block Gas schedule places: the whole model, or one level's gas loads. Zones are refused (devices carry no zone). */
export function gasScheduleBlock(scope: Exclude<Extract<BlockTableInput, { scope: unknown }>['scope'], { kind: 'zone' }>) {
  return { template: 'Gas schedule', title: GAS_TABLE_TITLE, table: { kind: 'gas' as const, scope } }
}
