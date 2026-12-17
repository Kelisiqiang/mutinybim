'use client'

import { useState } from 'react'
import type { AssistantSelectionContext } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, Badge, Button, Label, Textarea } from '@permitzip/bim-ui'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { assistantSelectionPrompt } from './selection-context'

/** Neither opening this sheet nor copying it sends anything to an assistant or changes the model. */
export function AssistantSelectionDialog({ context, blocked, onClose, draft }: {
  readonly context: AssistantSelectionContext
  readonly blocked: () => string | null
  readonly onClose: () => void
  readonly draft?: (text: string) => void
}) {
  const [notice, setNotice] = useState<{ kind: 'copied' | 'error'; text: string } | null>(null)
  const text = assistantSelectionPrompt(context)
  const openDraft = () => {
    const why = blocked()
    if (why) { setNotice({ kind: 'error', text: why }); return }
    draft?.(text)
    onClose()
  }
  const copy = async () => {
    const why = blocked()
    if (why) { setNotice({ kind: 'error', text: why }); return }
    try {
      await navigator.clipboard.writeText(text)
      setNotice({ kind: 'copied', text: '已复制。粘贴到你的已连接智能体中，并添加你的请求。' })
    } catch (err) {
      console.error('[assistant selection] writing the clipboard failed', err)
      setNotice({ kind: 'error', text: '浏览器无法复制。请选中下方草稿并自行复制。' })
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent data-testid="assistant-selection-dialog">
        <DialogHeader>
          <DialogTitle>向智能体询问所选内容</DialogTitle>
          <DialogDescription>查看你正在分享的内容。草稿包含 ID 和已保存的版本，而非几何数据。此处不发送任何内容，也不作任何更改。</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{context.element_ids.length} 项已选</Badge>
          <Badge variant="secondary">版本 {context.revision}</Badge>
          <Badge variant="secondary">{context.branch_id ?? 'Main'}</Badge>
        </div>
        <Label htmlFor="assistant-selection-draft">供已连接智能体使用的草稿</Label>
        <Textarea id="assistant-selection-draft" className="font-mono" readOnly rows={8} value={text} />
        {notice?.kind === 'error' ? <Alert variant="destructive"><AlertDescription>{notice.text}</AlertDescription></Alert> : null}
        {notice?.kind === 'copied' ? <p role="status">{notice.text}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => void copy()}>复制草稿</Button>
          {draft ? <Button onClick={openDraft}>打开智能体草稿</Button> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
