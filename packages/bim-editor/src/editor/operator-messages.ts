import type { ConnectionStatus, SaveState } from '@permitzip/bim-sync'
import type { CommandError } from '@permitzip/bim-kernel'

/** What a person sees when the model refuses an edit: what stopped it, in drawing terms, not element ids. */
const MESSAGES: Record<CommandError['code'], string> = {
  element_not_found: '该构件已被他人删除。视图已刷新。',
  wrong_kind: '该构件无法以这种方式修改。',
  outside_host: '分支不能滑过干管的端部。',
  tap_spacing: '与另一个分支接管过近。请保持至少一个接管宽度。',
  min_straight_length: '该风管管路将短于其最小直管段长度。',
  anchored_would_move: '这会移动已固定的风管。',
  unsupported_geometry: '该形状的管路尚不支持此修改。',
  profile_incompatible: '该尺寸与所连接的管件不匹配。',
  disconnected: '这会断开风管。',
  invalid_value: '请输入正值尺寸。',
  already_exists: '该名称或编号已存在。请另选。',
  in_use: '它仍位于图纸上。请先从图纸上移除。',
  stale_base: '他人同时修改了此内容。您的视图已更新，请重试。',
  conflict: '他人同时修改了此内容。您的视图已更新，请重试。',
  forbidden: '您没有编辑该模型的权限。',
  has_dependents: '其他构件依赖此内容。未被删除。',
  undo_refused: '该修改现在无法撤销。',
  locked: '该内容位于锁定组中。请先在「管理 › 组与阶段」中解锁该组。',
}

export function operatorMessage(code: CommandError['code']): string {
  return MESSAGES[code]
}

// The model server's wording (bim-sync NO_SUCH_MODEL) when a project you can see has no live model yet.
// Editors never get it: their first opening creates the model.
const NO_SUCH_MODEL = '无此模型'

export type ConnectionProblemKind = 'unreachable' | 'device_offline' | 'quiet' | 'signed_out' | 'sign_in_refused' | 'no_model' | 'no_access'

/** Why live editing isn't connected, in words a person can act on. */
export interface ConnectionProblem {
  readonly kind: ConnectionProblemKind
  readonly title: string
  readonly message: string
  /** True when trying again can help without anyone changing anything. */
  readonly retryable: boolean
}

export function connectionProblem(kind: ConnectionProblemKind, serverReason?: string): ConnectionProblem {
  switch (kind) {
    case 'unreachable':
      return { kind, title: '无法连接模型服务器', message: '请检查连接或重试。后台仍在尝试。', retryable: true }
    case 'device_offline':
      return { kind, title: '本计算机已离线', message: '您已做的修改保留在此，连接恢复后即发送。会自动重连。', retryable: true }
    case 'quiet':
      return { kind, title: '正在检查连接', message: '模型服务器几秒未响应。您的修改保存在本计算机，服务器响应后即发送。', retryable: true }
    case 'signed_out':
      return { kind, title: '您已注销', message: '请重新登录后再试。', retryable: true }
    case 'sign_in_refused':
      return { kind, title: '模型服务器拒绝了您的登录', message: '请退出后重新登录再试。如反复出现，请告知软件团队。', retryable: true }
    case 'no_model':
      return { kind, title: '此项目尚未启用实时编辑', message: '已关联的模型仍会显示。首次由有权编辑本项目的人打开时，实时编辑即开始。', retryable: false }
    case 'no_access':
      return { kind, title: '无编辑此模型的权限', message: serverReason ? `模型服务器回应：${serverReason}` : '请项目负责人授予您权限。', retryable: false }
  }
}

/** Map the model server's refusal to a problem. */
export function problemForDenied(reason: string): ConnectionProblem {
  if (reason === NO_SUCH_MODEL) return connectionProblem('no_model')
  if (/sign in/i.test(reason)) return connectionProblem('sign_in_refused', reason)
  return connectionProblem('no_access', reason)
}

function edits(n: number): string {
  return n === 1 ? '1 次修改' : `${n} 次修改`
}

/**
 * Why pointer edits (Move, Place, Route, Split, drags and nudges) are off while
 * the live connection is down. They draw on the model as last seen, so they
 * wait; edits already made stay queued and are sent on reconnect.
 */
export function editsPausedMessage(queued: number, deviceOffline: boolean): string {
  const why = deviceOffline ? '本计算机已离线' : '正在重新连接模型服务器'
  const kept = queued > 0 ? ` 之前的${edits(queued)}已排队，连接恢复后即发送。` : ''
  return `${why}。恢复连接前，移动、放置、敷设和分割功能不可用，以免在过期模型上绘制内容。${kept}`
}

export type BadgeTone = 'ok' | 'busy' | 'warn' | 'muted'
export const MODEL_VIEW_ONLY = '此副本仅可查看'
export const AWAITING_WRITE_ACCESS = '等待模型服务器确认编辑权限'

function offlineLabel(pending: number): string {
  return pending > 0 ? `离线：${edits(pending)} 已保存在本计算机` : '离线：修改已保存在本计算机'
}

/**
 * The header's one-line connection and save state. "All changes saved" shows
 * only when the line is live, nothing is waiting, no problem is known and
 * edits aren't paused: it never claims saved over a dead or doubtful line.
 */
export function statusBadge(
  status: ConnectionStatus | 'read_only',
  save: SaveState,
  problem: ConnectionProblem | null,
  editPaused: string | null = null,
): { label: string; tone: BadgeTone } {
  if (status === 'read_only') return { label: '仅查看 — 实时编辑未连接', tone: 'muted' }
  if (problem?.kind === 'no_model') return { label: '仅查看 — 实时编辑尚未启用', tone: 'muted' }
  if (status === 'denied' || (problem?.kind === 'no_access' && status !== 'live')) return { label: '无编辑此模型的权限', tone: 'warn' }
  // Had the model and lost the line (offline), or got the line back and is replaying (catching_up).
  const lostLine = status === 'offline' || (status === 'catching_up' && problem !== null)
  if (lostLine) {
    if (save.unconfirmed && save.message) return { label: save.message, tone: 'warn' }
    const pastGrace = problem?.kind === 'unreachable' || problem?.kind === 'device_offline'
    if (pastGrace) return { label: offlineLabel(save.pending), tone: 'warn' }
    return { label: save.pending > 0 ? `重连中… ${edits(save.pending)} 已保存在本计算机` : '重连中…', tone: 'busy' }
  }
  if (problem?.kind === 'device_offline') return { label: offlineLabel(save.pending), tone: 'warn' }
  if (problem?.kind === 'quiet') return { label: '正在检查连接…', tone: 'busy' }
  if (problem && status !== 'live') return { label: '未连接', tone: 'warn' }
  if (problem) return { label: problem.title, tone: 'warn' }
  if (editPaused === MODEL_VIEW_ONLY) return { label: save.pending ? '仅查看 · 正在核对早前的修改' : MODEL_VIEW_ONLY, tone: 'muted' }
  if (save.unconfirmed && save.message) return { label: save.message, tone: 'busy' }
  if (editPaused === AWAITING_WRITE_ACCESS) return { label: AWAITING_WRITE_ACCESS, tone: 'busy' }
  if (editPaused) return { label: '重连中…', tone: 'busy' }
  if (status === 'degraded') return { label: save.message ?? '尚未保存 — 正在重试', tone: 'warn' }
  if (save.retrying > 0) return { label: `尚未保存 (${save.retrying}) — 正在重试`, tone: 'warn' }
  if (save.pending > 0) return { label: '保存中…', tone: 'busy' }
  if (status === 'catching_up') return { label: '正在同步他人的修改…', tone: 'busy' }
  if (status !== 'live') return { label: '连接中…', tone: 'busy' }
  return { label: '已连接。所有修改已保存', tone: 'ok' }
}
