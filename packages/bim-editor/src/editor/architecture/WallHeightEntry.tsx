'use client'

import type { UnitSystem } from '@permitzip/bim-kernel'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { feetInches } from '../placement'
import { parseWallHeight } from './WallTopField'

type Props = {
  /** The height the walls are drawn at now (shown to start from). */
  readonly currentMm: number
  /** The model's units: the height is shown and typed in them. Absent: feet and inches. */
  readonly units?: UnitSystem
  readonly onSet: (heightMm: number) => void
  readonly onClose: () => void
  readonly className?: string
}

/**
 * The Wall tool's height box, opened with H while drawing. Its own field, so
 * the digits typed here never reach the wall-length typing. Enter (or Use
 * height) sets the height for the walls that follow; Esc (or Cancel) closes
 * it and the tool stays in hand.
 */
export function WallHeightEntry({ currentMm, units = 'imperial', onSet, onClose, className }: Props): ReactNode {
  const shown = feetInches(currentMm, units)
  const [text, setText] = useState(shown)
  const [synced, setSynced] = useState(shown)
  const [why, setWhy] = useState<string | null>(null)
  if (synced !== shown) {
    setSynced(shown)
    setText(shown)
    setWhy(null)
  }
  const commit = () => {
    const parsed = parseWallHeight(text, units)
    if ('why' in parsed) return setWhy(parsed.why)
    onSet(parsed.mm)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // The tool and the surface listen on the window: these keys belong to the box.
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Enter') commit()
      else onClose()
    }
  }
  return (
    <div className={['pointer-events-auto absolute bottom-16 left-1/2 z-20 w-72 -translate-x-1/2 rounded-md border border-border bg-background p-3 shadow-md', className].filter(Boolean).join(' ')} data-testid="architecture-wall-height-entry">
      <Field>
        <FieldLabel htmlFor="architecture-wall-height-entry-input">墙高</FieldLabel>
        <div className="flex items-center gap-2">
          <Input id="architecture-wall-height-entry-input" className="h-8" autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} aria-invalid={why !== null} data-testid="architecture-wall-height-entry-input" />
          <Button size="sm" onClick={commit} data-testid="architecture-wall-height-entry-set">
            使用高度
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            取消
          </Button>
        </div>
        <FieldDescription className={why ? 'text-danger-600' : undefined} data-testid="architecture-wall-height-entry-words">
          {why ?? '接下来绘制的墙高度固定为此值，不与楼层关联。回车应用，Esc 保持原样继续绘制。'}
        </FieldDescription>
      </Field>
    </div>
  )
}
