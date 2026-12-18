import {
  Accessibility,
  CircleDot,
  Droplets,
  Flame,
  Gauge,
  Grid2x2,
  HardHat,
  Landmark,
  MapPin,
  Route,
  ShieldAlert,
  Shrub,
  Table2,
  Trees,
} from 'lucide-react'
import type { ComponentType } from 'react'
import type { RibbonCommand, RibbonGroup, RibbonTab } from '../ribbon/types'
import { tradeTab } from '../ribbon/trade-tab'

export interface CivilAction {
  readonly run: () => void
  readonly blocked: string | null
}

/** What the Civil ribbon tab reads from its workflow host. */
export interface CivilRibbon {
  readonly routePipe: CivilAction
  readonly placePart: (typeId: string, label: string) => CivilAction
  readonly browseCatalog: CivilAction
  readonly openSchedule: (pick: string) => CivilAction
}

function cmd(
  id: string,
  label: string,
  icon: ComponentType,
  description: string,
  action: CivilAction,
  keywords: readonly string[] = [],
): RibbonCommand {
  return {
    id: `civil.${id}`,
    label,
    icon,
    description,
    keywords,
    disabledReason: action.blocked,
    run: action.run,
    testId: `ribbon-civil-${id}`,
  }
}

/** Civil ribbon tab: Storm & Utilities, Site Layout, E&SC & Landscape, and Live Compliance Schedules. */
export function civilTab(c: CivilRibbon, select: RibbonGroup): RibbonTab {
  const utilities: RibbonGroup = {
    id: 'civil.utilities',
    label: '雨水与公用设施',
    commands: [
      cmd('route-utility', '公用管线', Route, '布设雨水排水管（RCP）、饮用水管（DI）、消防干管（NFPA 24）或重力污水管（PVC SDR-35）', c.routePipe, ['storm', 'water', 'fire main', 'sanitary', 'sewer', 'pipe', 'utility']),
      cmd('storm-inlet', '雨水口', Grid2x2, '在场地放置雨水口构筑物', c.placePart('civil-inlet-grate', 'storm inlet'), ['curb inlet', 'catch basin', 'storm']),
      cmd('storm-manhole', '雨水检查井', CircleDot, '放置 48 英寸预制雨水排水检查井', c.placePart('civil-manhole-48', 'storm manhole'), ['smh', 'manhole', 'storm']),
      cmd('fire-hydrant', '消火栓', Flame, '在消防环网上放置市政消火栓', c.placePart('civil-fire-hydrant', 'fire hydrant'), ['hydrant', 'fire', 'nfpa 24']),
      cmd('water-meter-vault', '水表井', Gauge, '放置场地水表井 / 5 英尺建筑接驳点', c.placePart('civil-water-meter-vault', 'water meter vault'), ['wmv', 'meter', 'water', 'poc']),
      cmd('sanitary-manhole', '污水检查井', Droplets, '放置 48 英寸预制污水检查井', c.placePart('civil-sanitary-manhole', 'sanitary manhole'), ['san mh', 'sanitary', 'sewer']),
    ],
  }

  const siteLayout: RibbonGroup = {
    id: 'civil.site',
    label: '场地与侵蚀防治',
    commands: [
      cmd('ada-curb-ramp', 'ADA 路缘坡道', Accessibility, '放置带可探测警示圆点的 ADA 路缘坡道', c.placePart('civil-ada-curb-ramp', 'ADA curb ramp'), ['curb ramp', 'ada', 'sidewalk']),
      cmd('bollard', '防撞柱', MapPin, '放置钢制安全防撞柱', c.placePart('civil-site-bollard', 'safety bollard'), ['bollard', 'guard', 'site']),
      cmd('const-entrance', '施工出入口', HardHat, '放置第一阶段稳固化施工出入口（CE）侵蚀防治措施', c.placePart('civil-esc-ce', 'stabilized construction entrance'), ['esc', 'ce', 'construction entrance', 'erosion']),
      cmd('inlet-protection', '雨水口防护', ShieldAlert, '放置土袋雨水口防护措施（IP）', c.placePart('civil-esc-ip', 'inlet protection'), ['esc', 'ip', 'silt sack', 'erosion']),
      cmd('shade-tree', '遮荫树', Trees, '放置落叶遮荫树（2.5 英寸胸径）用于停车区/缓冲带绿化', c.placePart('civil-tree-deciduous', 'shade tree'), ['tree', 'landscape', 'canopy']),
      cmd('shrub', '灌木', Shrub, '放置基础或岛式灌木（3 号容器）', c.placePart('civil-shrub-mass', 'shrub'), ['shrub', 'plant', 'landscape']),
      cmd('civil-catalog', '全部场地构件', Landmark, '打开完整构件目录，放置任意土木结构、侵蚀防治措施或植物', c.browseCatalog, ['catalog', 'civil parts', 'site']),
    ],
  }

  const deliverables: RibbonGroup = {
    id: 'civil.deliverables',
    label: '合规',
    commands: [
      cmd('sched-site-stats', '场地与分区', Table2, '创建实时场地统计与分区合规表（FAR、不透水率、开放空间、停车、ADA、ITE 出行量）', c.openSchedule('form:civil_site_statistics'), ['zoning', 'site stats', 'far', 'parking', 'open space']),
      cmd('sched-esc', '侵蚀防治算量', Table2, '创建实时分阶段侵蚀防治工程量算表（LOD、挡土墙、施工出入口、雨水口防护、播种）', c.openSchedule('form:civil_esc_takeoff'), ['esc', 'takeoff', 'quantities', 'erosion']),
      cmd('sched-landscape', '绿化核查', Table2, '创建实时绿化与缓冲带合规汇总表（内部绿化率、缓冲带树木、植物数量）', c.openSchedule('form:civil_landscape_compliance'), ['landscape', 'trees', 'buffer', 'compliance']),
    ],
  }

  return tradeTab({
    id: 'civil',
    label: '土木',
    select,
    create: [utilities, siteLayout],
    documents: [deliverables],
  })
}

const NOTHING = (): void => undefined

/** The Civil tab while its workflow loads: every command explains why it is waiting. */
export function waitingRibbon(reason: string): CivilRibbon {
  const off: CivilAction = { run: NOTHING, blocked: reason }
  return {
    routePipe: off,
    placePart: () => off,
    browseCatalog: off,
    openSchedule: () => off,
  }
}

/** This add-on's tabs by the ids in its `ADDON_UI` (`tabsFrom`). */
export const TABS = { civil: civilTab }
