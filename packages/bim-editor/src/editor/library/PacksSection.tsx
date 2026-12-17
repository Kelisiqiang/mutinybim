'use client'

import { useCallback, useEffect, useState } from 'react'
import { PackageOpen } from 'lucide-react'
import type { PackSummary } from '@permitzip/bim-pack'
import { Badge } from '../../ui/badge'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { SettingsCard, SettingsLoadError, SettingsLoading } from '../../ui/settings-page'
import { addonContents } from '../contributions/registry'
import { PREVIEW_NOTE } from '../settings/AddonsPreviewNote'

/** The catalogue plus which add-ons are Preview (results not yet for issued drawings). */
export interface PackCatalogue {
  readonly rows: readonly PackSummary[]
  readonly previewIds: ReadonlySet<string>
}

type LoadState = { readonly kind: 'loading' } | ({ readonly kind: 'ready' } & PackCatalogue) | { readonly kind: 'error'; readonly message: string }

/** "Services (3), Network adapters (1)": what a pack adds, in words. */
function addsInWords(row: PackSummary): string {
  if (row.missing) return '此服务器上没有'
  const engine = row.contributes.map((c) => `${c.label} (${c.count})`)
  const screens = addonContents(row.id)
  const parts = screens.length > 0 ? [...engine, `界面: ${screens.join(', ')}`] : engine
  return parts.length === 0 ? '—' : parts.join(', ')
}

/** The pack catalogue (first-party trades and this server's add-ons), loaded on its own so the rest of the page never waits for it. */
function loadPackCatalogue(): Promise<PackCatalogue> {
  return Promise.all([import('@permitzip/bim-pack'), import('../../contracts/building-model/installed-packs')]).then(([pack, host]) => ({ rows: pack.describePacks(host.installedPacks()), previewIds: host.PREVIEW_PACK_IDS }))
}

/**
 * Settings › MutinyBIM library › Add-ons: the packs this server can open
 * models with. Read-only. The first-party trades are listed as built in;
 * installed add-ons carry a Preview badge until their results are for issued
 * drawings, and each model switches them on in Building Model › Manage ›
 * Model settings › Add-ons.
 */
export function PacksSection({ loadCatalogue = loadPackCatalogue }: { readonly loadCatalogue?: () => Promise<PackCatalogue> }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })

  const fetchRows = useCallback(() => {
    loadCatalogue()
      .then((catalogue) => setState({ kind: 'ready', ...catalogue }))
      .catch((err: unknown) => {
        console.error('[PacksSection] the add-on list failed to load', err)
        setState({ kind: 'error', message: `无法读取附加组件列表（${err instanceof Error ? err.message : '未知错误'}）。模型仍以内置工种打开。` })
      })
  }, [loadCatalogue])

  useEffect(() => {
    fetchRows()
  }, [fetchRows])

  const retry = () => {
    setState({ kind: 'loading' })
    fetchRows()
  }

  if (state.kind === 'loading') return <SettingsLoading rows={3} label="正在加载附加组件" />
  if (state.kind === 'error') return <SettingsLoadError title="附加组件加载失败" message={state.message} onRetry={retry} />

  const others = state.rows.filter((r) => !r.firstParty)
  return (
    <SettingsCard id="add-ons" title="附加组件" description="此服务器上模型可用的工种与附加组件。内置工种随 MutinyBIM 提供；其他附加组件按服务器安装，并在「建筑模型 › 管理 › 模型设置 › 附加组件」中按模型启用。">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>附加组件</TableHead>
            <TableHead>版本</TableHead>
            <TableHead>新增内容</TableHead>
            <TableHead>状态</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.rows.map((row) => (
            <TableRow key={`${row.id}@${row.version}`}>
              <TableCell>
                <div className="font-medium">{row.name}</div>
                {row.description ? <div className="text-muted-foreground text-xs">{row.description}</div> : null}
              </TableCell>
              <TableCell className="tabular-nums">{row.version}</TableCell>
              <TableCell className="text-muted-foreground text-sm">{addsInWords(row)}</TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1">
                  {row.firstParty ? <Badge variant="secondary">内置</Badge> : row.missing ? <Badge variant="destructive">未安装</Badge> : <Badge variant="outline">已安装</Badge>}
                  {!row.firstParty && !row.missing && state.previewIds.has(row.id) ? <Badge variant="outline">预览</Badge> : null}
                </div>
                {!row.firstParty && !row.missing && state.previewIds.has(row.id) ? <div className="text-warning-700 text-xs">{PREVIEW_NOTE}</div> : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {others.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageOpen />
            </EmptyMedia>
            <EmptyTitle>暂无其他附加组件</EmptyTitle>
            <EmptyDescription>此服务器上仅安装了内置工种。结构与市政附加组件安装后将显示在此处。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
    </SettingsCard>
  )
}
