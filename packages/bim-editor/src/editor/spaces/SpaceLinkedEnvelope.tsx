'use client'

import { useMemo, useState } from 'react'
import { Copy } from 'lucide-react'
import { linkedEnvelopeAt, spaceEnvelopeOf, spaceOutlines, type Command, type ElementId, type LinkedEnvelope, type LinkedReferenceIndex, type ModelState } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { linkedPlanHeight, linkedReferenceWords } from '../linked-reference/linked-reference-store'
import { copyEnvelopeForLoads } from '../linked-reference/linked-copies-for-loads'
import { useLinkedReferenceState } from '../linked-reference/use-linked-reference'
import { feetInches, newElementId } from '../placement'

/**
 * A space's envelope as the linked building model shows it: the outside
 * walls along its edges (length, which way they face) and the windows and
 * doors in them, for load calculations. Read-only until "Copy into the model
 * for loads" copies them as walls and openings that are kept in step with the
 * link (Spaces › Copies from the linked model lists any that changed).
 */

const envelopeCache = new WeakMap<LinkedReferenceIndex, Map<number, LinkedEnvelope>>()

function envelopeOf(index: LinkedReferenceIndex, zMm: number): LinkedEnvelope {
  let byZ = envelopeCache.get(index)
  if (!byZ) {
    byZ = new Map()
    envelopeCache.set(index, byZ)
  }
  const held = byZ.get(zMm)
  if (held) return held
  const env = linkedEnvelopeAt(index, zMm)
  byZ.set(zMm, env)
  return env
}

const SQ_FT_PER_M2 = 10.7639

/** The model's +y is plan north until the project's true north is set, so this says "plan" directions. */
function facingWords(deg: number): string {
  const WORDS = ['东', '东北', '北', '西北', '西', '西南', '南', '东南'] as const
  return WORDS[Math.round(deg / 45) % 8] ?? '东'
}

interface Props {
  readonly model: ModelState
  readonly spaceId: ElementId
  readonly submit: (command: Command, undoLabel: string) => string | null
  /** Why edits are off, in words; null when they may be made. */
  readonly editReason: string | null
}

export function SpaceLinkedEnvelope({ model, spaceId, submit, editReason }: Props) {
  const linked = useLinkedReferenceState()
  const [notice, setNotice] = useState<{ readonly tone: 'info' | 'error'; readonly text: string } | null>(null)
  const space = model.elements[spaceId]
  const levelId = space?.kind === 'space' ? (space.levelId ?? null) : null
  const result = useMemo(() => {
    if (linked.status !== 'ready' || space?.kind !== 'space' || !levelId) return null
    const zMm = linkedPlanHeight(model, levelId)
    const outline = spaceOutlines(model.elements, space)[0]
    if (zMm === null || !outline) return null
    return spaceEnvelopeOf(envelopeOf(linked.index, zMm), outline)
  }, [linked, model, space, levelId])

  if (linked.status === 'none' || !levelId) return null
  const words = linkedReferenceWords(linked)
  const windows = result ? result.openings.filter((o) => o.role === 'window').length : 0

  const copy = () => {
    if (linked.status !== 'ready' || !result) return
    const outcome = copyEnvelopeForLoads(model, linked.index, result, levelId, newElementId)
    if (outcome.kind === 'nothing') {
      setNotice({ tone: 'info', text: outcome.message })
      return
    }
    const refused = submit(outcome.command, '为负荷计算复制外围墙和窗')
    setNotice(refused ? { tone: 'error', text: refused } : { tone: 'info', text: `已从关联模型复制 ${outcome.walls} 面${outcome.walls === 1 ? '墙' : '墙'}和 ${outcome.openings} 个${outcome.openings === 1 ? '窗或门' : '窗和门'}。它们与关联模型保持同步：关联模型变更时，"空间"面板会列出需更新或保留的项。` })
  }

  return (
    <div className="flex flex-col gap-1 text-xs" data-testid="space-linked-envelope">
      <span className="font-medium text-muted-foreground">来自关联模型的外围墙与窗</span>
      {words ? (
        <span className="text-muted-foreground">{words}</span>
      ) : !result || result.walls.length === 0 ? (
        <span className="text-muted-foreground">关联模型中没有外墙沿此空间布置。</span>
      ) : (
        <>
          <span data-testid="space-linked-envelope-summary">
            {result.walls.length} 面{result.walls.length === 1 ? '外墙' : '外墙'}，长 {feetInches(result.exteriorLengthMm)}；{windows} 个{windows === 1 ? '窗' : '窗'}，{(result.windowAreaM2 * SQ_FT_PER_M2).toFixed(1)} 平方英尺
          </span>
          <ul className="flex flex-col gap-0.5 text-muted-foreground">
            {result.walls.map((w) => (
              <li key={`${w.wall.sourceId}:${w.wall.globalId}`}>
                朝向平面{facingWords(w.facingDeg)}：{feetInches(w.lengthMm)} 长 · {w.name}
              </li>
            ))}
          </ul>
          <div>
            <Button size="sm" variant="outline" onClick={copy} disabled={editReason !== null} title={editReason ?? '将这些墙、窗和门复制到本模型中作为墙体和洞口供负荷计算读取；每项均与关联模型保持同步'} data-testid="space-linked-envelope-copy">
              <Copy data-icon="inline-start" />
              复制到模型中用于负荷计算
            </Button>
          </div>
        </>
      )}
      {notice ? (
        <span className={notice.tone === 'error' ? 'text-danger-600' : 'text-muted-foreground'} role="status" data-testid="space-linked-envelope-notice">
          {notice.text}
        </span>
      ) : null}
    </div>
  )
}
