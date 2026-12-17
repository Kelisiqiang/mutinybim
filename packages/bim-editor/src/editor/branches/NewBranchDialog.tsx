"use client";

import { useState } from "react";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../../ui/field";
import { Input } from "../../ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import { Spinner } from "../../ui/spinner";
import type { VersionEntry } from "../../contracts/building-model/branch-versions";

export interface NewBranchDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Versions to start from ("Now" first); null while they load. */
  readonly versions: readonly VersionEntry[] | null;
  /** Preselected version key (from Versions › New branch from this version). */
  readonly fromKey?: string;
  /** Starts the branch; throws an Error with words to show when refused. */
  readonly onCreate: (
    name: string,
    fromRevision: number | undefined,
  ) => Promise<void>;
}

/** New branch: a name and where it starts (now, or a saved or issued version). Esc and Cancel close it without starting anything. */
export function NewBranchDialog({
  open,
  onOpenChange,
  versions,
  fromKey,
  onCreate,
}: NewBranchDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>新建分支</DialogTitle>
          <DialogDescription>
            你和其他人可以更改的模型副本。主干在合并落地之前不会改变。
          </DialogDescription>
        </DialogHeader>
        {/* Mounted per opening, so every opening starts blank at the chosen version. */}
        {open ? (
          <NewBranchForm
            key={fromKey ?? "now"}
            versions={versions}
            fromKey={fromKey}
            onCreate={onCreate}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function NewBranchForm({
  versions,
  fromKey,
  onCreate,
  onDone,
}: Pick<NewBranchDialogProps, "versions" | "fromKey" | "onCreate"> & {
  readonly onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState(fromKey ?? "now");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const picked = versions?.find((v) => v.key === from) ?? null;
  const trimmed = name.trim();
  const blocked =
    trimmed.length === 0
      ? '请为分支命名。'
      : versions === null
        ? '版本仍在加载中。'
        : null;

  async function submit() {
    if (blocked) return;
    setSaving(true);
    setError(null);
    try {
      await onCreate(
        trimmed,
        picked && picked.kind !== "now" ? picked.revision : undefined,
      );
      onDone();
    } catch (err) {
      console.error("[NewBranchDialog] starting the branch failed", err);
      setError(
        err instanceof Error
          ? err.message
          : '无法启动分支，请重试。',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="new-branch-name">名称</FieldLabel>
          <Input
            id="new-branch-name"
            value={name}
            maxLength={80}
            autoFocus
            placeholder="如：大堂方案 B"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="new-branch-from">起始版本</FieldLabel>
          {versions === null ? (
            <div
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Spinner aria-hidden /> 正在加载版本…
            </div>
          ) : (
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger id="new-branch-from" aria-label="起始版本">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {versions.map((v) => (
                  <SelectItem key={v.key} value={v.key}>
                    {v.kind === "now"
                      ? "当前"
                      : `${v.label}（版本 ${v.revision}）`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {picked ? <FieldDescription>{picked.detail}</FieldDescription> : null}
        </Field>
        {error ? <FieldError>{error}</FieldError> : null}
      </FieldGroup>
      <DialogFooter className="mt-4">
        <DialogClose asChild>
          <Button type="button" variant="outline">
            取消
          </Button>
        </DialogClose>
        <Button
          type="submit"
          disabled={blocked !== null || saving}
          title={blocked ?? undefined}
        >
          {saving ? <Spinner aria-hidden /> : null}
          启动分支
        </Button>
      </DialogFooter>
    </form>
  );
}
