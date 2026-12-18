import { Calculator } from 'lucide-react'
import type { RibbonCommand } from '../ribbon/types'

/**
 * Sheet tab › Figures › Live table › Calculation: opens Insert a calculation (every
 * template the model's add-ons register), beside Load summary and the
 * computed tables.
 */
export function calculationCommand(open: (() => void) | null | undefined, editBlocked: string | null): RibbonCommand {
  return {
    id: 'sheet-calculation',
    label: '计算',
    icon: Calculator,
    description: '在图纸上放置实时计算表：输入取自模型、决定答案的表格单元格被标记、按设计限值校验；随每次编辑更新，图纸集发布时冻结',
    keywords: ['calculation', 'calc', 'sizing', 'table', 'governing', 'check', 'block'],
    disabledReason: open ? editBlocked : '打开图纸以放置计算表：视图与图纸 › 一张图纸。',
    ...(open ? { run: open } : {}),
    testId: 'ribbon-sheet-calculation',
  }
}
