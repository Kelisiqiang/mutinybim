import { BatteryCharging, Box, Cable, CircleDot, ClipboardCheck, Factory, Gauge, Layers, LayoutGrid, Library, Lightbulb, Moon, Network, Plug, PlugZap, Power, Repeat, Scale, Server, SquareStack, Sun, Sunset, Table2, TableProperties, ToggleLeft, Unplug, Waypoints, X, Zap } from 'lucide-react'
import type { SceneLightingPreset } from '@permitzip/bim-viewer-3d'
import type { RibbonCommand, RibbonGroup, RibbonTab } from '../ribbon/types'
import { tradeTab } from '../ribbon/trade-tab'
import type { ScheduleChoice } from './schedules/schedule-plan'
import type { ScheduleAction } from './schedules/use-schedule-workflow'
import type { DockDeclaration } from '../contributions/types'
import { dockChildren } from '../schedule-tab/dock'
import type { PhotometricsHeatmapMode } from './photometrics-heatmap'

/** The starter types the Electrical tab places (packages/bim-kernel/src/library). */
export const ELECTRICAL_PLACE_TYPES = {
  receptacle: 'builtin:duplex-receptacle@1',
  light: 'builtin:troffer-2x4-led@1',
  switch: 'builtin:switch-single-pole@1',
  switch_3way: 'builtin:switch-three-way@1',
  switch_4way: 'builtin:switch-four-way@1',
  switch_dimmer: 'builtin:switch-dimmer@1',
  occ_sensor: 'builtin:occupancy-sensor-ceiling@1',
  daylight_sensor: 'builtin:daylight-sensor@1',
  junction_box: 'builtin:junction-box-4sq@1',
  equipment_1p: 'builtin:equipment-connection-1p@1',
  equipment_2p: 'builtin:equipment-connection-2p@1',
  equipment_3p: 'builtin:equipment-connection-3p@1',
  panel_208: 'builtin:panelboard-225@1',
  panel_480: 'builtin:panelboard-225-480@1',
  switchboard: 'builtin:switchboard-800-480@1',
  transformer: 'builtin:transformer-75kva@1',
  receptacle_quad: 'builtin:quad-receptacle@1',
  receptacle_gfci: 'builtin:gfci-receptacle@1',
  receptacle_counter: 'builtin:countertop-receptacle@1',
  receptacle_floor: 'builtin:floor-receptacle@1',
  receptacle_ceiling: 'builtin:ceiling-receptacle@1',
  downlight: 'builtin:downlight-6-led@1',
  light_emergency: 'builtin:troffer-2x4-led-em@1',
  exit_sign: 'builtin:exit-sign-led@1',
  linear_pendant: 'builtin:linear-pendant-led@1',
  exit_combo: 'builtin:exit-combo-wall-pack@1',
  exterior_wall_pack: 'builtin:exterior-wall-pack-led@1',
  panel_208_mcb: 'builtin:panelboard-225-mcb@1',
  panel_480_mcb: 'builtin:panelboard-225-480-mcb@1',
  panel_unit: 'builtin:panelboard-125-208-1ph@1',
  switchboard_sections: 'builtin:switchboard-sections-1600-480@1',
  transformer_45: 'builtin:transformer-45kva@1',
  transformer_112: 'builtin:transformer-112_5kva@1',
  generator: 'builtin:generator-150kw-480@1',
  ats: 'builtin:ats-400-480@1',
  meter: 'builtin:ct-cabinet-meter-800-480@1',
  tap_box: 'builtin:tap-box-1200-480@1',
  disconnect_nf_30: 'builtin:disconnect-nf-30-480@1',
  disconnect_nf_60: 'builtin:disconnect-nf-60-480@1',
  disconnect_fused_60: 'builtin:disconnect-fused-60-480@1',
  disconnect_fused_100: 'builtin:disconnect-fused-100-480@1',
} as const

export type ElectricalPlaceKind = keyof typeof ELECTRICAL_PLACE_TYPES

/** What is selected, as the Circuit tab cares: loads that can go on a circuit, and distribution equipment. */
export interface ElectricalSelection {
  readonly label: string
  /** Devices and equipment with a power connector (not panels). */
  readonly loads: number
  /** Loads already on a circuit. */
  readonly circuited: number
  /** Panelboards, switchboards and transformers. */
  readonly panels: number
  /** Equipment selected that needs a field filled in before it can be circuited or fed. */
  readonly unready?: number
}

export interface ElectricalAction {
  readonly run: () => void
  readonly blocked: string | null
}

/** The Electrical tab's state and actions (built by useElectricalWorkflow). Each `…Blocked` is null when it runs, else why not. */
export interface ElectricalRibbon {
  readonly place: (kind: ElectricalPlaceKind) => void
  readonly placeBlocked: string | null
  readonly addToCircuit: () => void
  readonly addBlocked: string | null
  readonly editCircuit: () => void
  readonly editBlocked: string | null
  readonly editControls?: ElectricalAction
  readonly removeFromCircuit: () => void
  readonly removeBlocked: string | null
  readonly feedPanel: () => void
  readonly feedBlocked: string | null
  readonly openPanelView: () => void
  readonly panelViewBlocked: string | null
  /** Findings, phase balancing and room templates: shown once wired (each `run` + why it can't). */
  readonly check?: ElectricalAction
  readonly balance?: ElectricalAction
  readonly templates?: ElectricalAction
  /** Schedules group: make a live schedule of this kind (`blockedFor` null when it can be made, else why not). */
  readonly schedules?: ScheduleAction
  /** Open (or make) the live diagram of a kind: drawn from the model, kept up to date (diagrams/). */
  readonly diagram?: { readonly open: (kind: 'one_line' | 'electrical_riser' | 'controls_diagram') => void; readonly blocked: string | null }
  /** Connection types, feeder types and room templates (the project's electrical catalog). */
  readonly types?: ElectricalAction
  /** One entry per docked record (the add-on's `docks` declaration), each opened beside the plan. */
  readonly docked?: { readonly addon: string; readonly dock: DockDeclaration; readonly list: readonly { readonly id: string; readonly name: string }[]; readonly open: (id: string) => void }
  /** Continue circuit: every device placed while it is on joins the picked circuit (Esc or Stop ends it). */
  readonly continueCircuit?: ElectricalAction
  /** Propose receptacles in rooms the person picks (NEC 210.52 or a density preset); preview, then accept all or some. */
  readonly propose?: ElectricalAction
  /** Early service size from a pasted equipment list (NEC 220); changes nothing in the model. */
  readonly serviceSize?: ElectricalAction
  /** Place a starter service (meter, main, distribution, panels) from a service size; the one-line then draws it. */
  readonly serviceLayout?: ElectricalAction
  /** Toggle 3D photometric heatmaps and real-time Evening/Night/Blackout lighting renders in the 3D viewer. */
  readonly photometrics3d?: {
    readonly mode: PhotometricsHeatmapMode
    readonly setMode: (mode: PhotometricsHeatmapMode) => void
    readonly lightingPreset?: SceneLightingPreset
    readonly setLightingPreset?: (preset: SceneLightingPreset) => void
    readonly blocked: string | null
  }
  readonly selection: ElectricalSelection | null
}

function scheduleCommand(s: ScheduleAction, kind: ScheduleChoice, label: string, icon: RibbonCommand['icon'], description: string, testId: string, keywords: string[] = []): RibbonCommand {
  return { id: `schedule-${kind}`, label, icon, description, keywords, disabledReason: s.blockedFor(kind), run: () => s.run(kind), testId }
}

function schedulesGroup(s: ScheduleAction): RibbonGroup {
  return {
    id: 'electrical-schedules',
    label: '明细表',
    commands: [
      scheduleCommand(s, 'panel', '配电箱明细表', Table2, '所选配电箱（或所选器件所在配电箱）的实时配电箱明细表，放置到图纸上', 'ribbon-electrical-panel-schedule', ['panel schedule', 'switchboard schedule', 'load schedule', 'circuits']),
      scheduleCommand(s, 'feeder', '馈线明细表', Table2, '模型中每条馈线类型及其导体与导管，放置到图纸上', 'ribbon-electrical-feeder-schedule', ['feeders', 'conductors', 'wire']),
      {
        id: 'more-schedules',
        label: '更多明细表',
        icon: TableProperties,
        description: '连接类型、设备连接及机械设备及其回路',
        keywords: ['schedule'],
        children: [
          scheduleCommand(s, 'lighting_controls', '照明控制明细表', Table2, '每个开关/控制区域：控制器、负载、协议、回路、应急模式与顺序', 'ribbon-electrical-lighting-controls-schedule', ['controls', 'switching', 'switch leg', 'dimming', 'zones']),
          scheduleCommand(s, 'photometric_summary', '光效汇总明细表', Sun, '各房间正常照度（平均/最小/最大 fc、最大:最小比、ASHRAE 90.1 LPD）及达标与否', 'ribbon-electrical-photometric-summary-schedule', ['photometrics', 'footcandles', 'illuminance', 'ies', 'lpd']),
          scheduleCommand(s, 'egress_lighting_compliance', '疏散照明合规', BatteryCharging, 'NFPA 101 §7.9.2.1 / IBC §1008.3.5 初始及 90 分钟地面平面应急疏散合规', 'ribbon-electrical-egress-compliance-schedule', ['egress', 'emergency', 'nfpa 101', 'ibc', '90 min']),
          scheduleCommand(s, 'connection_types', '连接类型', Table2, '按类型与负载分组的器件', 'ribbon-electrical-connection-types-schedule', ['devices', 'receptacles']),
          scheduleCommand(s, 'equipment_connections', '设备连接', Table2, '硬接线设备及其 MCA、MOCP 与实时回路', 'ribbon-electrical-equipment-connections-schedule', ['mca', 'mocp', 'disconnect']),
          scheduleCommand(s, 'mechanical_equipment', '机械设备（含电气）', Table2, '机械设备清单及其电压、MCA、MOCP 与所属回路', 'ribbon-electrical-mechanical-schedule', ['rtu', 'hvac', 'cross trade']),
        ],
        testId: 'ribbon-electrical-more-schedules',
      },
    ],
  }
}

function placeCommand(e: ElectricalRibbon, kind: ElectricalPlaceKind, label: string, icon: RibbonCommand['icon'], description: string, keywords: string[] = []): RibbonCommand {
  return { id: `place-${kind}`, label, icon, description, keywords, disabledReason: e.placeBlocked, run: () => e.place(kind), testId: `ribbon-electrical-place-${kind.replace(/_/g, '-')}` }
}

function placeGroup(e: ElectricalRibbon): RibbonGroup {
  return {
    id: 'electrical-place',
    label: '放置',
    commands: [
      {
        id: 'place-device',
        label: '器件',
        icon: Plug,
        description: '放置插座、灯具、开关、接线盒或硬接线设备连接，然后在平面图或 3D 模型中点击',
        keywords: ['receptacle', 'outlet', 'light', 'fixture', 'switch', 'junction box', 'equipment connection', 'disconnect', 'power'],
        disabledReason: e.placeBlocked,
        children: [
          placeCommand(e, 'receptacle', '插座', Plug, '20 A 双联插座，120 V，180 VA', ['outlet', 'duplex', 'plug']),
          placeCommand(e, 'receptacle_quad', '插座，四联', Plug, '一个底盒内两个双联，360 VA', ['fourplex', 'double duplex']),
          placeCommand(e, 'receptacle_gfci', '插座，漏电保护', Plug, '漏电保护双联插座', ['ground fault', 'gfi', 'wet']),
          placeCommand(e, 'receptacle_counter', '插座，台面', Plug, '台面上方 42 英寸高的漏电保护插座', ['kitchen', 'counter', 'break room']),
          placeCommand(e, 'receptacle_floor', '插座，地埋盒', Plug, '地埋盒内的双联插座', ['floor', 'poke-thru']),
          placeCommand(e, 'receptacle_ceiling', '插座，吸顶', Plug, '吸顶安装的双联插座', ['ceiling', 'projector']),
          placeCommand(e, 'light', '灯具', Lightbulb, '2x4 LED 灯盘，277 V', ['fixture', 'luminaire', 'troffer', 'lighting']),
          placeCommand(e, 'downlight', '筒灯', Lightbulb, '6 英寸 LED 筒灯，277 V', ['can', 'recessed']),
          placeCommand(e, 'light_emergency', '灯具，应急电池', BatteryCharging, '带应急电池的 2x4 灯盘', ['emergency', 'egress', 'em']),
          placeCommand(e, 'exit_sign', '疏散指示灯', BatteryCharging, '带电池的 LED 疏散指示灯', ['exit', 'egress']),
          placeCommand(e, 'linear_pendant', '线型吊灯，4 英尺', Lightbulb, '4 英尺直接/间接 LED 吊灯（4200 lm，36 W）', ['pendant', 'suspended', 'linear', 'ies']),
          placeCommand(e, 'exit_combo', '疏散/应急组合', BatteryCharging, '疏散指示灯配双 LED 应急疏散头（450 lm）', ['exit', 'combo', 'egress', 'emergency']),
          placeCommand(e, 'exterior_wall_pack', '室外壁挂灯', Sun, '全截光室外 LED 疏散放电壁灯（1800 lm）', ['exterior', 'wall pack', 'sconce', 'exit discharge']),
          placeCommand(e, 'switch', '开关', ToggleLeft, '单极开关（自动吸附并旋转到墙面）', ['light switch', 'toggle']),
          placeCommand(e, 'switch_3way', '开关，三联', ToggleLeft, '三联开关（$3）用于多点控制', ['3-way', 'traveler', 'switch']),
          placeCommand(e, 'switch_4way', '开关，四联', ToggleLeft, '四联中间开关（$4）', ['4-way', 'switch']),
          placeCommand(e, 'switch_dimmer', '开关，调光', ToggleLeft, '0-10V / LED 墙面调光器（$D）', ['dimmer', '0-10v', 'switch']),
          placeCommand(e, 'occ_sensor', '人体感应传感器，吸顶', CircleDot, '吸顶双技术有人/无人传感器（OS）', ['occupancy', 'vacancy', 'sensor', 'controls']),
          placeCommand(e, 'daylight_sensor', '采光传感器，吸顶', CircleDot, '吸顶 0-10V 采光传感传感器（DS）', ['daylight', 'photocell', 'sensor', 'controls']),
          placeCommand(e, 'junction_box', '接线盒', Box, '4 英寸见方接线盒', ['j-box', 'jbox']),
          placeCommand(e, 'equipment_1p', '设备连接，120 V', PlugZap, '硬接线连接，单极：按铭牌设置其负荷与断路器', ['hardwired', 'disconnect', 'equipment']),
          placeCommand(e, 'equipment_2p', '设备连接，208 V 双极', PlugZap, '硬接线连接，双极', ['hardwired', 'water heater', 'equipment']),
          placeCommand(e, 'equipment_3p', '设备连接，三相', PlugZap, '硬接线连接，三极：将电压设为 208 或 480', ['hardwired', 'motor', 'equipment']),
        ],
        testId: 'ribbon-electrical-device',
      },
      {
        id: 'place-panel',
        label: '配电箱',
        icon: Server,
        description: '放置配电箱或配电板；在其属性中命名（L1、H1、MDP）使回路显示为 L1-3',
        keywords: ['panelboard', 'switchboard', 'mdp', 'distribution', 'load center'],
        disabledReason: e.placeBlocked,
        children: [
          placeCommand(e, 'panel_208', '配电箱 120/208 V', Server, '225 A，42 回路，主接线端子', ['208', 'lighting panel', 'receptacle panel']),
          placeCommand(e, 'panel_480', '配电箱 277/480 V', Server, '225 A，42 回路，主接线端子', ['480', 'h panel']),
          placeCommand(e, 'panel_208_mcb', '配电箱 120/208 V，带总断路器', Server, '225 A 总断路器，42 回路', ['mcb', 'main breaker']),
          placeCommand(e, 'panel_480_mcb', '配电箱 277/480 V，带总断路器', Server, '225 A 总断路器，42 回路', ['mcb', 'main breaker']),
          placeCommand(e, 'panel_unit', '单元配电箱 120/208 V 单相', Server, '125 A 总断路器，30 回路：住宅单元', ['apartment', 'unit', 'load center', 'residential']),
          placeCommand(e, 'switchboard', '配电板 277/480 V', SquareStack, '800 A 总断路器，30 位', ['mdp', 'main distribution', 'service']),
          placeCommand(e, 'switchboard_sections', '配电板，分段', SquareStack, '1600 A，3 段（在属性中设置段数）', ['msb', 'main switchboard', 'sections']),
        ],
        testId: 'ribbon-electrical-panel',
      },
      placeCommand(e, 'transformer', '变压器', Zap, '75 kVA 干式变压器，480 V 转 208Y/120 V：由 480 V 断路器供电，再由此向 208 V 配电箱供电', ['step down', 'xfmr', 'kva']),
      {
        id: 'place-equipment',
        label: '设备',
        icon: Factory,
        description: '放置发电机、转换开关、电表与 CT 柜、分支箱、隔离开关或其他容量的变压器',
        keywords: ['generator', 'ats', 'transfer switch', 'meter', 'ct cabinet', 'tap box', 'disconnect', 'safety switch'],
        disabledReason: e.placeBlocked,
        children: [
          placeCommand(e, 'generator', '发电机', Power, '150 kW 柴油，480Y/277 V：由其为转换开关的应急侧供电', ['genset', 'standby', 'emergency']),
          placeCommand(e, 'ats', '转换开关', Repeat, '400 A，四极：正常侧由断路器供电、应急侧由发电机供电', ['ats', 'automatic transfer']),
          placeCommand(e, 'meter', '电表与 CT 柜', Gauge, '800 A，480Y/277 V：位于公用与主配电板之间', ['ct', 'utility meter', 'service']),
          placeCommand(e, 'tap_box', '分支箱', Gauge, '1200 A，480Y/277 V，无断路器：馈线在此由进线分支', ['tap can', 'wireway', 'gutter', 'service', 'fire pump']),
          placeCommand(e, 'disconnect_nf_30', '隔离开关，无熔丝 30 A', Unplug, 'NEMA 3R，用于屋面设备', ['safety switch', 'nf', 'rooftop']),
          placeCommand(e, 'disconnect_nf_60', '隔离开关，无熔丝 60 A', Unplug, 'NEMA 1', ['safety switch', 'nf']),
          placeCommand(e, 'disconnect_fused_60', '隔离开关，带熔丝 60 A', Unplug, '40 A 熔丝，NEMA 1', ['safety switch', 'fused']),
          placeCommand(e, 'disconnect_fused_100', '隔离开关，带熔丝 100 A', Unplug, '80 A 熔丝，NEMA 3R', ['safety switch', 'fused']),
          placeCommand(e, 'transformer_45', '变压器 45 kVA', Zap, '480 V 转 208Y/120 V', ['xfmr']),
          placeCommand(e, 'transformer_112', '变压器 112.5 kVA', Zap, '480 V 转 208Y/120 V', ['xfmr']),
        ],
        testId: 'ribbon-electrical-equipment',
      },
    ],
  }
}

function circuitCommands(e: ElectricalRibbon): RibbonCommand[] {
  const onCircuit = (e.selection?.circuited ?? 0) > 0
  return [
    {
      id: 'add-to-circuit',
      label: onCircuit && e.selection?.loads === e.selection?.circuited ? '更改回路' : '加入回路',
      icon: Cable,
      description: '将所选对象接入回路：选择配电箱，系统自动选择相位最均衡的空闲槽位',
      keywords: ['circuit', 'home run', 'branch circuit', 'assign', 'panel'],
      disabledReason: e.addBlocked,
      run: e.addToCircuit,
      testId: 'ribbon-electrical-add-to-circuit',
    },
    {
      id: 'edit-circuit',
      label: '编辑回路',
      icon: Waypoints,
      description: '更改所选器件的回路：其槽位、断路器、导线及所接内容',
      keywords: ['breaker', 'wire', 'slot', 'move circuit', 'remove device'],
      disabledReason: e.editBlocked,
      run: e.editCircuit,
      testId: 'ribbon-electrical-edit-circuit',
    },
    ...(e.editControls
      ? [
          {
            id: 'edit-controls',
            label: '编辑控制',
            icon: ToggleLeft,
            description: '指定照明/插座回路的开关分线（a、b）、控制接线协议（线电压、0-10V、DALI）及应急照明模式',
            keywords: ['switch leg', 'controls', 'lighting control', '0-10v', 'dali', 'dimmer', 'sensor', 'emergency', 'zone'],
            disabledReason: e.editControls.blocked,
            run: e.editControls.run,
            testId: 'ribbon-electrical-edit-controls',
          } satisfies RibbonCommand,
        ]
      : []),
    {
      id: 'feed-panel',
      label: '馈电给配电箱',
      icon: Unplug,
      description: '从另一配电箱或配电板中的断路器向所选配电箱或变压器供电',
      keywords: ['feeder', 'supply from', 'fed from', 'sub-feed', 'transformer'],
      disabledReason: e.feedBlocked,
      run: e.feedPanel,
      testId: 'ribbon-electrical-feed-panel',
    },
  ]
}

function continueCircuitCommand(a: ElectricalAction): RibbonCommand {
  return {
    id: 'continue-circuit',
    label: '连续回路',
    icon: Repeat,
    description: '选择一个配电箱和一个回路（或新建），此后放置的每个器件都加入该回路；按 Esc 或「停止」结束',
    keywords: ['keep adding', 'circuit while placing', 'daisy chain', 'home run', 'place on circuit'],
    disabledReason: a.blocked,
    run: a.run,
    testId: 'ribbon-electrical-continue-circuit',
  }
}

function diagramsGroup(d: NonNullable<ElectricalRibbon['diagram']>): RibbonGroup {
  return {
    id: 'electrical-diagrams',
    label: '图纸',
    commands: [
      { id: 'one-line-diagram', label: '单线图', icon: Network, description: '实时单线图：由你的配电箱和馈线绘制，其变动时重绘；可像任何视图一样放置到图纸上', keywords: ['single line', 'sld', 'one line', 'riser', 'distribution', 'feeder'], disabledReason: d.blocked, run: () => d.open('one_line'), testId: 'ribbon-electrical-one-line' },
      { id: 'electrical-riser', label: '竖向系统图', icon: Network, description: '实时电气竖向系统图：同一批设备和馈线按楼层绘制', keywords: ['riser', 'vertical', 'floors'], disabledReason: d.blocked, run: () => d.open('electrical_riser'), testId: 'ribbon-electrical-riser' },
      { id: 'lighting-controls-diagram', label: '照明控制图', icon: ToggleLeft, description: '实时照明控制图：配电箱、开关区域、协议（线电压、0-10V、DALI）、控制器、灯具及应急模式', keywords: ['controls', 'switching', 'lighting control', 'dimming', 'zones', 'diagram'], disabledReason: d.blocked, run: () => d.open('controls_diagram'), testId: 'ribbon-electrical-controls-diagram' },
    ],
  }
}

/** Electrical: on every project's Building Model, whether or not anything electrical is in it yet. Same pattern as every trade's tab (ribbon/trade-tab.ts). */
export function electricalTab(e: ElectricalRibbon, select: RibbonGroup): RibbonTab {
  return tradeTab({
    id: 'electrical',
    label: '电气',
    select,
    create: [placeGroup(e)],
    connect: { id: 'electrical-circuit', label: '回路', commands: [...circuitCommands(e), ...(e.continueCircuit ? [continueCircuitCommand(e.continueCircuit)] : [])] },
    analyze: {
      id: 'electrical-panels',
      label: '配电箱',
      commands: [
        {
          id: 'panel-view',
          label: '配电箱视图',
          icon: CircleDot,
          description: '实时配电箱明细表：按相位列出每个槽位、其回路、断路器和负荷',
          keywords: ['panel schedule', 'slots', 'breakers', 'loads'],
          disabledReason: e.panelViewBlocked,
          run: e.openPanelView,
          testId: 'ribbon-electrical-panel-view',
          // One entry per docked record opens its schedule beside the plan.
          ...(e.docked && e.docked.list.length > 0 ? { split: true, children: dockChildren(e.docked.addon, e.docked.dock, CircleDot, e.docked.list, e.docked.open) } : {}),
        },
        ...(e.check ? [{ id: 'electrical-check', label: '检查', icon: ClipboardCheck, description: '需要关注的事项：无回路器件、电压不匹配、过载或不平衡的配电箱', keywords: ['findings', 'errors', 'uncircuited', 'overloaded', 'unbalanced', 'audit'], disabledReason: e.check.blocked, run: e.check.run, testId: 'ribbon-electrical-check' }] : []),
        ...(e.balance ? [{ id: 'electrical-balance', label: '平衡相位', icon: Scale, description: '建议调换槽位以均衡 A、B、C 相的负荷；由你选择应用哪些', keywords: ['rebalance', 'phase balance', 'load balance'], disabledReason: e.balance.blocked, run: e.balance.run, testId: 'ribbon-electrical-balance' }] : []),
        ...(e.photometrics3d
          ? [
              {
                id: 'electrical-photometrics-3d',
                label:
                  e.photometrics3d.mode === 'off'
                    ? '光效 3D'
                    : e.photometrics3d.mode === 'normal'
                      ? '3D：正常照度'
                      : e.photometrics3d.mode === 'normal_simplified'
                        ? '3D：简化照度'
                        : e.photometrics3d.mode === 'surfaces'
                          ? '3D：作业面'
                          : e.photometrics3d.mode === 'site'
                            ? '3D：场地照度'
                            : '3D：疏散照度',
                icon: Sun,
                description: '切换 3D 光效热力图（详细、简化、作业面与 3D 楼梯、紧急疏散），或以傍晚、夜间和停电模式渲染实时灯具照明',
                keywords: ['photometrics', 'heatmap', 'footcandles', 'egress', 'illuminance', 'ies', '3d', 'night', 'evening', 'blackout', 'surfaces', 'stairs'],
                disabledReason: e.photometrics3d.blocked,
                pressed:
                  e.photometrics3d.mode !== 'off' ||
                  e.photometrics3d.lightingPreset === 'evening' ||
                  e.photometrics3d.lightingPreset === 'night' ||
                  e.photometrics3d.lightingPreset === 'night_blackout' ||
                  e.photometrics3d.lightingPreset === 'night_blackout_90min',
                children: [
                  { id: 'photometrics-3d-normal', label: '正常照度（详细：材质与家具）', icon: Sun, description: '维持照度热力图，采用材质库反射率、玻璃透射率、家具阴影及 3D 楼梯踏步', pressed: e.photometrics3d.mode === 'normal', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setMode('normal'), testId: 'ribbon-electrical-photometrics-3d-normal' },
                  { id: 'photometrics-3d-simplified', label: '正常照度（简化空间面）', icon: LayoutGrid, description: '干净的空房间 30 英寸工作面热力图（默认 80/50/20，忽略家具）', pressed: e.photometrics3d.mode === 'normal_simplified', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setMode('normal_simplified'), testId: 'ribbon-electrical-photometrics-3d-simplified' },
                  { id: 'photometrics-3d-surfaces', label: '作业面与 3D 楼梯', icon: Layers, description: '在厨房台面、中岛、操作台、洗手台及升起的 3D 楼梯踏步上精细的 1 英尺网格', pressed: e.photometrics3d.mode === 'surfaces', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setMode('surfaces'), testId: 'ribbon-electrical-photometrics-3d-surfaces' },
                  { id: 'photometrics-3d-egress', label: '紧急疏散（NFPA 101 + 3D 楼梯）', icon: BatteryCharging, description: '按 NFPA 101 §7.9.2.1 的楼层平面与 3D 楼梯踏步紧急疏散热力图（合格/不合格）', pressed: e.photometrics3d.mode === 'egress', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setMode('egress'), testId: 'ribbon-electrical-photometrics-3d-egress' },
                  { id: 'photometrics-3d-site', label: '室外场地（IES RP-8 / 暗夜天空）', icon: Sun, description: '室外停车场、行车道与人行道的照度热力图，含 3D 建筑阴影', pressed: e.photometrics3d.mode === 'site', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setMode('site'), testId: 'ribbon-electrical-photometrics-3d-site' },
                  ...(e.photometrics3d.setLightingPreset
                    ? [
                        { id: 'photometrics-3d-render-evening', label: '渲染：傍晚黄昏（正常照明）', icon: Sunset, description: '蓝调薄暮，正常灯具开启（仅应急组合头关闭）', pressed: e.photometrics3d.lightingPreset === 'evening', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setLightingPreset?.('evening'), testId: 'ribbon-electrical-render-evening' },
                        { id: 'photometrics-3d-render-night', label: '渲染：夜间（正常照明）', icon: Moon, description: '夜空，全部正常灯具以额定流明发光（仅应急组合头关闭）', pressed: e.photometrics3d.lightingPreset === 'night', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setLightingPreset?.('night'), testId: 'ribbon-electrical-render-night' },
                        { id: 'photometrics-3d-render-blackout', label: '渲染：应急 — 初始（0 分钟）', icon: BatteryCharging, description: '夜间停电：双模式疏散灯具调暗至 electrical.emergency_lumens，出口组合泛光灯瞬间开启', pressed: e.photometrics3d.lightingPreset === 'night_blackout', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setLightingPreset?.('night_blackout'), testId: 'ribbon-electrical-render-blackout' },
                        { id: 'photometrics-3d-render-blackout-90m', label: '渲染：应急 — 90 分钟（电池衰减）', icon: BatteryCharging, description: 'NFPA 101 90 分钟放电末期：电池供电灯具衰减至 emergency_lumens 的 60%，而发电机/逆变器回路保持 100%', pressed: e.photometrics3d.lightingPreset === 'night_blackout_90min', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setLightingPreset?.('night_blackout_90min'), testId: 'ribbon-electrical-render-blackout-90m' },
                        { id: 'photometrics-3d-render-day', label: '渲染：日光（正午）', icon: Sun, description: '将 3D 视口恢复为标准工作室日光', pressed: e.photometrics3d.lightingPreset === 'noon', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setLightingPreset?.('noon'), testId: 'ribbon-electrical-render-day' },
                      ]
                    : []),
                  { id: 'photometrics-3d-off', label: '隐藏 3D 热力图', icon: X, description: '清除 3D 光效热力图叠加层', pressed: e.photometrics3d.mode === 'off', disabledReason: e.photometrics3d.blocked, run: () => e.photometrics3d?.setMode('off'), testId: 'ribbon-electrical-photometrics-3d-off' },
                ],
                testId: 'ribbon-electrical-photometrics-3d',
              } satisfies RibbonCommand,
            ]
          : []),
      ],
    },
    design: {
      id: 'electrical-design',
      label: '设计',
      commands: [
        ...(e.types ? [{ id: 'electrical-types', label: '电气类型', icon: Library, description: '连接类型（E.05：负荷、电压、极数、等级）、馈线类型（F225：断路器、导体、管）及房间模板', keywords: ['connection type', 'feeder type', 'feeder schedule', 'designator', 'catalog', 'f225'], disabledReason: e.types.blocked, run: e.types.run, testId: 'ribbon-electrical-types' }] : []),
        ...(e.propose ? [{ id: 'electrical-propose', label: '建议插座位置', icon: LayoutGrid, description: '选择房间和插座类型：查看 NEC 210.52 间距（或轻、中、密密度）将其放置在哪里，然后全部或部分采纳。未进行任何回路连接', keywords: ['receptacle layout', '210.52', 'outlet spacing', 'suggest receptacles', 'density', 'dwelling'], disabledReason: e.propose.blocked, run: e.propose.run, testId: 'ribbon-electrical-propose' }] : []),
        ...(e.serviceSize ? [{ id: 'electrical-service-size', label: '进线容量', icon: Gauge, description: '粘贴厨房和机械设备清单：确认每个负荷等级并在任何布局之前得到 NEC 第 220 条的进线容量及其计算过程', keywords: ['service', 'load calc', 'equipment list', 'kitchen schedule', 'article 220', 'utility'], disabledReason: e.serviceSize.blocked, run: e.serviceSize.run, testId: 'ribbon-electrical-service-size' }] : []),
        ...(e.serviceLayout ? [{ id: 'electrical-service-layout', label: '进线布置', icon: Network, description: '由进线容量（400 A 120/208 V）出发：一次编辑放置电表、总进线、主配电及你列出的各配电箱，各自由你指定的电源供电；单线图随即显示', keywords: ['one-line skeleton', 'service entrance', 'mdp', 'main distribution', 'starter layout', 'riser', 'single line'], disabledReason: e.serviceLayout.blocked, run: e.serviceLayout.run, testId: 'ribbon-electrical-service-layout' }] : []),
        ...(e.templates ? [{ id: 'electrical-templates', label: '房间模板', icon: SquareStack, description: '贵公司的回路惯例（卧室接回路 1、客厅接 2……），应用于你选定的单元', keywords: ['template', 'dwelling', 'unit', 'convention', 'multifamily'], disabledReason: e.templates.blocked, run: e.templates.run, testId: 'ribbon-electrical-templates' }] : []),
      ],
    },
    documents: [e.schedules ? schedulesGroup(e.schedules) : null, e.diagram ? diagramsGroup(e.diagram) : null],
  })
}

/** Circuit: opens by itself when something electrical is selected. Null when nothing is. */
export function circuitTab(e: ElectricalRibbon, select: RibbonGroup): RibbonTab | null {
  const sel = e.selection
  if (!sel) return null
  return {
    id: 'circuit',
    label: '回路',
    contextual: true,
    groups: [
      select,
      {
        id: 'circuit',
        label: sel.label,
        commands: [
          ...circuitCommands(e),
          { id: 'remove-from-circuit', label: '移出回路', icon: X, description: '将所选器件从其回路上移除；若回路上已无器件，回路保留为备用', keywords: ['remove', 'unassign', 'disconnect'], disabledReason: e.removeBlocked, run: e.removeFromCircuit, testId: 'ribbon-electrical-remove-from-circuit' },
          { id: 'circuit-panel-view', label: '配电箱视图', icon: CircleDot, description: '打开所选配电箱的明细表，或所选器件所在配电箱的明细表', disabledReason: e.panelViewBlocked, run: e.openPanelView, testId: 'ribbon-circuit-panel-view' },
        ],
      },
    ],
  }
}

const NOTHING = (): void => undefined

/** The Electrical and Circuit tabs while the electrical tools load (or failed): every command off, saying why. */
export function waitingRibbon(reason: string): ElectricalRibbon {
  return {
    place: NOTHING,
    placeBlocked: reason,
    addToCircuit: NOTHING,
    addBlocked: reason,
    editCircuit: NOTHING,
    editBlocked: reason,
    removeFromCircuit: NOTHING,
    removeBlocked: reason,
    feedPanel: NOTHING,
    feedBlocked: reason,
    openPanelView: NOTHING,
    panelViewBlocked: reason,
    selection: null,
  }
}

/** This add-on's tabs by the ids in its `ADDON_UI` (`tabsFrom`). */
export const TABS = { electrical: electricalTab, circuit: circuitTab }
