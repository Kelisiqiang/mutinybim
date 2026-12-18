import { Activity, Cable, Flame, Gauge, Network, PackagePlus, Route, Ruler, Thermometer, Wind, X } from 'lucide-react'
import type { HvacHeatmapMode } from './hvac-heatmap'
import { AIR_CONNECT_WORDS, SIZE_DUCTS_WORDS } from '@permitzip/bim-pack-mechanical/ui'
import { tradeTab } from '../ribbon/trade-tab'
import type { RibbonCommand, RibbonGroup, RibbonTab } from '../ribbon/types'

export interface MechanicalAction {
  readonly run: () => void
  /** Null when it runs; otherwise why not, in the operator's words. */
  readonly blocked: string | null
}

/** The Mechanical tab's actions (built by the Mechanical workflow host). */
export interface MechanicalRibbon {
  readonly routeDuct: MechanicalAction
  readonly placeEquipment: MechanicalAction
  /** Connect › To duct: the selected diffusers, grilles and units into the nearest duct of their system (a preview window, one undo). */
  readonly connectToDuct: MechanicalAction
  /** Analyze › Size ducts: every run of the selected air systems by each system's sizing rule (a preview window, one undo). */
  readonly sizeDucts: MechanicalAction
  /** Diagrams › Air schematic: the live air schematic view, drawn from the model's ducts. */
  readonly airSchematic: MechanicalAction
  /** Diagrams › Hydronic schematic: live closed-loop hydronic piping schematic (`hydronic_schematic`). */
  readonly hydronicSchematic?: MechanicalAction
  /** Diagrams › HVAC system schematic: live coupled air + hydronic + controls cutaway schematic (`hvac_system_schematic`). */
  readonly hvacSystemSchematic?: MechanicalAction
  /** Optional 3D HVAC space & duct color overlays (cooling/heating density, pressurization, velocity, critical path). */
  readonly hvacOverlay3d?: {
    readonly mode: HvacHeatmapMode
    readonly setMode: (mode: HvacHeatmapMode) => void
    readonly blocked: string | null
  }
}

const cmd = (id: string, label: string, icon: RibbonCommand['icon'], description: string, a: MechanicalAction, keywords: readonly string[]): RibbonCommand => ({ id, label, icon, description, keywords: [...keywords], disabledReason: a.blocked, run: a.run, testId: `ribbon-mechanical-${id}` })

/** Mechanical: the same trade tab pattern as Electrical and Plumbing. Ventilation and Kitchen heat join Analyze from the add-on's commands. */
export function mechanicalTab(m: MechanicalRibbon, select: RibbonGroup): RibbonTab {
  return tradeTab({
    id: 'mechanical',
    label: '机械',
    select,
    create: [
      {
        id: 'mechanical-create',
        label: '创建',
        commands: [
          cmd('route-duct', '绘制风管', Route, '绘制风管：送风、回风、排风、新风。转弯与分支时自动放入管件；绘制过程中即时核查标称墙体与净高限制', m.routeDuct, ['duct', 'route', 'draw', 'supply', 'return', 'exhaust']),
          cmd('place-equipment', '放置设备', PackagePlus, '从构件目录中放置机组、风机、散流器或百叶', m.placeEquipment, ['rtu', 'ahu', 'fan', 'diffuser', 'grille', 'register', 'equipment']),
        ],
      },
    ],
    connect: { id: 'mechanical-connect', label: '连接', commands: [cmd('connect-to-duct', AIR_CONNECT_WORDS.label, Cable, AIR_CONNECT_WORDS.description, m.connectToDuct, AIR_CONNECT_WORDS.keywords)] },
    analyze: {
      id: 'mechanical-analyze',
      label: '分析',
      commands: [
        cmd('size-ducts', SIZE_DUCTS_WORDS.label, Ruler, SIZE_DUCTS_WORDS.description, m.sizeDucts, SIZE_DUCTS_WORDS.keywords),
        ...(m.hvacOverlay3d
          ? [
              {
                id: 'hvac-overlay-3d',
                label:
                  m.hvacOverlay3d.mode === 'off'
                    ? '彩色叠加层'
                    : m.hvacOverlay3d.mode === 'cooling_density'
                      ? '叠加层：制冷'
                      : m.hvacOverlay3d.mode === 'heating_density'
                        ? '叠加层：制热'
                        : m.hvacOverlay3d.mode === 'pressurization'
                          ? '叠加层：压力'
                          : m.hvacOverlay3d.mode === 'duct_velocity'
                            ? '叠加层：风速'
                            : '叠加层：关键压降',
                icon: Thermometer,
                description: '切换可配置的 2D 图纸与 3D HVAC 彩色叠加层：空间（制冷/制热负荷密度、正压）与风管（风速 fpm、主导关键路径压降）',
                keywords: ['heatmap', 'color', 'gradient', 'cooling', 'heating', 'pressurization', 'velocity', 'critical path', 'esp', '3d'],
                disabledReason: m.hvacOverlay3d.blocked,
                pressed: m.hvacOverlay3d.mode !== 'off',
                children: [
                  { id: 'hvac-3d-cooling', label: '空间：制冷负荷密度 (Btu/h·ft²)', icon: Thermometer, description: '以伪彩色热梯度显示空间制冷负荷强度', pressed: m.hvacOverlay3d.mode === 'cooling_density', disabledReason: m.hvacOverlay3d.blocked, run: () => m.hvacOverlay3d?.setMode('cooling_density'), testId: 'ribbon-mechanical-hvac-3d-cooling' },
                  { id: 'hvac-3d-heating', label: '空间：制热负荷密度 (Btu/h·ft²)', icon: Flame, description: '以伪彩色热梯度显示空间制热负荷强度', pressed: m.hvacOverlay3d.mode === 'heating_density', disabledReason: m.hvacOverlay3d.blocked, run: () => m.hvacOverlay3d?.setMode('heating_density'), testId: 'ribbon-mechanical-hvac-3d-heating' },
                  { id: 'hvac-3d-pressurization', label: '空间：正压 (+/- CFM/ft²)', icon: Wind, description: '空间/区域的正压（暖）、中性、负压（冷）压力平衡，带目标冲突高亮', pressed: m.hvacOverlay3d.mode === 'pressurization', disabledReason: m.hvacOverlay3d.blocked, run: () => m.hvacOverlay3d?.setMode('pressurization'), testId: 'ribbon-mechanical-hvac-3d-pressurization' },
                  { id: 'hvac-3d-velocity', label: '风管：气流速度 (fpm)', icon: Gauge, description: '按气流速度 (fpm) 为风管着色，标记超过 1,200 fpm 的高速管路', pressed: m.hvacOverlay3d.mode === 'duct_velocity', disabledReason: m.hvacOverlay3d.blocked, run: () => m.hvacOverlay3d?.setMode('duct_velocity'), testId: 'ribbon-mechanical-hvac-3d-velocity' },
                  { id: 'hvac-3d-critical', label: '风管：关键路径与总压降', icon: Activity, description: '高亮显示决定所需风机压降 (in. w.g.) 的主导最高阻力风管路径', pressed: m.hvacOverlay3d.mode === 'duct_critical_path', disabledReason: m.hvacOverlay3d.blocked, run: () => m.hvacOverlay3d?.setMode('duct_critical_path'), testId: 'ribbon-mechanical-hvac-3d-critical' },
                  { id: 'hvac-3d-off', label: '隐藏 HVAC 彩色叠加层', icon: X, description: '清除 3D HVAC 空间/风管彩色叠加层', pressed: m.hvacOverlay3d.mode === 'off', disabledReason: m.hvacOverlay3d.blocked, run: () => m.hvacOverlay3d?.setMode('off'), testId: 'ribbon-mechanical-hvac-3d-off' },
                ],
                testId: 'ribbon-mechanical-hvac-overlay-3d',
              } satisfies RibbonCommand,
            ]
          : []),
      ],
    },
    documents: [
      {
        id: 'mechanical-diagrams',
        label: '图纸',
        commands: [
          cmd('air-schematic', '风系统示意图', Network, '每个空气系统从机组经干管与支管到每个散流器，标注尺寸与风量，由模型实时绘制；点击符号可在模型中选中对应构件', m.airSchematic, ['schematic', 'air', 'duct diagram', 'riser', 'cfm', 'diagram']),
          ...(m.hydronicSchematic
            ? [
                cmd(
                  'hydronic-schematic',
                  '水系统示意图',
                  Network,
                  '实时闭式水系统管路示意图（冷冻水、热水、冷凝器、制冷剂），含机房设备、水泵、盘管与控制联锁',
                  m.hydronicSchematic,
                  ['hydronic', 'chilled water', 'heating water', 'piping schematic', 'chiller', 'boiler', 'pump', 'diagram'],
                ),
              ]
            : []),
          ...(m.hvacSystemSchematic
            ? [
                cmd(
                  'hvac-system-schematic',
                  'HVAC 系统示意图',
                  Network,
                  '实时耦合的 HVAC 系统示意图：统一空气处理机组剖面图、区域末端、水系统中央机房与 DDC/VFD 控制',
                  m.hvacSystemSchematic,
                  ['hvac', 'system schematic', 'ahu', 'rtu', 'cutaway', 'controls', 'coupled', 'diagram'],
                ),
              ]
            : []),
        ],
      },
    ],
  })
}

const NOTHING = (): void => undefined

/** The Mechanical tab while the Mechanical tools load (or failed): every command off, saying why. */
export function waitingRibbon(reason: string): MechanicalRibbon {
  const off = { run: NOTHING, blocked: reason }
  return { routeDuct: off, placeEquipment: off, connectToDuct: off, sizeDucts: off, airSchematic: off }
}

/** This add-on's tabs by the ids in its `ADDON_UI` (`tabsFrom`). */
export const TABS = { mechanical: mechanicalTab }
