'use client'

import { useState } from 'react'
import { Save } from 'lucide-react'
import { Button } from '../ui/button'
import { Field, FieldDescription, FieldLabel } from '../ui/field'
import { Spinner } from '../ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group'
import { defaultsFromChoices } from './route-defaults'
import type { RouteChoices } from './RoutePanel'
import type { RouteDefaultsApi } from './use-route-defaults'

/**
 * "My defaults" in the Route panel: what the panel opened with, saving the
 * current choices for this project or every project, and forgetting them.
 * Saved in the database per person, so they follow the person anywhere.
 */
export function RouteDefaultsControl({ choices, api }: { choices: RouteChoices; api: RouteDefaultsApi }) {
  const [scope, setScope] = useState<'project' | 'all'>('all')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null)
  const { domain, settings } = defaultsFromChoices(choices)
  const row = api.state.status === 'ready' ? api.state.rows.find((r) => r.domain === domain) : undefined
  const saved = scope === 'project' ? row?.thisProject : row?.allProjects
  const where = scope === 'project' ? '本项目' : '所有项目'

  const status =
    api.state.status === 'loading'
      ? '正在加载你的默认设置…'
      : api.state.status === 'error'
        ? `无法加载已保存的默认设置：${api.state.message}。保存仍可用。`
        : row?.thisProject
          ? `已按你在本项目的 ${domain} 默认设置打开。`
          : row?.allProjects
            ? `已按你在所有项目的 ${domain} 默认设置打开。`
            : `尚未保存 ${domain} 默认设置；面板按标准选项打开。`

  const run = async (next: typeof settings | null, done: string) => {
    setBusy(true)
    const err = await api.save(domain, scope, next)
    setBusy(false)
    setMessage(err ? { error: true, text: err } : { error: false, text: done })
  }

  return (
    <Field data-testid="route-defaults">
      <FieldLabel htmlFor="bm-route-defaults-scope">我的默认设置</FieldLabel>
      <FieldDescription className={api.state.status === 'error' ? 'text-danger-600' : undefined} data-testid="route-defaults-status">
        {api.state.status === 'loading' && <Spinner data-icon="inline-start" />}
        {status}
      </FieldDescription>
      <ToggleGroup id="bm-route-defaults-scope" type="single" variant="outline" size="sm" value={scope} onValueChange={(v) => (v === 'project' || v === 'all') && setScope(v)} aria-label="保存我的默认设置范围为">
        <ToggleGroupItem value="all">所有项目</ToggleGroupItem>
        <ToggleGroupItem value="project">本项目</ToggleGroupItem>
      </ToggleGroup>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(settings, `已保存：新的 ${domain} 管路在${where}按此方式开始。`)} data-testid="route-defaults-save">
          {busy ? <Spinner data-icon="inline-start" /> : <Save data-icon="inline-start" />}
          保存为我的默认设置
        </Button>
        <Button size="sm" variant="ghost" disabled={busy || !saved} title={saved ? undefined : `${where}没有已保存的内容`} onClick={() => run(null, `已忘记你在${where}的 ${domain} 默认设置。`)} data-testid="route-defaults-clear">
          忘记
        </Button>
      </div>
      {message && (
        <FieldDescription className={message.error ? 'text-danger-600' : 'text-success-700'} role={message.error ? 'alert' : 'status'} data-testid="route-defaults-message">
          {message.text}
        </FieldDescription>
      )}
      <FieldDescription>保存上方所示的形状、尺寸、保温、弯头、支管升高等设置，仅对你本人生效。本项目的默认设置优先于所有项目的设置。</FieldDescription>
    </Field>
  )
}
