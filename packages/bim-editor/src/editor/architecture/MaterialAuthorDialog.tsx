'use client'

import {
  materialRowProblems,
  type MaterialDef,
  type MaterialPattern,
  type MaterialTextureMaps,
} from '@permitzip/bim-kernel'
import { CircleAlert, Palette, Plus, Save, Upload, X } from 'lucide-react'
import {
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { cn } from '../../ui/cn'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/select'
import { Separator } from '../../ui/separator'
import { Slider } from '../../ui/slider'
import { Spinner } from '../../ui/spinner'

export type AuthoredMaterialScope = 'personal' | 'firm' | 'community'

export type AuthoredMaterialLicense =
  | 'CC0-1.0'
  | 'CC-BY-4.0'
  | 'Apache-2.0'
  | 'Proprietary-Firm'

export type AuthoredMaterialPattern = Extract<
  MaterialPattern,
  | 'concrete'
  | 'brick'
  | 'wood'
  | 'stone'
  | 'tile'
  | 'metal'
  | 'glass'
  | 'gypsum'
  | 'fabric'
  | 'solid'
>

export type MaterialTextureMapSlot = 'albedo' | 'normal' | 'roughness'

export interface AuthoredMaterialSubmission {
  readonly scope: AuthoredMaterialScope
  readonly material: MaterialDef
  readonly license?: AuthoredMaterialLicense
  readonly tags?: readonly string[]
}

export interface MaterialAuthorDialogProps {
  /** Controlled open state. When omitted, the dialog manages its own open state. */
  readonly open?: boolean
  /** Callback when the dialog open state changes. */
  readonly onOpenChange?: (open: boolean) => void
  /** Render the built-in `+ New Material` trigger button (defaults to `true`). */
  readonly showTrigger?: boolean
  /** Initial library scope when the form opens or resets (defaults to `'personal'`). */
  readonly defaultScope?: AuthoredMaterialScope
  /** Disable opening or authoring controls (e.g. read-only mode). */
  readonly disabled?: boolean
  /** Invoked with the validated `MaterialDef` and target scope upon submission. */
  readonly onSaveMaterial?: (submission: AuthoredMaterialSubmission) => void | Promise<void>
  /**
   * Optional async uploader for texture map files (albedo, normal, roughness).
   * When omitted, selected images are encoded client-side as base64 `data:image/...` URIs.
   */
  readonly onUploadTextureBlob?: (file: File, slot: MaterialTextureMapSlot) => Promise<string>
  /** Optional extra classes for the built-in trigger button. */
  readonly className?: string
}

interface PatternOption {
  readonly id: AuthoredMaterialPattern
  readonly label: string
}

interface ScopeOption {
  readonly id: AuthoredMaterialScope
  readonly label: string
}

interface LicenseOption {
  readonly id: AuthoredMaterialLicense
  readonly label: string
}

interface UploadedTextureMap {
  readonly filename: string
  readonly uri: string
}

const PATTERN_OPTIONS: readonly PatternOption[] = [
  { id: 'concrete', label: '混凝土' },
  { id: 'brick', label: '砖' },
  { id: 'wood', label: '木' },
  { id: 'stone', label: '石材' },
  { id: 'tile', label: '瓷砖' },
  { id: 'metal', label: '金属' },
  { id: 'glass', label: '玻璃' },
  { id: 'gypsum', label: '石膏' },
  { id: 'fabric', label: '织物' },
  { id: 'solid', label: '实心' },
]

const SCOPE_OPTIONS: readonly ScopeOption[] = [
  { id: 'personal', label: '个人' },
  { id: 'firm', label: '事务所库' },
  { id: 'community', label: '社区目录' },
]

const LICENSE_OPTIONS: readonly LicenseOption[] = [
  { id: 'CC0-1.0', label: 'CC0-1.0（公共领域）' },
  { id: 'CC-BY-4.0', label: 'CC-BY-4.0（署名）' },
  { id: 'Apache-2.0', label: 'Apache-2.0' },
  { id: 'Proprietary-Firm', label: 'Proprietary-Firm（事务所专有）' },
]

const TEXTURE_SLOTS: readonly {
  readonly id: MaterialTextureMapSlot
  readonly label: string
}[] = [
  { id: 'albedo', label: '反照率贴图' },
  { id: 'normal', label: '法线贴图' },
  { id: 'roughness', label: '粗糙度贴图' },
]

const ALLOWED_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
])

const DEFAULT_COLOR = '#d8d2c7'
const DEFAULT_ROUGHNESS = 0.8
const DEFAULT_METALNESS = 0
const DEFAULT_TILE_MM = '1000'
const MAX_TEXTURE_BYTES = 8 * 1024 * 1024
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function isAuthoredPattern(value: string): value is AuthoredMaterialPattern {
  return PATTERN_OPTIONS.some((opt) => opt.id === value)
}

function isAuthoredScope(value: string): value is AuthoredMaterialScope {
  return SCOPE_OPTIONS.some((opt) => opt.id === value)
}

function isAuthoredLicense(value: string): value is AuthoredMaterialLicense {
  return LICENSE_OPTIONS.some((opt) => opt.id === value)
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof (value as { readonly then?: unknown }).then === 'function'
  )
}

function slugifyMaterialName(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return slug.length > 0 ? slug : 'material'
}

function normalizeHexInput(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return ''
  return trimmed.startsWith('#') ? trimmed.toLowerCase() : `#${trimmed.toLowerCase()}`
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100
}

function parseCommaTags(raw: string): readonly string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(',')) {
    const clean = part.trim().toLowerCase()
    if (clean.length > 0 && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  const len = bytes.length
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] ?? 0
    const b1 = i + 1 < len ? (bytes[i + 1] ?? 0) : 0
    const b2 = i + 2 < len ? (bytes[i + 2] ?? 0) : 0
    const triple = (b0 << 16) | (b1 << 8) | b2
    out += BASE64_ALPHABET[(triple >> 18) & 0x3f] ?? ''
    out += BASE64_ALPHABET[(triple >> 12) & 0x3f] ?? ''
    out += i + 1 < len ? (BASE64_ALPHABET[(triple >> 6) & 0x3f] ?? '') : '='
    out += i + 2 < len ? (BASE64_ALPHABET[triple & 0x3f] ?? '') : '='
  }
  return out
}

function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer().then((buf) => new Uint8Array(buf))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result))
      } else {
        reject(new Error('无法读取文件字节'))
      }
    }
    reader.onerror = () => reject(reader.error ?? new Error('无法读取文件'))
    reader.readAsArrayBuffer(file)
  })
}

function resolveImageMimeType(file: File): string | null {
  const direct = file.type.trim().toLowerCase()
  if (direct === 'image/jpg') return 'image/jpeg'
  if (ALLOWED_IMAGE_MIME_TYPES.has(direct)) return direct
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.png')) return 'image/png'
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg'
  if (lowerName.endsWith('.webp')) return 'image/webp'
  return null
}

function patternImageFor(pattern: AuthoredMaterialPattern): string | null {
  switch (pattern) {
    case 'brick':
      return 'repeating-linear-gradient(0deg, rgba(255,255,255,0.24) 0 1px, transparent 1px 8px), repeating-linear-gradient(90deg, rgba(0,0,0,0.16) 0 1px, transparent 1px 14px)'
    case 'wood':
      return 'repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 1px, transparent 1px 5px, rgba(255,255,255,0.08) 5px 8px)'
    case 'tile':
      return 'repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0 1px, transparent 1px 10px), repeating-linear-gradient(90deg, rgba(0,0,0,0.18) 0 1px, transparent 1px 10px)'
    case 'glass':
      return 'linear-gradient(135deg, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.08) 45%, rgba(255,255,255,0.38) 58%, transparent 100%)'
    case 'metal':
      return 'linear-gradient(135deg, rgba(255,255,255,0.44) 0%, rgba(0,0,0,0.12) 48%, rgba(255,255,255,0.32) 100%)'
    case 'concrete':
    case 'stone':
      return 'radial-gradient(rgba(0,0,0,0.14) 1px, transparent 1px), radial-gradient(rgba(255,255,255,0.15) 1px, transparent 1px)'
    case 'fabric':
      return 'repeating-linear-gradient(45deg, rgba(255,255,255,0.14) 0 1px, transparent 1px 5px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.1) 0 1px, transparent 1px 5px)'
    default:
      return null
  }
}

function previewSwatchStyle(
  color: string,
  pattern: AuthoredMaterialPattern,
  roughness: number,
  metalness: number,
  albedoUri?: string,
): CSSProperties {
  const safeColor = HEX_COLOR_RE.test(color) ? color : DEFAULT_COLOR
  const gloss = Math.max(0, Math.min(1, 1 - roughness))
  const specPeak = Math.min(0.75, 0.1 + gloss * 0.35 + metalness * 0.25)
  const specSpread = Math.round(14 + roughness * 38)

  const layers: string[] = [
    `linear-gradient(128deg, rgba(255,255,255,${specPeak.toFixed(2)}) 0%, rgba(255,255,255,0.06) ${specSpread}%, rgba(0,0,0,${(0.08 + metalness * 0.16).toFixed(2)}) 68%, rgba(255,255,255,${(specPeak * 0.55).toFixed(2)}) 100%)`,
  ]

  const patternLayer = patternImageFor(pattern)
  if (patternLayer) {
    layers.push(patternLayer)
  }

  if (albedoUri) {
    layers.push(`url("${albedoUri.replace(/"/g, '%22')}")`)
  }

  const style: CSSProperties = {
    backgroundColor: safeColor,
    backgroundImage: layers.join(', '),
  }

  if (albedoUri) {
    style.backgroundSize = patternLayer ? 'auto, auto, cover' : 'auto, cover'
    style.backgroundPosition = 'center'
  } else if (pattern === 'concrete' || pattern === 'stone') {
    style.backgroundSize = 'auto, 8px 8px, 8px 8px'
  }

  return style
}

function errorMessageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message.trim().length > 0 ? err.message : fallback
}

/**
 * Modal authoring dialog for creating custom PBR materials (color, roughness,
 * metalness, pattern, physical tiling in mm, and optional albedo/normal/roughness
 * texture maps) and saving them to personal, firm, or community libraries.
 */
export function MaterialAuthorDialog({
  open: controlledOpen,
  onOpenChange,
  showTrigger = true,
  defaultScope = 'personal',
  disabled = false,
  onSaveMaterial,
  onUploadTextureBlob,
  className,
}: MaterialAuthorDialogProps): ReactNode {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const [name, setName] = useState('')
  const [pattern, setPattern] = useState<AuthoredMaterialPattern>('concrete')
  const [scope, setScope] = useState<AuthoredMaterialScope>(defaultScope)
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [roughness, setRoughness] = useState<number>(DEFAULT_ROUGHNESS)
  const [metalness, setMetalness] = useState<number>(DEFAULT_METALNESS)
  const [tileWidthInput, setTileWidthInput] = useState(DEFAULT_TILE_MM)
  const [tileHeightInput, setTileHeightInput] = useState(DEFAULT_TILE_MM)
  const [license, setLicense] = useState<AuthoredMaterialLicense>('CC0-1.0')
  const [tagsInput, setTagsInput] = useState('')
  const [textureMaps, setTextureMaps] = useState<
    Partial<Record<MaterialTextureMapSlot, UploadedTextureMap>>
  >({})
  const [uploadingSlot, setUploadingSlot] = useState<MaterialTextureMapSlot | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const albedoInputRef = useRef<HTMLInputElement | null>(null)
  const normalInputRef = useRef<HTMLInputElement | null>(null)
  const roughnessInputRef = useRef<HTMLInputElement | null>(null)

  const slotInputRefs: Readonly<
    Record<MaterialTextureMapSlot, RefObject<HTMLInputElement | null>>
  > = {
    albedo: albedoInputRef,
    normal: normalInputRef,
    roughness: roughnessInputRef,
  }

  const isOpen = controlledOpen ?? uncontrolledOpen

  const resetForm = () => {
    setName('')
    setPattern('concrete')
    setScope(defaultScope)
    setColor(DEFAULT_COLOR)
    setRoughness(DEFAULT_ROUGHNESS)
    setMetalness(DEFAULT_METALNESS)
    setTileWidthInput(DEFAULT_TILE_MM)
    setTileHeightInput(DEFAULT_TILE_MM)
    setLicense('CC0-1.0')
    setTagsInput('')
    setTextureMaps({})
    setUploadingSlot(null)
    setValidationError(null)
  }

  const handleOpenChange = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next)
    onOpenChange?.(next)
    if (!next) {
      setValidationError(null)
    }
  }

  const normalizedColor = normalizeHexInput(color)
  const busy = disabled || submitting || uploadingSlot !== null

  const handleTextureFileChange = async (
    slot: MaterialTextureMapSlot,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const mimeType = resolveImageMimeType(file)
    if (!mimeType) {
      setValidationError(
        `不支持的${slot}贴图格式，请选择 PNG、JPEG 或 WebP 图片。`,
      )
      return
    }

    if (file.size > MAX_TEXTURE_BYTES) {
      setValidationError(
        `所选${slot}贴图超过 8 MB 上限（${Math.ceil(file.size / (1024 * 1024))} MB）。`,
      )
      return
    }

    setValidationError(null)
    setUploadingSlot(slot)
    try {
      let uri: string
      if (onUploadTextureBlob) {
        uri = await onUploadTextureBlob(file, slot)
      } else {
        const bytes = await readFileBytes(file)
        if (bytes.byteLength > MAX_TEXTURE_BYTES) {
          setValidationError(`所选的${slot}贴图超过 8 MB 限制。`)
          return
        }
        uri = `data:${mimeType};base64,${bytesToBase64(bytes)}`
      }
      setTextureMaps((prev) => ({
        ...prev,
        [slot]: { filename: file.name, uri },
      }))
    } catch (err: unknown) {
      setValidationError(errorMessageOf(err, `无法加载${slot}贴图。`))
    } finally {
      setUploadingSlot(null)
    }
  }

  const handleClearTextureSlot = (slot: MaterialTextureMapSlot) => {
    setTextureMaps((prev) => {
      const next = { ...prev }
      delete next[slot]
      return next
    })
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return

    const trimmedName = name.trim()
    if (trimmedName.length === 0) {
      setValidationError('保存前请输入材质名称。')
      return
    }

    if (!HEX_COLOR_RE.test(normalizedColor)) {
      setValidationError('基础色必须是有效的 6 位十六进制代码，例如 #d8d2c7。')
      return
    }

    const tileWidthMm = Number(tileWidthInput.trim())
    const tileHeightMm = Number(tileHeightInput.trim())
    if (!Number.isFinite(tileWidthMm) || tileWidthMm <= 0) {
      setValidationError('贴图宽度（mm）必须是正数。')
      return
    }
    if (!Number.isFinite(tileHeightMm) || tileHeightMm <= 0) {
      setValidationError('贴图高度（mm）必须是正数。')
      return
    }

    const textures: MaterialTextureMaps = {
      tileWidthMm,
      tileHeightMm,
      ...(textureMaps.albedo ? { albedo: textureMaps.albedo.uri } : {}),
      ...(textureMaps.normal ? { normal: textureMaps.normal.uri } : {}),
      ...(textureMaps.roughness ? { roughness: textureMaps.roughness.uri } : {}),
    }

    const material: MaterialDef = {
      id: `custom.${slugifyMaterialName(trimmedName)}`,
      name: trimmedName,
      category: pattern,
      color: normalizedColor,
      roughness: roundTwoDecimals(roughness),
      metalness: roundTwoDecimals(metalness),
      pattern,
      textures,
    }

    const problems = materialRowProblems([material])
    if (problems.length > 0) {
      setValidationError(problems[0] ?? '无效的材质定义。')
      return
    }

    setValidationError(null)
    const tags = parseCommaTags(tagsInput)
    const submission: AuthoredMaterialSubmission = {
      scope,
      material,
      license,
      ...(tags.length > 0 ? { tags } : {}),
    }

    if (!onSaveMaterial) {
      resetForm()
      handleOpenChange(false)
      return
    }

    try {
      const result = onSaveMaterial(submission)
      if (isPromiseLike(result)) {
        setSubmitting(true)
        void Promise.resolve(result)
          .then(() => {
            resetForm()
            handleOpenChange(false)
          })
          .catch((err: unknown) => {
            setValidationError(errorMessageOf(err, '无法将材质保存到库。'))
          })
          .finally(() => {
            setSubmitting(false)
          })
      } else {
        resetForm()
        handleOpenChange(false)
      }
    } catch (err: unknown) {
      setValidationError(errorMessageOf(err, '无法将材质保存到库。'))
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      {showTrigger ? (
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            data-testid="material-author-trigger"
            className={cn('h-7 gap-1.5 px-2.5 text-xs', className)}
          >
            <Plus data-icon="inline-start" />
            新建材质
          </Button>
        </DialogTrigger>
      ) : null}

      <DialogContent
        data-testid="material-author-dialog"
        className="flex max-h-[88vh] flex-col gap-4 overflow-hidden border-border bg-popover text-foreground sm:max-w-xl"
      >
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Palette className="size-4 text-muted-foreground" />
            创建 PBR 材质
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            定义表面颜色、基于物理的粗糙度与金属度、贴图尺寸，以及可选的贴图，保存到你的库中。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            <FieldGroup className="gap-3.5">
              {/* Live shaded PBR swatch preview */}
              <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 p-2.5">
                <div
                  data-testid="material-author-swatch-preview"
                  aria-label="实时 PBR 材质样块预览"
                  className="size-16 shrink-0 rounded-md border border-border shadow-xs"
                  style={previewSwatchStyle(
                    normalizedColor,
                    pattern,
                    roughness,
                    metalness,
                    textureMaps.albedo?.uri,
                  )}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-foreground">
                      {name.trim() || '未命名材质'}
                    </span>
                    <Badge variant="outline" className="px-1.5 py-0 font-mono text-[10px]">
                      custom.{slugifyMaterialName(name)}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                    <Badge variant="secondary" className="px-1.5 py-0 font-mono text-[10px]">
                      {(HEX_COLOR_RE.test(normalizedColor) ? normalizedColor : DEFAULT_COLOR).toUpperCase()}
                    </Badge>
                    <span>R {roughness.toFixed(2)}</span>
                    <span>·</span>
                    <span>M {metalness.toFixed(2)}</span>
                    <span>·</span>
                    <span>
                      {tileWidthInput || DEFAULT_TILE_MM} × {tileHeightInput || DEFAULT_TILE_MM} mm
                    </span>
                  </div>
                </div>
              </div>

              {/* Name */}
              <Field className="gap-1.5">
                <FieldLabel
                  htmlFor="material-author-name"
                  className="text-xs font-medium text-foreground"
                >
                  材质名称
                </FieldLabel>
                <Input
                  id="material-author-name"
                  data-testid="material-author-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (validationError) setValidationError(null)
                  }}
                  placeholder="如：磨光石灰华"
                  disabled={busy}
                  className="h-8 text-xs"
                />
              </Field>

              {/* Category/Pattern & Scope */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-pattern"
                    className="text-xs font-medium text-foreground"
                  >
                    类别 / 图案
                  </FieldLabel>
                  <Select
                    value={pattern}
                    disabled={busy}
                    onValueChange={(next) => {
                      if (isAuthoredPattern(next)) setPattern(next)
                    }}
                  >
                    <SelectTrigger
                      id="material-author-pattern"
                      size="sm"
                      aria-label="材质图案"
                      data-testid="material-author-pattern"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {PATTERN_OPTIONS.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id} className="text-xs">
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-scope"
                    className="text-xs font-medium text-foreground"
                  >
                    库范围
                  </FieldLabel>
                  <Select
                    value={scope}
                    disabled={busy}
                    onValueChange={(next) => {
                      if (isAuthoredScope(next)) setScope(next)
                    }}
                  >
                    <SelectTrigger
                      id="material-author-scope"
                      size="sm"
                      aria-label="材质范围"
                      data-testid="material-author-scope"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {SCOPE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id} className="text-xs">
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              {/* Base Color & Tile Dimensions */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-color"
                    className="text-xs font-medium text-foreground"
                  >
                    基色（十六进制）
                  </FieldLabel>
                  <Input
                    id="material-author-color"
                    data-testid="material-author-color"
                    value={color}
                    onChange={(e) => {
                      setColor(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    placeholder="#d8d2c7"
                    disabled={busy}
                    className="h-8 font-mono text-xs"
                  />
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-tile-width"
                    className="text-xs font-medium text-foreground"
                  >
                    贴片宽度（mm）
                  </FieldLabel>
                  <Input
                    id="material-author-tile-width"
                    data-testid="material-author-tile-width"
                    type="number"
                    min="1"
                    step="10"
                    value={tileWidthInput}
                    onChange={(e) => {
                      setTileWidthInput(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    disabled={busy}
                    className="h-8 text-xs tabular-nums"
                  />
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-tile-height"
                    className="text-xs font-medium text-foreground"
                  >
                    贴片高度（mm）
                  </FieldLabel>
                  <Input
                    id="material-author-tile-height"
                    data-testid="material-author-tile-height"
                    type="number"
                    min="1"
                    step="10"
                    value={tileHeightInput}
                    onChange={(e) => {
                      setTileHeightInput(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    disabled={busy}
                    className="h-8 text-xs tabular-nums"
                  />
                </Field>
              </div>

              {/* 粗糙度 & 金属度 Sliders */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field className="gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel className="text-xs font-medium text-foreground">
                      粗糙度
                    </FieldLabel>
                    <span
                      data-testid="material-author-roughness-value"
                      className="font-mono text-xs text-muted-foreground tabular-nums"
                    >
                      {roughness.toFixed(2)}
                    </span>
                  </div>
                  <Slider
                    data-testid="material-author-roughness-slider"
                    aria-label="粗糙度"
                    min={0}
                    max={1}
                    step={0.05}
                    value={[roughness]}
                    disabled={busy}
                    onValueChange={(vals) => {
                      const next = vals[0]
                      if (typeof next === 'number' && Number.isFinite(next)) {
                        setRoughness(roundTwoDecimals(next))
                      }
                    }}
                  />
                </Field>

                <Field className="gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel className="text-xs font-medium text-foreground">
                      金属度
                    </FieldLabel>
                    <span
                      data-testid="material-author-metalness-value"
                      className="font-mono text-xs text-muted-foreground tabular-nums"
                    >
                      {metalness.toFixed(2)}
                    </span>
                  </div>
                  <Slider
                    data-testid="material-author-metalness-slider"
                    aria-label="金属度"
                    min={0}
                    max={1}
                    step={0.05}
                    value={[metalness]}
                    disabled={busy}
                    onValueChange={(vals) => {
                      const next = vals[0]
                      if (typeof next === 'number' && Number.isFinite(next)) {
                        setMetalness(roundTwoDecimals(next))
                      }
                    }}
                  />
                </Field>
              </div>

              <Separator />

              {/* Optional Texture Maps (Albedo / Normal / 粗糙度) */}
              <Field className="gap-2">
                <FieldLabel className="text-xs font-medium text-foreground">
                  可选 PBR 纹理贴图
                </FieldLabel>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {TEXTURE_SLOTS.map((slot) => {
                    const attached = textureMaps[slot.id]
                    const isUploading = uploadingSlot === slot.id
                    return (
                      <div
                        key={slot.id}
                        className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/30 p-2"
                      >
                        <span className="text-[11px] font-medium text-foreground">
                          {slot.label}
                        </span>
                        <Input
                          ref={slotInputRefs[slot.id]}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          aria-label={`上传 ${slot.label}`}
                          data-testid={`material-author-map-${slot.id}`}
                          disabled={busy}
                          className="hidden"
                          onChange={(e) => {
                            void handleTextureFileChange(slot.id, e)
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={busy}
                          onClick={() => slotInputRefs[slot.id].current?.click()}
                          className="w-full"
                        >
                          {isUploading ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <Upload data-icon="inline-start" />
                          )}
                          {isUploading ? '加载中…' : attached ? '替换' : '选择图片'}
                        </Button>
                        {attached ? (
                          <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                            <span className="truncate text-foreground" title={attached.filename}>
                              {attached.filename}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              disabled={busy}
                              aria-label={`清除 ${slot.label}`}
                              onClick={() => handleClearTextureSlot(slot.id)}
                            >
                              <X />
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground">
                            PNG、JPEG 或 WebP
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
                <FieldDescription className="text-[11px] text-muted-foreground">
                  贴图宽高定义世界尺度 3D 表面上的一次无缝重复。
                </FieldDescription>
              </Field>

              {/* 许可 & 标签 */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-license"
                    className="text-xs font-medium text-foreground"
                  >
                    许可
                  </FieldLabel>
                  <Select
                    value={license}
                    disabled={busy}
                    onValueChange={(next) => {
                      if (isAuthoredLicense(next)) setLicense(next)
                    }}
                  >
                    <SelectTrigger
                      id="material-author-license"
                      size="sm"
                      aria-label="材质许可"
                      data-testid="material-author-license"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {LICENSE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id} className="text-xs">
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="material-author-tags"
                    className="text-xs font-medium text-foreground"
                  >
                    标签
                  </FieldLabel>
                  <Input
                    id="material-author-tags"
                    data-testid="material-author-tags"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="外墙、饰面、哑光"
                    disabled={busy}
                    className="h-8 text-xs"
                  />
                </Field>
              </div>
            </FieldGroup>
          </div>

          {validationError ? (
            <Alert variant="destructive" data-testid="material-author-error" className="shrink-0">
              <CircleAlert />
              <AlertTitle>无法保存材质</AlertTitle>
              <AlertDescription>{validationError}</AlertDescription>
            </Alert>
          ) : null}

          <Separator className="shrink-0" />

          <DialogFooter className="shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              data-testid="material-author-cancel"
              onClick={() => handleOpenChange(false)}
            >
              取消
            </Button>
            <Button
              type="submit"
              variant="default"
              size="sm"
              disabled={busy}
              data-testid="material-author-submit"
            >
              {submitting ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save data-icon="inline-start" />
              )}
              {submitting ? '保存中…' : '保存材质到库'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
