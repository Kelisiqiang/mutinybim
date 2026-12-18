/**
 * The Architecture tools: what each draws and how it is drawn. The order is
 * the Build group's: the most used first, so they stay visible and the rest
 * fold under More.
 */

export type ArchitectureToolId = 'level' | 'grid' | 'reference_plane' | 'wall' | 'wall_rectangle' | 'door' | 'window' | 'floor' | 'room' | 'opening' | 'ceiling' | 'roof' | 'column' | 'stair' | 'railing'

/** `room`: click inside closed walls (a space bounded by them). `rectangle`: two opposite corners make a closed chain of four. */
export type ToolMode = 'chain' | 'rectangle' | 'line' | 'area' | 'point' | 'hosted' | 'room' | 'dialog'

export interface ArchitectureTool {
  readonly id: ArchitectureToolId
  readonly label: string
  readonly description: string
  readonly mode: ToolMode
  /** The record kind it makes (`create_element`'s kind; `ceiling` uses its own command). */
  readonly kind: string
  /** What the hint bar calls one. */
  readonly noun: string
  /** Two-key tip, also shown in search. */
  readonly shortcut?: string
}

export const DATUM_TOOLS: readonly ArchitectureTool[] = [
  { id: 'level', label: '楼层', description: '添加一个指定高度的楼层', mode: 'dialog', kind: 'level', noun: '楼层' },
  { id: 'grid', label: '网格', description: '绘制网格线；标签自动生成 A、B、C… 和 1、2、3…', mode: 'line', kind: 'grid', noun: '网格线', shortcut: 'G R' },
  { id: 'reference_plane', label: '参考平面', description: '绘制一条命名线，供本楼层吸附', mode: 'line', kind: 'reference_plane', noun: '参考平面' },
]

export const BUILD_TOOLS: readonly ArchitectureTool[] = [
  { id: 'wall', label: '墙体', description: '绘制角对角的墙体；相交处自动连接', mode: 'chain', kind: 'wall', noun: '墙体', shortcut: 'W W' },
  { id: 'door', label: '门', description: '在墙体中放置门', mode: 'hosted', kind: 'door', noun: '门', shortcut: 'D R' },
  { id: 'window', label: '窗', description: '在墙体中放置窗', mode: 'hosted', kind: 'window', noun: '窗', shortcut: 'W N' },
  { id: 'floor', label: '楼板', description: '点击墙内填充楼板，或点击其角点', mode: 'area', kind: 'slab', noun: '楼板' },
  { id: 'room', label: '房间', description: '点击墙内创建由墙体围合的房间', mode: 'room', kind: 'space', noun: '房间' },
  { id: 'opening', label: '洞口', description: '在墙体中开一个普通洞口', mode: 'hosted', kind: 'opening', noun: '洞口' },
  { id: 'ceiling', label: '天花', description: '按角点绘制天花', mode: 'area', kind: 'ceiling', noun: '天花' },
  { id: 'roof', label: '屋面', description: '按足迹绘制屋面', mode: 'area', kind: 'architecture.roof', noun: '屋面' },
  { id: 'column', label: '柱', description: '放置柱子', mode: 'point', kind: 'column', noun: '柱' },
  { id: 'stair', label: '楼梯', description: '从起点绘制直跑楼梯至顶部', mode: 'line', kind: 'architecture.stair', noun: '楼梯' },
  { id: 'railing', label: '栏杆', description: '沿阳台、中庭或楼梯间边缘绘制防护栏杆或扶手', mode: 'line', kind: 'architecture.railing', noun: '栏杆' },
  { id: 'wall_rectangle', label: '矩形墙体', description: '点击两个对角：生成四段墙体，角部自动连接', mode: 'rectangle', kind: 'wall', noun: '墙体' },
]

export const ARCHITECTURE_TOOLS: readonly ArchitectureTool[] = [...DATUM_TOOLS, ...BUILD_TOOLS]

export function toolById(id: string): ArchitectureTool | undefined {
  return ARCHITECTURE_TOOLS.find((t) => t.id === id)
}
