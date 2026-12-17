'use client'

import { useCallback, useEffect, useState } from 'react'
import { Eye, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { titleBlockOrientationOf, type TitleBlockDefinition } from '@permitzip/bim-kernel'
import {
  Badge,
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@permitzip/bim-ui'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { SettingsCard, SettingsLoadError, SettingsLoading } from '../../ui/settings-page'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { loadTitleBlocksFrom, makeDefaultTitleBlockFrom, type TitleBlockList } from './title-blocks-client'
import { TitleBlockGraphicDialog, TitleBlockSvgPreview, createStarterGraphicTitleBlock } from './TitleBlockGraphicDialog'

type LoadState = { readonly kind: 'loading' } | { readonly kind: 'ready'; readonly list: TitleBlockList } | { readonly kind: 'error'; readonly message: string }

interface InspectorTarget {
  readonly name: string
  readonly definition: TitleBlockDefinition
}

const inches = (mm: number) => Math.round(mm / 25.4)

/**
 * Library › Title blocks (round 15, SH15; #1063 graphic title blocks): every
 * title block in the firm library with a live kernel SVG vector preview, its
 * paper and strip orientation, an interactive graphic inspector/author dialog,
 * and the firm default new sheets start with. A sheet keeps the title block it
 * was given, so changing the default never redraws an issued sheet;
 * Sheets › Title block switches one sheet.
 */
export function TitleBlocksSection({
  load: loadOverride,
  makeDefault: makeDefaultOverride,
  publish: publishOverride,
}: {
  readonly load?: () => Promise<TitleBlockList>
  readonly makeDefault?: (id: string) => Promise<void>
  readonly publish?: (input: { readonly name: string; readonly definition: TitleBlockDefinition }) => Promise<void>
}) {
  const titleBlocks = useEditorHost().data.titleBlocks
  const load = useCallback(() => (loadOverride ? loadOverride() : loadTitleBlocksFrom(titleBlocks)), [loadOverride, titleBlocks])
  const makeDefault = (id: string) => (makeDefaultOverride ? makeDefaultOverride(id) : makeDefaultTitleBlockFrom(titleBlocks, id))
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [saving, setSaving] = useState<string | null>(null)
  const [inspector, setInspector] = useState<InspectorTarget | null>(null)

  const fetchList = useCallback(() => {
    load()
      .then((list) => setState({ kind: 'ready', list }))
      .catch((err: unknown) => {
        console.error('[TitleBlocksSection] the title blocks failed to load', err)
        setState({ kind: 'error', message: `标题栏读取失败（${err instanceof Error ? err.message : '未知错误'}）。` })
      })
  }, [load])

  useEffect(() => {
    fetchList()
  }, [fetchList])

  if (state.kind === 'loading') return <SettingsLoading rows={3} label="加载标题栏" />
  if (state.kind === 'error')
    return (
      <SettingsLoadError
        title="标题栏加载失败"
        message={state.message}
        onRetry={() => {
          setState({ kind: 'loading' })
          fetchList()
        }}
      />
    )

  const { choices, canWrite } = state.list
  const blocked = canWrite ? null : '将标题栏设为默认需要 MutinyBIM 库发布。'

  const choose = async (id: string, name: string) => {
    setSaving(id)
    try {
      await makeDefault(id)
      toast.success(`${name} 已设为新图纸的默认标题栏`)
      fetchList()
    } catch (err) {
      console.error('[TitleBlocksSection] make default failed', err)
      toast.error(`${name} 无法设为默认：${err instanceof Error ? err.message : '未知错误'}`)
    } finally {
      setSaving(null)
    }
  }

  const handlePublish = publishOverride
    ? async (input: { readonly name: string; readonly definition: TitleBlockDefinition }) => {
        await publishOverride(input)
        fetchList()
      }
    : undefined

  const openNewGraphic = () => {
    setInspector({
      name: '自定义图形标题栏',
      definition: createStarterGraphicTitleBlock('bottom'),
    })
  }

  return (
    <>
      <SettingsCard
        id="title-blocks"
        title="标题栏"
        description="图纸可用的标题栏，含实时矢量预览、纸张尺寸和栏位方向。新图纸使用默认标题栏；图纸会保留自己的标题栏，直到你在「图纸 › 标题栏」中更改。"
        actions={
          <Button type="button" size="sm" variant="outline" onClick={openNewGraphic}>
            <Plus className="h-3.5 w-3.5" />
            新建图形标题栏
          </Button>
        }
      >
        {choices.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>库中没有标题栏</EmptyTitle>
              <EmptyDescription>在事务所添加标题栏之前，图纸使用内置的 MutinyBIM 标题栏。</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" size="sm" variant="outline" onClick={openNewGraphic}>
                <Plus className="h-3.5 w-3.5" />
                创建图形标题栏
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Table aria-label="标题栏">
            <TableHeader>
              <TableRow>
                <TableHead>预览</TableHead>
                <TableHead>标题栏</TableHead>
                <TableHead>纸张与布局</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {choices.map((c) => {
                const def = c.row.definition
                const paper = def.paperMm
                const orientation = titleBlockOrientationOf(def)
                const graphicCount = def.slots.filter((s) => s.kind === 'graphic').length
                const defaultButton = (
                  <Button size="sm" variant="outline" disabled={Boolean(blocked) || saving !== null} onClick={() => void choose(c.id, c.name)}>
                    {saving === c.id ? '保存中…' : '设为默认'}
                  </Button>
                )
                return (
                  <TableRow key={c.id}>
                    <TableCell className="w-32">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setInspector({ name: c.name, definition: def })}
                        className="block h-auto rounded-(--mutiny-radius) p-0 hover:bg-transparent focus-visible:ring-2 focus-visible:ring-(--mutiny-focus-ring)"
                        aria-label={`检查 ${c.name} 标题栏预览`}
                      >
                        <TitleBlockSvgPreview definition={def} compact showDrawingArea={false} />
                      </Button>
                    </TableCell>
                    <TableCell className="font-medium text-(--mutiny-text)">
                      <div className="flex flex-col gap-1">
                        <span>{c.name}</span>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline">{orientation === 'bottom' ? '底缘栏' : '右缘栏'}</Badge>
                          <Badge variant="secondary">{def.slots.length} 个栏位</Badge>
                          {graphicCount > 0 && <Badge variant="default">{graphicCount} 个图形</Badge>}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-(--mutiny-muted)">
                      {c.paperName} · {inches(paper.y)} × {inches(paper.x)} 英寸，横向
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setInspector({ name: c.name, definition: def })}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          检查
                        </Button>
                        {c.isDefault ? (
                          <Badge variant="secondary">默认</Badge>
                        ) : blocked ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span>{defaultButton}</span>
                            </TooltipTrigger>
                            <TooltipContent>{blocked}</TooltipContent>
                          </Tooltip>
                        ) : (
                          defaultButton
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </SettingsCard>

      {inspector && (
        <TitleBlockGraphicDialog
          open={true}
          initialName={inspector.name}
          initialDefinition={inspector.definition}
          canPublish={canWrite}
          onPublish={handlePublish}
          onClose={() => setInspector(null)}
        />
      )}
    </>
  )
}
