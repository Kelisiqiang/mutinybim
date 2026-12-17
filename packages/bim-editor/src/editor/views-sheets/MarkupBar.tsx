'use client'

import { Check, Eraser, Highlighter, PenTool, Sparkles, Trash2 } from 'lucide-react'
import { MARKUP_WIDTH_PRESETS } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Separator } from '../../ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { MARKUP_COLOR_SWATCHES, switchMarkupTool, type MarkupBrushState } from './markup-tools'

interface Props {
  readonly brush: MarkupBrushState
  readonly onChange: (next: MarkupBrushState) => void
  readonly onDone: () => void
  readonly openCount: number
  /** Total markups on the sheet (open + yellow-lined). Defaults to `openCount`. */
  readonly totalCount?: number
  readonly canEdit?: boolean
  readonly onClearAll?: () => void
}

/**
 * Compact floating bar for sheet review markups:
 * Felt-tip Marker or Highlighter, ink colour, thickness, optional Smart Shapes,
 * Eraser, Clear all, and Done.
 */
export function MarkupBar({ brush, onChange, onDone, openCount, totalCount, canEdit = true, onClearAll }: Props) {
  const widths = MARKUP_WIDTH_PRESETS[brush.tool]
  const clearableCount = totalCount ?? openCount

  return (
    <div
      className="pointer-events-auto flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-center gap-1 rounded-2xl border bg-background/95 px-2 py-1 shadow-md backdrop-blur"
      data-testid="sheet-markup-bar"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-0.5" role="group" aria-label="批注工具">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={!brush.eraser && brush.tool === 'marker' ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 whitespace-nowrap rounded-full px-2 text-xs"
              aria-pressed={!brush.eraser && brush.tool === 'marker'}
              data-testid="markup-tool-marker"
              onClick={() => onChange(switchMarkupTool(brush, 'marker'))}
            >
              <PenTool className="size-3.5" />
              记号笔
            </Button>
          </TooltipTrigger>
          <TooltipContent>毡尖记号笔，适合快速红线条、引线和手写（M）</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={!brush.eraser && brush.tool === 'highlighter' ? 'secondary' : 'ghost'}
              size="sm"
              className="h-7 whitespace-nowrap rounded-full px-2 text-xs"
              aria-pressed={!brush.eraser && brush.tool === 'highlighter'}
              data-testid="markup-tool-highlighter"
              onClick={() => onChange(switchMarkupTool(brush, 'highlighter'))}
            >
              <Highlighter className="size-3.5" />
              荧光笔
            </Button>
          </TooltipTrigger>
          <TooltipContent>宽幅半透明荧光笔笔触（H）</TooltipContent>
        </Tooltip>
      </div>

      <Separator orientation="vertical" className="h-4" />

      <div className="flex items-center gap-0.5" role="group" aria-label="墨水颜色">
        {MARKUP_COLOR_SWATCHES.map((swatch, idx) => {
          const active = !brush.eraser && brush.color.toLowerCase() === swatch.color.toLowerCase()
          return (
            <Tooltip key={swatch.color}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={swatch.label}
                  aria-pressed={active}
                  data-testid={`markup-color-${swatch.color.slice(1)}`}
                  onClick={() => onChange({ ...brush, color: swatch.color, eraser: false })}
                  className={`size-4.5 rounded-full border p-0 transition-transform hover:bg-transparent ${active ? 'scale-110 ring-2 ring-foreground ring-offset-1 ring-offset-background' : 'border-black/20 hover:scale-105'}`}
                  style={{ backgroundColor: swatch.color }}
                />
              </TooltipTrigger>
              <TooltipContent>{swatch.label} ({idx + 1})</TooltipContent>
            </Tooltip>
          )
        })}
      </div>

      <Separator orientation="vertical" className="h-4" />

      <div className="flex items-center gap-0.5" role="group" aria-label="笔触粗细">
        {widths.map((preset, idx) => {
          const active = !brush.eraser && Math.abs(brush.widthMm - preset.widthMm) < 0.3
          const dotPx = idx === 0 ? 5 : idx === 1 ? 8 : 12
          return (
            <Tooltip key={preset.id}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant={active ? 'secondary' : 'ghost'}
                  size="icon-sm"
                  className="size-6 rounded-full"
                  aria-label={`${preset.label} (${preset.widthMm} mm)`}
                  aria-pressed={active}
                  data-testid={`markup-width-${preset.id}`}
                  onClick={() => onChange({ ...brush, widthMm: preset.widthMm, eraser: false })}
                >
                  <span
                    className="rounded-full"
                    style={{
                      width: dotPx,
                      height: dotPx,
                      backgroundColor: brush.color,
                      opacity: brush.tool === 'highlighter' ? 0.55 : 0.95,
                    }}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{preset.label} ({preset.widthMm} mm on paper)</TooltipContent>
            </Tooltip>
          )
        })}
      </div>

      <Separator orientation="vertical" className="h-4" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={brush.smartShapes ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 whitespace-nowrap rounded-full px-2 text-xs"
            aria-pressed={brush.smartShapes}
            data-testid="markup-smart-shapes"
            onClick={() => onChange({ ...brush, smartShapes: !brush.smartShapes, eraser: false })}
          >
            <Sparkles className="size-3.5" />
            智能吸附
          </Button>
        </TooltipTrigger>
        <TooltipContent>可选：释放时自动拉直近似直线（吸附水平/垂直）、正圆和矩形；手写不受影响（S）</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={brush.eraser ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 whitespace-nowrap rounded-full px-2 text-xs"
            aria-pressed={brush.eraser}
            data-testid="markup-tool-eraser"
            onClick={() => onChange({ ...brush, eraser: !brush.eraser })}
          >
            <Eraser className="size-3.5" />
            橡皮
          </Button>
        </TooltipTrigger>
        <TooltipContent>点击或拖动跨越批注笔触以擦除（E）</TooltipContent>
      </Tooltip>

      {onClearAll && clearableCount > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canEdit}
              className="h-7 whitespace-nowrap rounded-full px-2 text-xs text-destructive hover:text-destructive"
              data-testid="markup-clear-all"
              onClick={onClearAll}
            >
              <Trash2 className="size-3.5" />
              全部清除
            </Button>
          </TooltipTrigger>
          <TooltipContent>清除此图纸上所有审阅批注（Ctrl+Z 可撤销）</TooltipContent>
        </Tooltip>
      )}

      <Separator orientation="vertical" className="h-4" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="default"
            size="sm"
            className="h-7 whitespace-nowrap rounded-full px-2 text-xs"
            data-testid="markup-done"
            onClick={onDone}
          >
            <Check className="size-3.5" />
            完成{openCount > 0 ? ` (${openCount})` : ''}
          </Button>
        </TooltipTrigger>
        <TooltipContent>完成批注并返回选择（Esc）</TooltipContent>
      </Tooltip>
    </div>
  )
}
