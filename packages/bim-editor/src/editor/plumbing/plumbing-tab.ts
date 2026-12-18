import { ArrowDownToLine, ArrowUpFromLine, Check, ChartSpline, CircleDot, CirclePlus, Droplet, Droplets, Flame, Gauge, Layers, Library, Link2, ListTree, MapPin, Network, PackagePlus, Palette, RefreshCw, Route, Square, Wand2, Wind } from 'lucide-react'
import { type PipeSizingMode } from '@permitzip/bim-kernel'
import { BUILDING_TYPE_LABEL, CLEANOUT_PROPOSAL_WORDS, DEMAND_CURVE_LABEL, FIXTURE_CONNECT_TARGETS, FIXTURE_CONNECT_WORDS, type FixtureConnectTarget, OUTFALL_CONNECTION_WORDS, PLUMBING_DEMAND_CURVES, type PlumbingBuildingType, type PlumbingDemandCurve } from '@permitzip/bim-pack-plumbing'
import { tradeTab } from '../ribbon/trade-tab'
import type { RibbonCommand, RibbonGroup, RibbonTab } from '../ribbon/types'

export interface PlumbingAction {
  readonly run: () => void
  /** Null when it runs; otherwise why not, in the operator's words. */
  readonly blocked: string | null
}

/** The project's auto-sizing and demand curve, as the Sizing group shows and changes them. */
export interface PlumbingSizingRibbon {
  readonly mode: PipeSizingMode
  /** Systems that set their own mode, which the project's switch doesn't change. */
  readonly systemsOwnMode: number
  readonly toggle: () => void
  readonly curve: PlumbingDemandCurve | null
  readonly buildingType: PlumbingBuildingType | null
  readonly setCurve: (curve: PlumbingDemandCurve | null) => void
  readonly blocked: string | null
  /** Open the Hunter curve chart with each water system's design point. */
  readonly chart?: PlumbingAction
}

/** The Plumbing tab's state and actions (built by usePlumbingWorkflow). Optional entries show once their feature is wired. */
export interface PlumbingRibbon {
  readonly routePipe: PlumbingAction
  readonly placeFixture: PlumbingAction
  /** On a selected open pipe end: put a load (a fixture's or a lump) there without a fixture. */
  readonly placeLoadPoint?: PlumbingAction
  /** Split a lump load point across new points, totals kept. */
  readonly breakOut?: PlumbingAction
  readonly systems: PlumbingAction
  readonly sizing: PlumbingSizingRibbon
  readonly pipeTypes: PlumbingAction
  /** Connection types for plumbing, gas and air (P01, K07, the air taps). */
  readonly connectionTypes?: PlumbingAction
  readonly riser?: PlumbingAction
  /** Plumbing › Stacks: number the drawn stacks, their tags, the base-of-stack check. */
  readonly stacks?: PlumbingAction
  /** Systems › the selected building drain to a manhole, then the fall and backwater check. */
  readonly outfallConnection?: PlumbingAction
  /** Systems › cleanouts proposed as ghosts on the selected drain; Approve puts them in the pipe. */
  readonly proposeCleanouts?: PlumbingAction
  /** Connect › To drain / vent / cold / hot water on the selected fixtures (round 15). */
  readonly connectFixtures?: Readonly<Record<FixtureConnectTarget, PlumbingAction>>
}

const CONNECT_ICON: Readonly<Record<FixtureConnectTarget, RibbonCommand['icon']>> = {
  drain: ArrowDownToLine,
  vent: ArrowUpFromLine,
  cold_water: Droplet,
  hot_water: Flame,
  dhwr: RefreshCw,
  gas: Flame,
  flue: ArrowUpFromLine,
  combustion_air: Wind,
}

/** Connect: one command, its targets underneath (the group keeps five commands at most). */
function connectCommand(actions: Readonly<Record<FixtureConnectTarget, PlumbingAction>>): RibbonCommand {
  const W = FIXTURE_CONNECT_WORDS
  const open = FIXTURE_CONNECT_TARGETS.some((t) => actions[t].blocked === null)
  return {
    id: 'connect-fixtures',
    label: W.label,
    icon: Link2,
    description: W.description,
    keywords: [...W.keywords],
    disabledReason: open ? null : (actions.drain.blocked ?? W.selectFirst),
    children: FIXTURE_CONNECT_TARGETS.map((t) => cmd(`connect-${t.replace(/_/g, '-')}`, W.target[t].label, CONNECT_ICON[t], W.target[t].description, actions[t], [...W.keywords, W.target[t].label.toLowerCase()])),
    testId: 'ribbon-plumbing-connect-fixtures',
  }
}

const cmd = (id: string, label: string, icon: RibbonCommand['icon'], description: string, a: PlumbingAction, keywords: string[]): RibbonCommand => ({ id, label, icon, description, keywords, disabledReason: a.blocked, run: a.run, testId: `ribbon-plumbing-${id}` })

function createGroup(p: PlumbingRibbon): RibbonGroup {
  return {
    id: 'plumbing-create',
    label: '创建',
    commands: [
      cmd('route-pipe', '绘制管道', Route, '绘制管道：给水、排水、通风、雨水、燃气。转弯与分支时自动放入管件', p.routePipe, ['pipe', 'route', 'draw', 'sanitary', 'water', 'gas', 'vent']),
      ...(p.placeLoadPoint ? [cmd('place-load-point', '荷载点', MapPin, '在选中的管道开口端放置荷载点（洁具的 WSFU、DFU、燃气输入量），而无需放置洁具', p.placeLoadPoint, ['load point', 'nub', 'connection point', 'stub out', 'fixture units', 'dfu', 'wsfu'])] : []),
      cmd('place-fixture', '放置洁具', PackagePlus, '从构件目录中放置管道洁具或设备', p.placeFixture, ['fixture', 'water closet', 'lavatory', 'sink', 'water heater', 'equipment']),
      ...(p.breakOut ? [cmd('break-out', '拆分', ListTree, '把选中的整组荷载点（如一整间厨房）拆分为多个新荷载点；总量保持不变', p.breakOut, ['split', 'lump', 'break out load'])] : []),
    ],
  }
}

function sizingGroup(s: PlumbingSizingRibbon): RibbonGroup {
  const on = s.mode === 'auto'
  const others = s.systemsOwnMode > 0 ? ` (${s.systemsOwnMode} system${s.systemsOwnMode === 1 ? '' : 's'} set their own)` : ''
  const curveNow = s.curve ? DEMAND_CURVE_LABEL[s.curve] : s.buildingType ? `from the building type (${BUILDING_TYPE_LABEL[s.buildingType]})` : 'not chosen yet'
  return {
    id: 'plumbing-sizing',
    label: '定尺寸',
    commands: [
      {
        id: 'auto-size',
        label: '自动定尺寸',
        icon: Wand2,
        description: on ? `开启：建模时即应用建议的管道尺寸${others}。再按一次回到仅检查模式` : `关闭：逐根管道检查并给出建议尺寸；接受前不做任何改动${others}。按一次让尺寸在建模时生效`,
        keywords: ['auto size', 'automatic sizing', 'sizing', 'check', 'audit', 'lint'],
        pressed: on,
        disabledReason: s.blocked,
        run: s.toggle,
        testId: 'ribbon-plumbing-auto-size',
      },
      {
        id: 'demand-curve',
        label: '需求曲线',
        icon: Gauge,
        description: `水定尺寸的洁具单位到 gpm 换算：${curveNow}`,
        keywords: ['hunter curve', 'ashrae', 'curve a', 'wsfu', 'demand', 'appendix e', 'gpm'],
        disabledReason: s.blocked,
        children: [
          ...PLUMBING_DEMAND_CURVES.filter((c) => c !== 'legacy_fit').map((c) => ({
            id: `demand-curve-${c}`,
            label: DEMAND_CURVE_LABEL[c],
            icon: s.curve === c ? Check : Square,
            description: `按 ${DEMAND_CURVE_LABEL[c]} 定水管道尺寸`,
            pressed: s.curve === c,
            disabledReason: s.blocked,
            run: () => s.setCurve(c),
            testId: `ribbon-plumbing-demand-curve-${c}`,
          })),
          { id: 'demand-curve-building', label: '按建筑类型', icon: s.curve === null ? Check : Square, description: '使用建筑类型要求的曲线（在 系统 › 项目 中设置）', pressed: s.curve === null, disabledReason: s.blocked, run: () => s.setCurve(null), testId: 'ribbon-plumbing-demand-curve-building' },
        ],
        testId: 'ribbon-plumbing-demand-curve',
      },
      ...(s.chart ? [cmd('hunter-curve', 'Hunter 曲线', ChartSpline, "各需求曲线以及每个水系统的洁具单位落在曲线上的位置", s.chart, ['hunter curve', 'chart', 'graph', 'demand', 'gpm', 'wsfu', 'operating point', 'design point'])] : []),
    ],
  }
}

/** Plumbing: on every project's Building Model, like Electrical, in the same tab pattern. */
export function plumbingTab(p: PlumbingRibbon, select: RibbonGroup): RibbonTab {
  return tradeTab({
    id: 'plumbing',
    label: '管道',
    select,
    create: [createGroup(p)],
    connect: {
      id: 'plumbing-systems',
      label: '系统',
      commands: [
        ...(p.connectFixtures ? [connectCommand(p.connectFixtures)] : []),
        cmd('systems', '系统', Palette, '命名每个管道系统、其颜色与线型（打印时通风管为虚线），以及是否自动定尺寸', p.systems, ['system', 'rename', 'colour', 'color', 'line style', 'dashed', 'line weight', 'graphics', 'visibility']),
        ...(p.outfallConnection ? [cmd('outfall-connection', OUTFALL_CONNECTION_WORDS.label, CircleDot, OUTFALL_CONNECTION_WORDS.description, p.outfallConnection, [...OUTFALL_CONNECTION_WORDS.keywords])] : []),
        ...(p.proposeCleanouts ? [cmd('propose-cleanouts', CLEANOUT_PROPOSAL_WORDS.label, CirclePlus, CLEANOUT_PROPOSAL_WORDS.description, p.proposeCleanouts, [...CLEANOUT_PROPOSAL_WORDS.keywords])] : []),
        ...(p.stacks ? [cmd('stacks', '立管', Layers, '所有排水、通风与雨水立管：编号，查看每层尺寸、DFU 与层间偏移，以及打印标签 (4"//S/K/L//19)', p.stacks, ['stack', 'stacks', 'riser', 'stack number', 'stack tag', 'offset', 'base of stack', '3 diameter', 'waste stack', 'vent stack'])] : []),
      ],
    },
    analyze: sizingGroup(p.sizing),
    design: {
      id: 'plumbing-types',
      label: '类型',
      commands: [
        cmd('pipe-types', '管道类型', Library, 'DW-PEX、SAN-PVC、GAS-SCH40…：材料、尺寸与连接方式，以及各材料可用的管件', p.pipeTypes, ['pipe type', 'material', 'pex', 'pvc', 'cast iron', 'copper', 'fittings', 'piping specifications']),
        ...(p.connectionTypes ? [cmd('connection-types', '连接类型', Droplets, 'P01、K07…：洁具或器具的连接方式（WSFU、DFU、燃气输入量、CFM），供荷载点与洁具使用', p.connectionTypes, ['connection type', 'fixture type', 'wsfu', 'dfu', 'mbh', 'cfm', 'designator'])] : []),
      ],
    },
    documents: [p.riser ? { id: 'plumbing-diagrams', label: '图纸', commands: [cmd('riser', '立管图', Network, '由模型实时绘制的管道立管，随模型变化而重绘；可像普通视图一样放置到图纸上', p.riser, ['riser', 'isometric', 'schematic', 'diagram'])] } : null],
  })
}

const NOTHING = (): void => undefined

/** The Plumbing tab while the plumbing tools load (or failed): every command off, saying why. */
export function waitingRibbon(reason: string): PlumbingRibbon {
  const off = { run: NOTHING, blocked: reason }
  return {
    routePipe: off,
    placeFixture: off,
    systems: off,
    sizing: { mode: 'check', systemsOwnMode: 0, toggle: NOTHING, curve: null, buildingType: null, setCurve: NOTHING, blocked: reason },
    pipeTypes: off,
  }
}

/** This add-on's tabs by the ids in its `ADDON_UI` (`tabsFrom`). */
export const TABS = { plumbing: plumbingTab }
