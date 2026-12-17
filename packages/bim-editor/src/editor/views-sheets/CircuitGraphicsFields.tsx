'use client'

import { type ViewElement, type ViewPropsPatch } from '@permitzip/bim-kernel'
import { useOptionalEditorHost } from '@permitzip/bim-editor/host'
import { resolveCircuitGraphics, type CircuitGraphicStyle, type CircuitGraphicsProps, type HashMarkStyle } from '@permitzip/bim-pack-electrical'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'

const STYLES: ReadonlyArray<{ readonly value: CircuitGraphicStyle; readonly label: string; readonly hint: string }> = [
  { value: 'arcs', label: '弧线', hint: '曲线连接每个回路的各设备，并有一条通往距配电箱最近设备的馈线。' },
  { value: 'chamfered', label: '斜切', hint: '正交布线，带清晰的圆角、靠房间一侧的墙体短桩，以及匹配的开关引线。' },
  { value: 'orthogonal', label: '直角', hint: '90° 直角的布线。在图纸上拖动一条线即可移动其拐角，位置固定。' },
  { value: 'numbers', label: '编号', hint: '每个设备旁显示回路编号，每个回路各一条馈线（多户式风格）。' },
  { value: 'off', label: '关闭', hint: '此平面图不绘制回路。' },
]

type Mark = 'hot' | 'neutral' | 'ground'

/** Wire hash marks (round 12), each with a picture of a 1-pole home run as it draws. */
const HASH_MARKS: ReadonlyArray<{ readonly value: HashMarkStyle; readonly label: string; readonly hint: string; readonly marks: readonly Mark[] }> = [
  { value: 'off', label: '无', hint: '馈线上没有标记。', marks: [] },
  { value: 'hots_neutral', label: '火线 + 中性线', hint: '每根火线用长标记，中性线用短标记。', marks: ['hot', 'neutral'] },
  { value: 'hots_neutral_ground', label: '含地线', hint: '火线为长标记，中性线为短标记，地线为带脚的长标记。', marks: ['hot', 'neutral', 'ground'] },
]

/** A 48 × 20 picture: a home run with its marks, as the plan draws them. */
function HashMarkPicture({ marks }: { readonly marks: readonly Mark[] }) {
  const cx = 24
  return (
    <svg width={48} height={20} viewBox="0 0 48 20" aria-hidden className="text-foreground">
      <line x1={4} y1={10} x2={40} y2={10} stroke="currentColor" strokeWidth={1.2} />
      <polyline points="36,7 41,10 36,13" fill="none" stroke="currentColor" strokeWidth={1.2} />
      {marks.map((m, i) => {
        const x = cx + (i - (marks.length - 1) / 2) * 4
        const half = m === 'neutral' ? 3 : 5
        return (
          <g key={i}>
            <line x1={x - 1.5} y1={10 + half} x2={x + 1.5} y2={10 - half} stroke="currentColor" strokeWidth={1} />
            {m === 'ground' && <line x1={x + 1.5} y1={10 - half} x2={x + 4} y2={10 - half} stroke="currentColor" strokeWidth={1} />}
          </g>
        )
      })}
    </svg>
  )
}

interface Props {
  readonly view: ViewElement
  readonly canEdit: boolean
  readonly disabledHint: string | undefined
  readonly set: (patch: ViewPropsPatch, label: string) => void
}

/**
 * How this plan draws circuits: lines (arcs or square), the number beside each
 * device, or nothing; home runs, dashed switch legs, and circuiting on every
 * copy of a typical unit. The lines are worked out from the circuits each time
 * the plan draws, so they follow devices when they move.
 */
export function CircuitGraphicsFields({ view, canEdit, disabledHint, set }: Props) {
  const optionLabels = useOptionalEditorHost()?.shell.optionLabels
  const current: CircuitGraphicsProps = view.props?.circuitGraphics ?? {}
  const resolved = resolveCircuitGraphics(view)
  const change = (patch: Partial<CircuitGraphicsProps>, label: string) => set({ circuitGraphics: { ...current, ...patch } }, label)
  const bends = Object.values(current.hints ?? {}).reduce(
    (n, h) =>
      n +
      Object.keys(h.bends ?? {}).length +
      Object.keys(h.waypoints ?? {}).length +
      Object.keys(h.flipArc ?? {}).length +
      Object.keys(h.memberLabelOffsets ?? {}).length +
      (h.homeRun ? 1 : 0),
    0,
  )
  const hint = STYLES.find((s) => s.value === resolved.style)?.hint ?? ''
  const off = resolved.style === 'off'
  const defaulted = current.style === undefined

  return (
    <FieldSet data-testid="view-circuit-graphics">
      <FieldLegend variant="label">此平面图上的回路</FieldLegend>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel>回路绘制方式</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={resolved.style}
            onValueChange={(v) => {
              const picked = STYLES.find((s) => s.value === v)
              if (picked) change({ style: picked.value }, 'change how circuits draw')
            }}
            disabled={!canEdit}
            data-testid="view-circuit-style"
          >
            {STYLES.map((s) => {
              const label = optionLabels?.[`pathStyle.${s.value}`] ?? s.label
              return (
                <ToggleGroupItem key={s.value} value={s.value} aria-label={label} data-testid={`view-circuit-style-${s.value}`}>
                  {label}
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
          <FieldDescription className="text-xs">
            {disabledHint ?? (defaulted ? `${hint} ${view.props?.discipline === 'electrical' ? '电气平面图默认绘制弧线，除非另选其他样式。' : '其他专业的平面图默认不绘制回路，除非选择样式。'}` : hint)}
          </FieldDescription>
        </Field>
        {([
          ['showCircuits', '分支电源线', 'branch power lines', '绘制分支电源线和馈线。若与开关引线同时开启，可用于专用的照明控制原理图平面图。', resolved.showCircuits],
          ['homeRuns', '馈线', 'home runs', '在距电源最近的设备上显示箭头和电源标记（L1-1）。在平面图上拖动其端点、线身或标签即可调整。', resolved.homeRuns],
          ['switchLegs', '开关引线与控制', 'switch legs', '从开关、调光器和传感器到受控负载的虚线开关引线（以及 0-10V / DALI 控制回路的虚点划线）。', resolved.switchLegs],
          ['switchLegLabels', '开关引线字母（a, b）', 'switch-leg letters', '开关和受控灯具旁显示小写 ANSI/NECA 100 开关引线代号。在平面图上拖动任意字母即可移动。', resolved.switchLegLabels],
          ['allCopies', '在所有单元上显示回路', 'circuiting on all units', '典型单元各自绘制自己的回路。关闭：仅绘制原始单元，其馈线标记为 TYP。', resolved.allCopies],
        ] as const).map(([key, label, what, description, checked]) => (
          <Field key={key} orientation="horizontal">
            <Checkbox
              id={`vp-circuit-${key}`}
              checked={checked}
              disabled={!canEdit || off}
              onCheckedChange={(v) => change({ [key]: v === true }, `${v === true ? 'show' : 'hide'} ${what}`)}
              data-testid={`view-circuit-${key}`}
            />
            <FieldLabel htmlFor={`vp-circuit-${key}`} className="font-normal" title={off ? '请先选择样式：此平面图不绘制回路。' : description}>
              {label}
            </FieldLabel>
          </Field>
        ))}
        <Field orientation="horizontal">
          <Checkbox
            id="vp-typ-labels-once"
            checked={resolved.typLabelsOnce}
            disabled={!canEdit || off || !resolved.allCopies || !resolved.homeRuns}
            onCheckedChange={(v) => change({ typLabelsOnce: v === true }, v === true ? '重复的典型单元只标注一次' : '为每个典型单元标注')}
            data-testid="view-typ-labels-once"
          />
          <FieldContent>
            <FieldLabel htmlFor="vp-typ-labels-once" className="font-normal">
              重复的典型单元只标注一次
            </FieldLabel>
            <FieldDescription className="text-xs">
              {off || !resolved.allCopies || !resolved.homeRuns
                ? '需在馈线和所有单元上绘制回路时生效。'
                : resolved.typLabelsOnce
                  ? '由同一电源供电的单元：第一个单元的馈线携带项目的典型标签（电气类型 › 制图），其他单元只绘制箭头。拥有独立电源的单元保留各自的标签。'
                  : '每个单元的馈线都携带各自的标签。'}
            </FieldDescription>
          </FieldContent>
        </Field>
        <Field>
          <FieldLabel>导线短划线标记</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={resolved.hashMarks}
            onValueChange={(v) => {
              const picked = HASH_MARKS.find((s) => s.value === v)
              if (picked) change({ hashMarks: picked.value }, 'change the wire hash marks')
            }}
            disabled={!canEdit || off || (!resolved.homeRuns && !resolved.switchLegs)}
            data-testid="view-circuit-hash-marks"
          >
            {HASH_MARKS.map((s) => (
              <ToggleGroupItem key={s.value} value={s.value} aria-label={s.label} title={s.hint} className="h-auto flex-col gap-1 py-1" data-testid={`view-circuit-hash-marks-${s.value}`}>
                <HashMarkPicture marks={s.marks} />
                <span className="text-xs">{s.label}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <FieldDescription className="text-xs">
            {off || (!resolved.homeRuns && !resolved.switchLegs) ? '请先开启馈线或开关引线以显示导线短划线标记。' : (HASH_MARKS.find((s) => s.value === resolved.hashMarks)?.hint ?? '')}
          </FieldDescription>
        </Field>
        {!off && resolved.hashMarks !== 'off' && (
          <Field>
            <FieldLabel>短划线标记位置</FieldLabel>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={resolved.hashMarksOn}
              onValueChange={(v) => {
                if (v === 'home_runs' || v === 'home_runs_and_switch_legs' || v === 'all_runs') {
                  const msg =
                    v === 'all_runs'
                      ? '在所有回路上显示短划线标记'
                      : v === 'home_runs_and_switch_legs'
                        ? '在馈线和开关引线上显示短划线标记'
                        : '仅显示馈线上的短划线标记'
                  change({ hashMarksOn: v }, msg)
                }
              }}
              disabled={!canEdit}
              data-testid="view-circuit-hash-marks-on"
            >
              <ToggleGroupItem value="home_runs" className="text-xs">馈线</ToggleGroupItem>
              <ToggleGroupItem value="home_runs_and_switch_legs" className="text-xs">+ 开关引线</ToggleGroupItem>
              <ToggleGroupItem value="all_runs" className="text-xs">所有回路</ToggleGroupItem>
            </ToggleGroup>
          </Field>
        )}
        {bends > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={!canEdit}
            onClick={() =>
              change(
                {
                  hints: Object.fromEntries(
                    Object.entries(current.hints ?? {}).map(([id, h]) => [
                      id,
                      {
                        ...(h.priority !== undefined ? { priority: h.priority } : {}),
                        ...(h.mwbcGroup !== undefined ? { mwbcGroup: h.mwbcGroup } : {}),
                      },
                    ]),
                  ),
                },
                '重置导线弯折和馈线',
              )
            }
            data-testid="view-circuit-clear-bends"
          >
            重置 {bends} 处手动{bends === 1 ? '调整' : '调整'}
          </Button>
        )}
      </FieldGroup>
    </FieldSet>
  )
}
