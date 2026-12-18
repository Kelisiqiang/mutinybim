'use client'

import { useId, useState, type ChangeEvent } from 'react'
import { payloadDigest } from '@permitzip/bim-kernel'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'

type Check = 'reading' | 'match' | 'different' | 'unreadable'

const checkMessage: Record<Check, string> = {
  reading: '正在检查文件…',
  match: '该文件与链接的版本一致。',
  different: '该文件与链接的版本不同。如需保留当前底图，请单独链接新图纸。',
  unreadable: '无法读取该文件。请选择一个可用的副本进行检查。',
}

/** Recheck explicitly chosen bytes without changing the saved pointer, vectors, or placement. */
export function UnderlaySourceCheck({ name, digest }: { readonly name: string; readonly digest: string }) {
  const inputId = useId()
  const [check, setCheck] = useState<Check | null>(null)

  async function checkFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setCheck('reading')
    try {
      const observed = payloadDigest(new Uint8Array(await file.arrayBuffer()))
      setCheck(observed === digest ? 'match' : 'different')
    } catch {
      setCheck('unreadable')
    }
  }

  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={inputId} className="text-xs">核对 {name} 的原始文件</FieldLabel>
      <Input
        id={inputId}
        type="file"
        accept=".dwg,.dxf,.pdf"
        className="h-7 text-xs"
        onChange={checkFile}
        disabled={check === 'reading'}
        aria-describedby={`${inputId}-result`}
      />
      <p className="text-xs text-muted-foreground" role="status" id={`${inputId}-result`}>
        {check ? checkMessage[check] : '选择一份原始或已迁移的副本进行比对。文件保留在本设备。'}
      </p>
    </Field>
  )
}
