/** @jsxRuntime automatic */
/**
 * The app's pages, each a function of what it shows, drawn only with the
 * MutinyBIM primitives (packages/bim-ui). Every list has an empty state;
 * every form says what went wrong in words.
 */
import type { HostedApprovalCard, HostedApprovalDetail, HostedApprovalSubmission } from "./hosted-approvals";
import type { ComponentProps, ReactNode } from "react";
import { randomUUID } from "node:crypto";
import { cliGrant } from "./cli-grant";
import { requestedPlanReview, returnedPlanReview } from "./approval-feedback";
import { ApprovalPlanView, type ApprovalPlanMode } from "./approval-plan-view";
import { approvalPlanEvidence } from "./approval-plan";
import { Alert, Badge, Button, buttonVariants, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, cn, Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, Field, FieldHint, Input, Label, NativeSelect, Separator, Textarea } from "@permitzip/bim-ui";
import type { OAuthProviderConfig, QuoteConfig, WebConfig } from "./config";
import { approvalTitle, type PendingApproval } from "./assistant-approvals";
import type { ActiveSessionRow, AgentKeyRow, AssistantGrantRow, LinkedModelRow, ModelAccess, ModelCreation, ModelRow, SharedModelRow, ShareRow, UserRow } from "./db";
import type { LinkedProvider, LinkedView } from "./linked-hosts";
import { DEFAULT_STARTER, HOST_STARTER_ADDONS, previewsOfStarters, type ModelSummary, type PrivateCopySharing, type StarterPreview } from "./models";
import { fileGroups, fileKindHint, fileKindLabel, formatBytes, type ModelFile, type ModelFileDetail } from "./model-files";
import { INVITATION_DAYS, type Invitation, type InvitationCard } from "./model-invitations";
import type { Transfer } from "./model-transfers";
import type { PublishableNote } from "./note-publication";
import { formatWhen, page, waitingApprovalsOf, type Flash, type FrameUser } from "./ui";

function frameUser(user: UserRow): FrameUser {
  return { displayName: user.display_name, email: user.email, scheme: user.color_scheme, waitingApprovals: waitingApprovalsOf(user.id) };
}

function providerName(p: OAuthProviderConfig): string {
  return p.label.replace(/^Log in with /i, "");
}

function PageTitle({ children, lede }: { children: ReactNode; lede?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl leading-tight">{children}</h1>
      {lede ? <p className="max-w-prose text-base/relaxed text-(--mutiny-muted)">{lede}</p> : null}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor">
      <path d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.24-.92 2.29-1.97 2.99v2.48h3.19c1.86-1.72 2.94-4.25 2.94-7.24 0-.42-.04-.83-.11-1.21h-.14Z" />
      <path d="M12.17 22c2.66 0 4.89-.88 6.52-2.38l-3.19-2.48c-.88.59-2.01.94-3.33.94-2.56 0-4.73-1.73-5.51-4.05H3.37v2.55A9.83 9.83 0 0 0 12.17 22Z" />
      <path d="M6.66 14.03a5.9 5.9 0 0 1 0-3.79V7.69H3.37a9.83 9.83 0 0 0 0 8.89l3.29-2.55Z" />
      <path d="M12.17 5.92c1.45 0 2.74.5 3.76 1.48l2.82-2.82C17.05 2.99 14.82 2 12.17 2a9.83 9.83 0 0 0-8.8 5.69l3.29 2.55c.78-2.32 2.95-4.05 5.51-4.32Z" />
    </svg>
  );
}

function GoogleAuthButton({ config, returnTo }: { config: WebConfig; returnTo: string }) {
  if (!config.supabase?.google) return null;
  return (
    <>
      <Button asChild size="lg" variant="outline" className="w-full">
        <a href={`/auth/supabase/google/start?return_to=${encodeURIComponent(returnTo)}`}>
          <GoogleMark />
          使用 Google 继续
        </a>
      </Button>
      <div className="flex items-center gap-3 text-xs text-(--mutiny-muted)">
        <Separator className="flex-1" />
        或使用邮箱
        <Separator className="flex-1" />
      </div>
    </>
  );
}

function OrgProviderButtons({ providers, returnTo, mode }: { providers: readonly OAuthProviderConfig[]; returnTo: string; mode: "login" | "signup" }) {
  if (providers.length === 0) return null;
  const heading = mode === "signup" ? "已有组织账户？" : "或使用组织账户";
  const hint =
    mode === "signup"
      ? "仅适用于该平台上的已有账户——用上方表单创建免费的 MutinyBIM 账户。"
      : "仅适用于已有组织账户（不用于新的公开注册）。";
  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex items-center gap-3 text-xs text-(--mutiny-muted)">
        <Separator className="flex-1" />
        {heading}
        <Separator className="flex-1" />
      </div>
      <p className="text-xs text-(--mutiny-muted)">{hint}</p>
      <div className="flex flex-col gap-2">
        {providers.map((p) => (
          <Button key={p.id} asChild size="default" variant="outline" className="w-full">
            <a href={`/auth/${p.id}/start?return_to=${encodeURIComponent(returnTo)}`}>{p.label}</a>
          </Button>
        ))}
      </div>
    </div>
  );
}

function TextField({ label, hint, ...input }: { label: string; hint?: string } & ComponentProps<typeof Input>) {
  const id = `f-${input.name ?? label}`;
  return (
    <Field>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...input} />
      {hint ? <FieldHint>{hint}</FieldHint> : null}
    </Field>
  );
}

function ConfirmForm({ action, question, children, className }: { action: string; question: string; children: ReactNode; className?: string }) {
  return (
    <form method="post" action={action} data-confirm={question} className={className}>
      {children}
    </form>
  );
}

export function landingPage(config: WebConfig): string {
  const points: readonly [string, string][] = [
    ["你的模型，已保存。", "在任何电脑上都能打开，分支和已保存的版本都保留着。"],
    ["协同工作。", "与同事分享模型以查看或编辑，实时看到彼此的修改。"],
    ["你的 AI，你的账单。", "粘贴你自己的 Claude、ChatGPT 或 Grok 密钥，或连接你的助手应用。本应用不为 AI 付费，也从不看到你的密钥。"],
    ["开源。", "同样的引擎可用 npm run demo 在你自己的电脑上运行。"],
  ];
  return page(
    <div className="flex flex-col gap-8 py-6">
      <div className="flex flex-col items-start gap-5">
        <Badge variant="secondary">免费 · 开源 · 适用于各专业</Badge>
        <h1 className="max-w-3xl text-4xl leading-tight sm:text-5xl">免费在浏览器中打开的建筑模型。</h1>
        <p className="max-w-2xl text-lg/relaxed text-(--mutiny-muted)">MutinyBIM 是面向各专业的开源建筑模型：平面图、3D、图纸与明细表，多人可同时实时编辑同一模型。带上你自己的 AI 助手一起工作。</p>
        <div className="flex flex-wrap gap-2">
          {config.signupOpen ? (
            <Button asChild size="lg">
              <a href="/signup">创建免费账户</a>
            </Button>
          ) : null}
          <Button asChild size="lg" variant="outline">
            <a href="/login">登录</a>
          </Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {points.map(([title, text]) => (
          <Card key={title} className="gap-1.5 p-4">
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription>{text}</CardDescription>
          </Card>
        ))}
      </div>
    </div>,
    { title: "免费建筑模型", user: null, quote: null },
  );
}

export function loginPage(config: WebConfig, options: { email?: string; returnTo: string; flash?: Flash }): string {
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">登录</CardTitle>
        <CardDescription>打开你自己的模型以及分享给你的模型。</CardDescription>
      </CardHeader>
      <CardContent>
        <GoogleAuthButton config={config} returnTo={options.returnTo} />
        <form method="post" action="/login" className="flex flex-col gap-3">
          <input type="hidden" name="return_to" value={options.returnTo} />
          <TextField label="邮箱" name="email" type="email" autoComplete="email" required defaultValue={options.email ?? ""} />
          <TextField label="密码" name="password" type="password" autoComplete="current-password" required minLength={8} />
          <Button type="submit" size="lg">
            登录
          </Button>
        </form>
        <OrgProviderButtons providers={config.providers} returnTo={options.returnTo} mode="login" />
      </CardContent>
      <CardFooter className="justify-between text-sm text-(--mutiny-muted)">
        <a href="/forgot">忘记密码？</a>
        {config.signupOpen ? <a href={options.returnTo === "/models" ? "/signup" : `/signup?return_to=${encodeURIComponent(options.returnTo)}`}>创建免费账户</a> : null}
      </CardFooter>
    </Card>,
    { title: "登录", user: null, quote: null, flash: options.flash ?? null, narrow: true },
  );
}

export function signupPage(config: WebConfig, options: { email?: string; name?: string; returnTo: string; flash?: Flash }): string {
  const loginHref = options.returnTo === "/models" ? "/login" : `/login?return_to=${encodeURIComponent(options.returnTo)}`;
  if (!config.signupOpen) {
    return page(
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">注册暂时关闭</CardTitle>
          <CardDescription>本服务器目前无法创建新账户。</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <a href={loginHref}>登录已有账户</a>
          </Button>
        </CardFooter>
      </Card>,
      { title: "注册", user: null, quote: null, narrow: true },
    );
  }
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">创建免费账户</CardTitle>
        <CardDescription>免费模型，分享给你选择的人。</CardDescription>
      </CardHeader>
      <CardContent>
        <GoogleAuthButton config={config} returnTo={options.returnTo} />
        <form method="post" action="/signup" className="flex flex-col gap-3">
          <input type="hidden" name="return_to" value={options.returnTo} />
          <TextField label="你的姓名" hint="与你一起编辑的人能看到。" name="name" autoComplete="name" required maxLength={80} defaultValue={options.name ?? ""} />
          <TextField label="邮箱" name="email" type="email" autoComplete="email" required defaultValue={options.email ?? ""} />
          <TextField label="密码" hint="至少 8 个字符。" name="password" type="password" autoComplete="new-password" required minLength={8} />
          <label className="flex items-start gap-2 text-sm text-(--mutiny-muted)">
            <input type="checkbox" name="agree" value="1" required className="mt-1" />
            <span>
              我同意 <a href="/terms">使用条款</a> 和 <a href="/privacy">隐私声明</a>。
            </span>
          </label>
          <Button type="submit" size="lg">
            创建账户
          </Button>
        </form>
        <OrgProviderButtons providers={config.providers} returnTo={options.returnTo} mode="signup" />
      </CardContent>
      <CardFooter className="text-sm text-(--mutiny-muted)">
        已有账户？<a href={loginHref}>登录</a>
      </CardFooter>
    </Card>,
    { title: "注册", user: null, quote: null, flash: options.flash ?? null, narrow: true },
  );
}

/** A short legal page: a title and paragraphs, in the same narrow frame as the forms. */
function legalPage(title: string, paragraphs: ReactNode[]): string {
  return page(
    <div className="flex flex-col gap-4 text-sm/relaxed">
      <h1 className="text-2xl">{title}</h1>
      {paragraphs.map((text, i) => (
        <p key={i}>{text}</p>
      ))}
      <p className="text-(--mutiny-muted)">最后更新于 2026 年 11 月 9 日。</p>
    </div>,
    { title, user: null, quote: null, narrow: true },
  );
}

/**
 * Terms of use. Short on purpose: the software is Apache-2.0, the hosted
 * service is provided as-is, and the person keeps their models.
 */
export function termsPage(): string {
  return legalPage("使用条款", [
    "这些条款适用于 PermitZIP 运营的托管版 MutinyBIM 应用（app.mutinybim.com）。MutinyBIM 软件本身基于 Apache 许可证 2.0 开源：你可以从公共仓库读取、使用并修改代码，该许可证管辖代码。",
    <>
      <strong>本服务按现状提供。</strong>本服务免费，不附带任何保证，包括可用性、无错误或适用于特定目的的保证。在法律允许的最大范围内，PermitZIP 对使用本服务造成的任何损失或损害不承担责任，包括丢失的模型或损失的时间。本声明中的任何内容均不限制法律不允许我们限制的责任。
    </>,
    "你拥有你创建的模型。你只授权我们存储它们，并把它们展示给你分享的人。不要上传你无权上传的内容，也不要利用本服务违法或攻击本服务或其他人。",
    "你可以随时停止使用本服务，并可以要求我们删除你的账户和模型。我们可能暂停或关闭违反这些条款的账户，也可能更改或停止本服务。若我们更改这些条款，底部的日期随之改变，新条款自那时起生效。",
  ]);
}

/**
 * Privacy notice. What is stored, what never reaches the server (the AI key),
 * and how to ask for deletion.
 */
export function privacyPage(): string {
  return legalPage("隐私声明", [
    "本声明适用于 PermitZIP 运营的托管版 MutinyBIM 应用（app.mutinybim.com）。",
    <>
      <strong>我们存储什么：</strong>你的姓名、邮箱地址、密码的单向哈希（绝不存储密码本身）、你的模型，以及你分享给它的人。我们还保留一份简短的服务器请求日志，其中包含你的 IP 地址，以便运行和保护本服务。
    </>,
    <>
      <strong>我们绝不接触什么：</strong>你的 AI 密钥。它只留在你的浏览器里，并直接从那里发往你自己的 AI 服务商。我们不接收、不存储，也不为你的 AI 使用付费。
    </>,
    "我们仅用这些信息运行你的账户和模型，别无他用。我们不出售这些信息，也不用于广告。如果你通过其他服务商登录，我们只接收该服务商共享的姓名和邮箱。",
    "你可以要求我们导出或删除你的账户和模型，并更正你的姓名或邮箱。请发送邮件到 PermitZIP 网站上的地址，我们会处理。部分记录（如服务器日志）只保留到运行和保障服务所需的必要时间。",
  ]);
}

/** Password recovery: sends a reset email through Supabase Auth or the app's own mail, otherwise explains local recovery. */
export function forgotPage(config: WebConfig, options: { email?: string; flash?: Flash; mail?: boolean } = {}): string {
  if (config.supabase || options.mail) {
    return page(
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">重置密码</CardTitle>
          <CardDescription>输入你账户上的邮箱地址，我们会发送一次性重置链接。</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" action="/forgot" className="flex flex-col gap-3">
            <TextField label="邮箱" name="email" type="email" autoComplete="email" required defaultValue={options.email ?? ""} />
            <Button type="submit" size="lg">
              发送重置链接
            </Button>
          </form>
          {config.supabase?.google ? (
            <p className="text-xs text-(--mutiny-muted)">
              用 Google 注册过？你不需要密码——在登录页使用<strong>用 Google 继续</strong>即可。
            </p>
          ) : null}
        </CardContent>
        <CardFooter>
          <Button asChild variant="ghost">
            <a href="/login">返回登录</a>
          </Button>
        </CardFooter>
      </Card>,
      { title: "忘记密码", user: null, quote: null, flash: options.flash ?? null, narrow: true },
    );
  }
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">忘记密码？</CardTitle>
        <CardDescription>本服务器不发送邮件，所以有两种找回途径。</CardDescription>
      </CardHeader>
      <CardContent>
        {config.providers.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p>
              <strong>如果你已将 {config.providers.map(providerName).join(" 或 ")} 关联到你的账户</strong>，请用它登录，然后在 设置 → 密码 中设置新密码。此次登录后的十分钟内无需旧密码。
            </p>
            {config.providers.map((p) => (
              <Button key={p.id} asChild variant="outline" className="w-full">
                <a href={`/auth/${p.id}/start?return_to=%2Fsettings%23password`}>{p.label}</a>
              </Button>
            ))}
          </div>
        ) : null}
        <p>
          <strong>否则，请向本服务器管理员索取重置链接。</strong>他们可用 <code>npm run web:reset-password -- you@example.com</code> 生成一个链接；链接可用一次，有效期一小时。
        </p>
      </CardContent>
      <CardFooter>
        <Button asChild variant="ghost">
          <a href="/login">返回登录</a>
        </Button>
      </CardFooter>
    </Card>,
    { title: "忘记密码", user: null, quote: null, flash: options.flash ?? null, narrow: true },
  );
}

/** What an invitation link shows the signed-in account. Nothing about the invitation shows unless the address matches and is confirmed. */
export function invitationPage(user: UserRow, view: { readonly state: "open"; readonly card: InvitationCard } | { readonly state: "unconfirmed"; readonly mail: boolean } | { readonly state: "unavailable" }): string {
  const frame = { title: "邀请", user: frameUser(user), quote: null, flash: null, narrow: true };
  if (view.state === "unavailable") {
    return page(
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">此邀请在此处无效</CardTitle>
          <CardDescription>
            它可能针对其他地址、已取消、被更新的邀请取代、已答复或已过期。你当前登录的是 {user.email}。如果它本意是给你的，请请模型所有者重新邀请这个地址。
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild><a href="/models">我的模型</a></Button>
        </CardFooter>
      </Card>,
      frame,
    );
  }
  if (view.state === "unconfirmed") {
    return page(
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">请先确认邮箱</CardTitle>
          <CardDescription>
            {view.mail
              ? `邀请仅对已确认地址开放。请查看 ${user.email} 中的确认链接，或在设置中发送新链接。确认邮箱后再次打开此邀请。`
              : `邀请仅对已确认地址开放，而 ${user.email} 尚未确认。本服务器不发送邮件，因此请服务器管理员确认它，或在设置中关联一个为其背书的登录服务商。`}
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild><a href="/settings">前往设置</a></Button>
        </CardFooter>
      </Card>,
      frame,
    );
  }
  const { card } = view;
  return page(
    <Card data-testid="invitation">
      <CardHeader>
        <CardTitle className="text-2xl">加入“{card.model_name}”？</CardTitle>
        <CardDescription>
          {card.inviter_name} 邀请 {card.email} {card.role === "edit" ? "编辑" : "查看"}此模型。邀请将在 {formatWhen(card.expires_at)} 过期。
        </CardDescription>
      </CardHeader>
      <CardContent className="flex gap-2">
        <form method="post" action={`/invitations/${card.id}/accept`}>
          <Button type="submit" size="lg">接受邀请</Button>
        </form>
        <form method="post" action={`/invitations/${card.id}/decline`}>
          <Button type="submit" size="lg" variant="outline">拒绝</Button>
        </form>
      </CardContent>
    </Card>,
    frame,
  );
}

/** Confirms the signed-in account's address from a mailed link, with one button so nothing changes on a plain visit. */
export function confirmEmailPage(user: UserRow, options: { token: string; refused?: boolean }): string {
  const email = user.email;
  const confirmed = Boolean(user.email_confirmed_at);
  if (options.refused) {
    return page(
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">此确认链接在此处无效</CardTitle>
          <CardDescription>
            它可能针对其他账户、已被使用、超过一天、或发往之前的地址。你当前登录的是 {email}。请在设置中发送新链接。
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <a href="/settings">前往设置</a>
          </Button>
        </CardFooter>
      </Card>,
      { title: "确认邮箱", user: frameUser(user), quote: null, flash: null, narrow: true },
    );
  }
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">确认邮箱</CardTitle>
        <CardDescription>
          {confirmed ? `${email} 已确认。` : `确认你当前登录账户的 ${email}。`}
        </CardDescription>
      </CardHeader>
      {confirmed ? null : (
        <CardContent>
          <form method="post" action={`/confirm/${encodeURIComponent(options.token)}`} className="flex flex-col gap-3">
            <Button type="submit" size="lg">
              确认 {email}
            </Button>
          </form>
        </CardContent>
      )}
      <CardFooter>
        <Button asChild variant="ghost">
          <a href="/settings">返回设置</a>
        </Button>
      </CardFooter>
    </Card>,
    { title: "确认邮箱", user: frameUser(user), quote: null, flash: null, narrow: true },
  );
}

export function supabaseResetPage(options: { email: string; flash?: Flash }): string {
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">设置新密码</CardTitle>
        <CardDescription>用于 {options.email}。保存后你将在其他所有设备上登出。</CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" action="/reset-password" className="flex flex-col gap-3">
          <TextField label="新密码" hint="至少 8 个字符。" name="password" type="password" autoComplete="new-password" required minLength={8} />
          <Button type="submit" size="lg">
            保存并登录
          </Button>
        </form>
      </CardContent>
    </Card>,
    { title: "重置密码", user: null, quote: null, flash: options.flash ?? null, narrow: true },
  );
}

export function resetPage(options: { token: string; email: string | null; flash?: Flash }): string {
  if (!options.email) {
    return page(
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">此重置链接无效</CardTitle>
          <CardDescription>它已被使用，或已超过一小时。请重新索取一个。</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <a href="/forgot">找回途径</a>
          </Button>
        </CardFooter>
      </Card>,
      { title: "重置密码", user: null, quote: null, flash: options.flash ?? null, narrow: true },
    );
  }
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">设置新密码</CardTitle>
        <CardDescription>用于 {options.email}。保存后你将在其他所有设备上登出。</CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" action={`/reset/${encodeURIComponent(options.token)}`} className="flex flex-col gap-3">
          <TextField label="新密码" hint="至少 8 个字符。" name="password" type="password" autoComplete="new-password" required minLength={8} />
          <Button type="submit" size="lg">
            保存并登录
          </Button>
        </form>
      </CardContent>
    </Card>,
    { title: "重置密码", user: null, quote: null, flash: options.flash ?? null, narrow: true },
  );
}

function ModelEmpty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Empty className="rounded-[calc(var(--mutiny-radius)*2)] border border-dashed border-(--mutiny-border) bg-(--mutiny-panel)">
      <EmptyHeader>
        <EmptyMedia>
          <img src="/assets/bim-ui/mutiny-icon.svg" alt="" width={44} height={44} />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function OwnModel({ m }: { m: ModelRow }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <a href={`/m/${m.id}?view=plan`} className="truncate font-semibold">
          {m.name}
        </a>
        <span className="text-xs text-(--mutiny-muted)">修改于 {formatWhen(m.updated_at)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button asChild size="sm">
          <a href={`/m/${m.id}?view=plan`}>打开</a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/models/${m.id}/share`}>分享</a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/models/${m.id}/publish-notes`}>发布批注</a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/models/${m.id}/files`}>文件</a>
        </Button>
        <Button asChild size="sm" variant="ghost">
          <a href={`/models/${m.id}/fork`}>派生副本</a>
        </Button>
        <details className="group relative">
          <summary data-slot="button" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "cursor-pointer list-none")}>
            重命名
          </summary>
          <form method="post" action={`/models/${m.id}/rename`} className="absolute right-0 z-10 mt-1 flex w-72 gap-1.5 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-panel) p-2 shadow-md">
            <Input name="name" required maxLength={120} defaultValue={m.name} aria-label="新名称" className="h-8" />
            <Button type="submit" size="sm">
              保存
            </Button>
          </form>
        </details>
        <ConfirmForm action={`/models/${m.id}/delete`} question={`删除“${m.name}”？正在编辑的人会断开连接并失去访问权限，其已打印和已发布的图纸集也会被删除。此操作无法从此处撤销。`}>
          <Button type="submit" size="sm" variant="ghost" className="text-(--mutiny-danger)">
            删除
          </Button>
        </ConfirmForm>
      </div>
    </li>
  );
}

export function forkPage(config: WebConfig, user: UserRow, model: ModelRow, revision: number): string {
  return page(
    <Card>
      <CardHeader>
        <CardTitle>派生“{model.name}”</CardTitle>
        <CardDescription>
          从已保存的修订 {revision} 创建一个独立模型。设计被复制，但不包括内部批注、分享授权、历史记录或已发布的文件。对新模型的修改不会影响原模型。
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" action={`/models/${model.id}/fork`} className="flex flex-col gap-4">
          <input type="hidden" name="creation_key" value={randomUUID()} />
          <input type="hidden" name="source_revision" value={revision} />
          <Field>
            <Label htmlFor="fork-model-name">新模型名称</Label>
            <Input id="fork-model-name" name="name" required maxLength={120} defaultValue={`${model.name} copy`.slice(0, 120)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">创建派生副本</Button>
            <Button asChild variant="outline"><a href="/models">取消</a></Button>
          </div>
        </form>
      </CardContent>
    </Card>,
    { title: "派生模型", user: frameUser(user), quote: config.quote, flash: null, narrow: true },
  );
}

/** The models a person may open on their linked hosts, and the state of each host (models page). */
export interface LinkedModelsView {
  readonly sections: readonly LinkedView[];
  /** A provider is a linked host but the server has no link key (shown to people who use that provider). */
  readonly keyMissing: readonly OAuthProviderConfig[];
  /** Organization providers whose configured email domain matches the signed-in user and are not yet linked or dismissed. */
  readonly linkPrompts?: readonly OAuthProviderConfig[];
}

function LinkedRow({ row, host }: { row: LinkedModelRow; host: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2.5">
      <span className="min-w-0 flex-1 truncate font-semibold">{row.label}</span>
      <Badge variant={row.can_edit ? "default" : "secondary"}>{row.can_edit ? "可编辑" : "仅查看"}</Badge>
      {row.open_url ? (
        <Button asChild size="sm">
          <a href={row.open_url} target="_blank" rel="noopener noreferrer">
            在 {host} 中打开
          </a>
        </Button>
      ) : (
        <span className="text-xs text-(--mutiny-muted)">请从 {host} 打开。</span>
      )}
    </li>
  );
}

function LinkedSection({ view }: { view: LinkedView }) {
  const { provider, state, rows } = view;
  const host = providerName(provider);
  const label = provider.models.label;
  const start = `/auth/${provider.id}/models/start?return_to=%2Fmodels`;
  return (
    <Card data-testid={`linked-${provider.id}`}>
      <CardHeader>
        <CardTitle>{label}</CardTitle>
        <CardDescription>访问与共享在 {host} 中管理。</CardDescription>
      </CardHeader>
      <CardContent>
        {state === "not_linked" ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm">在这里查看你的 {label}，与你的自有模型并列显示。</p>
            <Button asChild>
              <a href={start}>显示我的 {label}</a>
            </Button>
          </div>
        ) : state === "reconnect" ? (
          <div className="flex flex-wrap items-center gap-3" role="status">
            <p className="flex-1 text-sm">{host} 需要你重新连接。你的自有模型未受影响。</p>
            <Button asChild>
              <a href={start}>重新连接</a>
            </Button>
          </div>
        ) : state === "down" ? (
          <div className="flex flex-wrap items-center gap-3" role="status">
            <p className="flex-1 text-sm">目前无法访问 {host}。你的自有模型一切正常。</p>
            <Button asChild variant="outline">
              <a href="/models?fresh=1">重试</a>
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <ModelEmpty title={`没有可打开的 ${label}`}>{host} 中列出的仅为你可以在那里打开的建筑模型项目。</ModelEmpty>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="linked-models">
            {rows.map((row) => (
              <LinkedRow key={row.alias_id} row={row} host={host} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ModelStarterPreview({ starter }: { readonly starter: StarterPreview }) {
  const sheetsShown = starter.sheets.slice(0, 3);
  const more = starter.sheets.length - sheetsShown.length;
  return (
    <Card className="gap-2 p-3" data-testid={`starter-preview-${starter.kind}`}>
      <CardTitle className="text-base">{starter.label}</CardTitle>
      <dl className="flex flex-col gap-2 text-sm">
        <div>
          <dt className="font-medium">楼层与基准面</dt>
          <dd className="text-(--mutiny-muted)">{starter.levels.length
            ? starter.levels.map(({ name, datum }) => datum ? `${name}（基准面）` : name).join("，")
            : "无"}</dd>
        </div>
        <div>
          <dt className="font-medium">图纸</dt>
          <dd className="text-(--mutiny-muted)" data-testid="starter-sheet-count">{starter.sheets.length === 0
            ? "无"
            : `共 ${starter.sheets.length} 张`}</dd>
          {sheetsShown.length > 0 && (
            <dd className="text-(--mutiny-muted)">
              {sheetsShown.map(({ number, title }) => `${number} ${title}`).join(" · ")}{more > 0 ? ` · 还有 ${more} 张` : ""}
            </dd>
          )}
        </div>
        <div>
          <dt className="font-medium">此起始模板固定的插件</dt>
          <dd className="text-(--mutiny-muted)">{starter.pins.length ? starter.pins.map(({ id, version }) => `${id} ${version}`).join(", ") : "无"}</dd>
        </div>
      </dl>
    </Card>
  );
}

export function modelsPage(config: WebConfig, user: UserRow, models: readonly ModelRow[], shared: readonly SharedModelRow[], flash?: Flash, linked: LinkedModelsView = { sections: [], keyMissing: [] }, pending: readonly ModelCreation[] = [], inbox: readonly Transfer[] = [], invitations: readonly InvitationCard[] = []): string {
  const atLimit = models.length + pending.length >= config.modelLimit;
  const starters = atLimit ? [] : previewsOfStarters();
  return page(
    <>
      <PageTitle>我的模型</PageTitle>
      {invitations.map((invite) => (
        <Card key={invite.id} data-testid="invitation">
          <CardHeader>
            <CardTitle>加入“{invite.model_name}”？</CardTitle>
            <CardDescription>
              {invite.inviter_name} 邀请 {invite.email} {invite.role === "edit" ? "编辑" : "查看"}此模型。在你接受之前不会共享任何内容。邀请将于 {formatWhen(invite.expires_at)} 过期。
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <form method="post" action={`/invitations/${invite.id}/accept`}>
              <Button type="submit">接受邀请</Button>
            </form>
            <form method="post" action={`/invitations/${invite.id}/decline`}>
              <Button type="submit" variant="outline">拒绝</Button>
            </form>
          </CardContent>
        </Card>
      ))}
      {inbox.map((offer) => (
        <Card key={offer.id}>
          <CardHeader>
            <CardTitle>接管 {offer.model_name}？</CardTitle>
            <CardDescription>{offer.sender_name} 将此模型转给了你。{" "}
              {atLimit ? "你的模型配额已满，请先腾出一个再接受此转让。" : "接受此转让将占用你的一个模型配额。"}
              {" "}{offer.retained === "none" ? "原所有者放弃其个人访问权限。" : `原所有者保留其 ${offer.retained} 访问权限。`}
              {" "}此转让将于 {formatWhen(offer.expires_at)} 过期。</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <ConfirmForm action={`/transfers/${offer.id}/accept`} question={`接管“${offer.model_name}”？`}>
              <Button type="submit">接受转让</Button>
            </ConfirmForm>
            <form method="post" action={`/transfers/${offer.id}/decline`}>
              <Button type="submit" variant="outline">拒绝</Button>
            </form>
          </CardContent>
        </Card>
      ))}
      {(linked.linkPrompts ?? []).map((p) => {
        const host = providerName(p);
        const domain = user.email.split("@")[1] ?? "";
        return (
          <Card key={p.id} data-testid={`link-prompt-${p.id}`}>
            <CardContent className="flex flex-wrap items-center gap-3 pt-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">同时关联你的 {host} 账户？</p>
                <p className="text-sm text-(--mutiny-muted)">
                  你使用 <code>@{domain}</code> 邮箱登录。关联 {host} 后，两种方式都可登录{p.models ? `，并可在本页访问你的 ${p.models.label}` : ""}。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm">
                  <a href={`/auth/${p.id}/start?link=1&return_to=%2Fmodels`}>关联 {host}</a>
                </Button>
                <form method="post" action={`/auth/${p.id}/link-prompt/dismiss`}>
                  <Button type="submit" size="sm" variant="ghost">
                    暂不
                  </Button>
                </form>
              </div>
            </CardContent>
          </Card>
        );
      })}
      <Card>
        <CardHeader>
          <CardTitle>你的</CardTitle>
          <CardDescription>
            免费账户可用 {config.modelLimit} 个，已使用 {models.length} 个。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {models.length === 0 ? (
            <ModelEmpty title="还没有模型">创建第一个模型前，可先预览下方可用的起始模板。</ModelEmpty>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="own-models">
              {models.map((m) => (
                <OwnModel key={m.id} m={m} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {shared.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>共享给你的</CardTitle>
            <CardDescription>其他人分享给你的模型，只有他们可以分享、重命名或删除它们。</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2" data-testid="shared-models">
              {shared.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2.5">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <a href={`/m/${m.id}?view=plan`} className="truncate font-semibold">
                      {m.name}
                    </a>
                    <span className="text-xs text-(--mutiny-muted)">
                      来自 {m.owner_name}{m.team_names.length > 0 && `，经由 ${m.team_names.join("、")}`} · 更新于 {formatWhen(m.updated_at)}
                    </span>
                  </div>
                  <Badge variant={m.role === "edit" ? "default" : "secondary"}>{m.role === "edit" ? "可编辑" : "仅查看"}</Badge>
                  <Button asChild size="sm" variant="outline">
                    <a href={`/m/${m.id}?view=plan`}>打开</a>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={`/models/${m.id}/files`}>文件</a>
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {linked.sections.map((view) => (
        <LinkedSection key={view.provider.id} view={view} />
      ))}
      {linked.keyMissing.map((p) => (
        <Card key={p.id}>
          <CardDescription>来自 {providerName(p)} 的项目尚无法在此服务器显示：其运营方尚未设置维护这些连接所需的密钥。你的自有模型不受影响。</CardDescription>
        </Card>
      ))}
      {pending.map((request) => (
        <Card key={request.model_id}>
          <CardHeader><CardTitle>正在创建 {request.name}</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <form method="post" action="/models">
              <input type="hidden" name="creation_key" value={request.creation_key} />
              <input type="hidden" name="name" value={request.name} />
              <input type="hidden" name="start" value={request.starter} />
              <Button type="submit" size="sm">继续创建</Button>
            </form>
            <form method="post" action="/models/creations/cancel">
              <input type="hidden" name="creation_key" value={request.creation_key} />
              <Button type="submit" size="sm" variant="outline">取消创建</Button>
            </form>
          </CardContent>
        </Card>
      ))}
      {atLimit ? (
        <Card>
          <CardDescription>{pending.length ? "进行中的创建会占用模型配额，取消即可释放。" : "你的模型配额已全部用完。删除一个模型可腾出位置。"}</CardDescription>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>新建模型</CardTitle>
          </CardHeader>
          {starters.length === 0 ? (
            <CardDescription>目前此服务器上暂无可用的起始模板。</CardDescription>
          ) : (
            <form method="post" action="/models" className="flex flex-col gap-4">
              <input type="hidden" name="creation_key" value={randomUUID()} />
              <TextField label="名称" name="name" required maxLength={120} placeholder="示例仓库" />
              <Field>
                <Label htmlFor="model-starter">起始模板</Label>
                <NativeSelect id="model-starter" name="start" aria-describedby="model-starter-hint"
                  defaultValue={starters.some(({ kind }) => kind === DEFAULT_STARTER) ? DEFAULT_STARTER : starters[0]?.kind}>
                  {starters.map(({ kind, label }) => <option key={kind} value={kind}>{label}</option>)}
                </NativeSelect>
                <FieldHint id="model-starter-hint">可预览下方起始模板的内容，按下"创建模型"才会真正创建。</FieldHint>
              </Field>
              <section className="grid gap-3 sm:grid-cols-2" aria-label="起始模板预览">
                {starters.map((starter) => <ModelStarterPreview key={starter.kind} starter={starter} />)}
              </section>
              <CardDescription>
                每个起始模板都使用服务器内置插件：{HOST_STARTER_ADDONS.map(({ name, version }) => `${name} ${version}`).join(", ")}。
                这些插件可直接使用，不是模型专属的固定插件。
              </CardDescription>
              <div>
                <Button type="submit" size="lg">创建模型</Button>
              </div>
            </form>
          )}
        </Card>
      )}
    </>,
    { title: "我的模型", user: frameUser(user), quote: config.quote, current: "models", flash: flash ?? null, scripts: ["/static/confirm.js"] },
  );
}

/** Confidential text is shown only in the author's own protected review. */
export function notePublicationPage(config: WebConfig, user: UserRow, model: ModelRow, notes: readonly PublishableNote[]): string {
  return page(
    <>
      <PageTitle lede="仅显示你在 Main 上撰写且经过验证的审批批注。在其对任何可读取模型的人可见之前，请先审阅确切的公开措辞。">发布“{model.name}”的批注</PageTitle>
      {notes.length === 0 ? <ModelEmpty title="没有可发布的批注">缺少经验证作者的旧批注仍保持内部状态。</ModelEmpty> : notes.map((note) => (
        <Card key={note.id}>
          <CardHeader>
            <CardTitle>{note.title}</CardTitle>
            <CardDescription>依据 Main 上已保存的模型 Rev {note.revision} 审阅。</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="rounded-(--mutiny-radius) border border-(--mutiny-border) p-3">
              <strong>当前内部批注</strong>
              <p className="whitespace-pre-wrap">{note.privateNote}</p>
            </div>
            {note.publicNote ? <div className="rounded-(--mutiny-radius) border border-(--mutiny-border) p-3">
              <strong>当前公开批注</strong>
              <p className="whitespace-pre-wrap">{note.publicNote}</p>
            </div> : null}
            <form method="post" action={`/models/${model.id}/publish-notes`} className="flex flex-col gap-3">
              <input type="hidden" name="note_id" value={note.id} />
              <input type="hidden" name="note_digest" value={note.digest} />
              <Field>
                <Label htmlFor={`public-note-${note.id}`}>要公开的准确措辞</Label>
                <Textarea id={`public-note-${note.id}`} name="public_note" maxLength={1000} rows={4} required />
                <FieldHint>这将替换审批上的公开批注。除非你将其包含在内，否则不会公开原有的内部文本。</FieldHint>
              </Field>
              <div><Button type="submit">审阅发布</Button></div>
            </form>
          </CardContent>
        </Card>
      ))}
      <Button asChild variant="outline"><a href="/models">返回到我的模型</a></Button>
    </>,
    { title: "发布我的批注", user: frameUser(user), quote: config.quote, current: "models" },
  );
}

/** A model's stored files (#30): its printed and issued sets, for everyone who can open the model. */
export function filesPage(config: WebConfig, user: UserRow, model: ModelRow, access: ModelAccess, files: readonly ModelFile[], details: ReadonlyMap<string, ModelFileDetail> = new Map(), copy?: { readonly id: string; readonly name: string }): string {
  return page(
    <>
      <div className="flex flex-col gap-3">
        <nav aria-label="当前位置" className="flex flex-wrap items-center gap-2 text-sm text-(--mutiny-muted)" data-testid="files-trail">
          <a href="/models">我的模型</a>
          <span aria-hidden="true">›</span>
          <a href={`/m/${model.id}?view=plan${copy ? `&branch=${encodeURIComponent(copy.id)}` : ""}`} className="max-w-64 truncate">
            {copy ? `${model.name} · ${copy.name}` : model.name}
          </a>
          <span aria-hidden="true">›</span>
          <span aria-current="page" className="font-semibold text-(--mutiny-text)">
            文件
          </span>
        </nav>
        <PageTitle lede={copy ? "此副本保存的导出文件。只有能打开该副本的人才能下载。" : access === "view" ? "此模型打印和发布的图纸集。你可以凭仅查看权限下载它们。" : "此模型打印和发布的图纸集。模型共享给的任何人都可以下载。"}>“{copy?.name ?? model.name}”的文件</PageTitle>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{copy ? "副本导出记录" : "图纸集"}</CardTitle>
          <CardDescription>{files.length === 0 ? "暂无存储内容。" : `${files.length} 个文件。${copy ? "最新在前。" : "已发布的图纸集在前，每个列表最新在前。"}`}</CardDescription>
        </CardHeader>
        <CardContent>
          {files.length === 0 ? (
            <ModelEmpty title="暂无文件">
              {copy ? "从该副本的已保存版本准备好导出后，导出文件会出现在这里。" : <>你在编辑器中绘制的图纸仍保存在模型内。图纸集在打印或发布后才会列出，由连到你账户的助手为你完成。参见 <a href="/connect">连接助手</a>。</>}
            </ModelEmpty>
          ) : (
            <div className="flex flex-col gap-6" data-testid="model-files">
              {fileGroups(files).map((group) => (
                <section key={group.kind} className="flex flex-col gap-2" data-testid="model-file-group">
                  <div className="flex flex-col">
                    <h3 className="text-base font-semibold">
                      {group.title} <span className="font-normal text-(--mutiny-muted)">({group.files.length})</span>
                    </h3>
                    {group.about ? <p className="text-xs text-(--mutiny-muted)">{group.about}</p> : null}
                  </div>
                  <ul className="flex flex-col gap-2">
                    {group.files.map((f) => {
                      const detail = details.get(f.id);
                      const sheets = detail?.sheets ?? [];
                      return (
                        <li key={f.id} className="flex flex-col gap-2 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2.5" data-testid="model-file">
                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate font-semibold">{f.name}</span>
                              <span className="text-xs text-(--mutiny-muted)">
                                {f.revision === null ? "" : `模型 Rev ${f.revision} · `}
                                <span title={`SHA-256 ${f.sha256}`}>{formatBytes(f.size_bytes)}</span>
                                {f.created_by_name ? ` · 来自 ${f.created_by_name} 的助手` : ""}
                                {f.created_by_name && detail?.madeWith ? ` (${detail.madeWith})` : ""} · {formatWhen(f.created_at)}
                              </span>
                            </div>
                            <Badge variant={f.kind === "issued_set" ? "outline" : "secondary"} className="cursor-help" title={fileKindHint(f)}>
                              {fileKindLabel(f.kind)}
                            </Badge>
                            <Button asChild size="sm">
                              <a href={copy ? `/models/${model.id}/files/copy/${encodeURIComponent(copy.id)}/${f.id}` : `/files/${f.id}`} download>
                                下载
                              </a>
                            </Button>
                          </div>
                          {sheets.length > 0 ? (
                            <details className="text-xs text-(--mutiny-muted)" data-testid="model-file-sheets">
                              <summary className="cursor-pointer">
                                {sheets.length} {sheets.length === 1 ? "张" : "张"}: {sheets[0]?.number}
                                {sheets.length > 1 ? ` 至 ${sheets[sheets.length - 1]?.number}` : ""}
                              </summary>
                              <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                                {sheets.map((sheet, index) => (
                                  <li key={`${sheet.number}-${index}`} className="truncate">
                                    <span className="font-semibold text-(--mutiny-text)">{sheet.number}</span>
                                    {sheet.title ? ` ${sheet.title}` : ""}
                                    {sheet.revision ? ` (Rev ${sheet.revision})` : ""}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap items-center gap-3">
          <Button asChild size="sm" variant="outline">
            <a href={`/m/${model.id}?view=plan`}>打开模型</a>
          </Button>
          <a href="/models">返回我的模型</a>
        </CardFooter>
      </Card>
    </>,
    { title: `${model.name} 的文件`, user: frameUser(user), quote: config.quote, current: "models" },
  );
}

/** The creator's private working copies, never the project or any other person's copies. */
export function copyAccessPage(config: WebConfig, user: UserRow, model: ModelRow, copies: readonly PrivateCopySharing[], people: ReadonlyMap<string, UserRow>, saved: boolean): string {
  return page(
    <>
      <PageTitle lede="指定已经拥有模型访问权限的人。此操作只影响选中的私有工作副本，不会改动 Main 或其他副本。">“{model.name}”的私有副本</PageTitle>
      {saved ? <Alert>副本访问权限已保存。</Alert> : null}
      {copies.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>你还没有创建私有工作副本</EmptyTitle>
            <EmptyDescription>在模型中打开"副本"，创建副本时选择"私有"选项。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : copies.map((copy) => {
        const copyPath = `/models/${model.id}/copy-access/${copy.id}`;
        return (
          <Card key={copy.id}>
            <CardHeader>
              <CardTitle>{copy.name}</CardTitle>
              <CardDescription className="flex flex-wrap gap-3">
                <a className="underline" href={`/m/${model.id}?branch=${encodeURIComponent(copy.id)}`}>打开此副本</a>
                <a className="underline" href={`/models/${model.id}/files?branch=${encodeURIComponent(copy.id)}`}>副本导出记录</a>
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {copy.shares.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {copy.shares.map((share) => (
                    <li key={share.userId} className="flex flex-wrap items-center gap-2">
                      <span className="grow">{people.get(share.userId)?.email ?? "前模型成员"}</span>
                      <Badge variant="outline">{share.capability === "edit" ? "可编辑" : "可查看"}</Badge>
                      <form method="post" action={copyPath}>
                        <input type="hidden" name="recipient" value={share.userId} />
                        <Button type="submit" name="copy_access" value="remove" variant="outline" size="sm">移除共享</Button>
                      </form>
                    </li>
                  ))}
                </ul>
              ) : <CardDescription>目前只有你能打开此副本。</CardDescription>}
              {copy.open ? (
                <form method="post" action={copyPath} className="flex flex-wrap items-end gap-3">
                  <Field className="min-w-52 grow">
                    <Label htmlFor={`copy-email-${copy.id}`}>模型成员邮箱</Label>
                    <Input id={`copy-email-${copy.id}`} type="email" name="email" required maxLength={254} />
                  </Field>
                  <Field>
                    <Label htmlFor={`copy-access-${copy.id}`}>访问权限</Label>
                    <NativeSelect id={`copy-access-${copy.id}`} name="copy_access">
                      <option value="read">可查看</option>
                      <option value="edit">可编辑</option>
                    </NativeSelect>
                  </Field>
                  <Button type="submit">保存副本访问权限</Button>
                </form>
              ) : <CardDescription>此副本已关闭，现有共享仍可移除。</CardDescription>}
            </CardContent>
          </Card>
        );
      })}
      <Button asChild variant="outline"><a href={`/m/${model.id}`}>返回 Main</a></Button>
    </>,
    { title: "私有副本访问权限", user: frameUser(user), quote: config.quote, current: "models" },
  );
}

export interface ShareOptions {
  readonly email?: string;
  readonly flash?: Flash;
  readonly offer?: Transfer | null;
  readonly invitations?: readonly Invitation[];
  /** Whether this server emails invitations. Without mail, the owner copies each link. */
  readonly mail?: boolean;
  /** A link to copy, shown once right after an invitation is saved with mail off. */
  readonly link?: { readonly email: string; readonly url: string };
}

export function sharePage(config: WebConfig, user: UserRow, model: ModelRow, shares: readonly ShareRow[], options: ShareOptions = {}): string {
  const invitations = options.invitations ?? [];
  const now = new Date().toISOString();
  return page(
    <>
      <PageTitle lede={`通过邮件邀请他人。他们在"我的模型"页面接受邀请，用该地址完成确认后登录，即可看到此模型下的"共享给你的"部分。${options.mail ? "本服务器会发送每份邀请邮件。" : "本服务器不发送邮件，需要你自行发送每份邀请的链接。"}`}>分享“{model.name}”</PageTitle>
      {options.link ? (
        <Card data-testid="invitation-link">
          <CardHeader>
            <CardTitle>将此链接发送给 {options.link.email}</CardTitle>
            <CardDescription>
              该链接仅显示这一次。它有效期为 {INVITATION_DAYS} 天，且仅对已确认地址为 {options.link.email} 的账户有效，因此发给其他人不会共享任何内容。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Field>
              <Label htmlFor="invitation-url">邀请链接</Label>
              <Input id="invitation-url" readOnly value={options.link.url} className="font-mono text-sm" />
            </Field>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>所有者及个人共享</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2" data-testid="shares">
            <li className="flex items-center gap-3 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2">
              <span className="flex-1">
                <strong>{user.display_name}</strong> <span className="text-(--mutiny-muted)">({user.email})</span>
              </span>
              <Badge variant="outline">所有者</Badge>
            </li>
            {shares.map((s) => (
              <li key={s.user_id} className="flex flex-wrap items-center gap-3 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2">
                <span className="min-w-0 flex-1">
                  <strong>{s.display_name}</strong> <span className="text-(--mutiny-muted)">({s.email})</span>
                </span>
                <form method="post" action={`/models/${model.id}/share/${s.user_id}/role`} className="flex items-center gap-1.5">
                  <input type="hidden" name="grant_id" value={s.grant_id} />
                  <NativeSelect name="role" defaultValue={s.role} aria-label={`${s.display_name} 可以做什么`} className="h-8 w-auto">
                    <option value="view">仅查看</option>
                    <option value="edit">可编辑</option>
                  </NativeSelect>
                  <Button type="submit" size="sm" variant="outline">
                    修改
                  </Button>
                </form>
                <ConfirmForm action={`/models/${model.id}/share/${s.user_id}/delete`}
                  question={`停止与 ${s.display_name} 直接共享“${model.name}”？ ` + (options.offer?.recipient_id === s.user_id
                    ? "这将结束其所有权转让请求。团队访问权限仍然有效。"
                    : "团队访问权限仍然有效。")}>
                  <Button type="submit" size="sm" variant="ghost" className="text-(--mutiny-danger)">
                    移除
                  </Button>
                </ConfirmForm>
              </li>
            ))}
          </ul>
          {shares.length === 0 ? <p className="text-(--mutiny-muted)">暂无个人共享。</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>邀请</CardTitle>
          <CardDescription>等待回复。对同一地址的新邀请会取代旧邀请。</CardDescription>
        </CardHeader>
        <CardContent>
          {invitations.length > 0 ? <ul className="flex flex-col gap-2" data-testid="invitations">
            {invitations.map((invite) => {
              const expired = invite.expires_at <= now;
              return (
                <li key={invite.id} className="flex flex-wrap items-center gap-3 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <strong>{invite.email}</strong>{" "}
                    <span className="text-(--mutiny-muted)">{expired ? "已过期" : `将于 ${formatWhen(invite.expires_at)} 过期`}</span>
                  </span>
                  <Badge variant={expired ? "outline" : "secondary"}>{expired ? "已过期" : invite.role === "edit" ? "可编辑" : "仅查看"}</Badge>
                  <form method="post" action={`/models/${model.id}/invitations/${invite.id}/cancel`}>
                    <Button type="submit" size="sm" variant="ghost" className="text-(--mutiny-danger)">
                      {expired ? "移除" : "取消"}
                    </Button>
                  </form>
                </li>
              );
            })}
          </ul> : <p className="text-(--mutiny-muted)">暂无待回复的邀请。</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>邀请他人</CardTitle>
          <CardDescription>{user.email_confirmed_at
            ? "“可编辑”允许他们修改模型、创建分支和保存版本。个人“仅查看”共享可与团队提供的编辑权限并存。"
            : options.mail
              ? "先在“设置”中发送确认链接，确认你的地址后再邀请他人。"
              : "本服务器不发送邮件。请让服务器管理员确认你的地址，或在“设置”中关联一个登录服务商后再邀请他人。"}</CardDescription>
        </CardHeader>
        {user.email_confirmed_at ? <form method="post" action={`/models/${model.id}/share`} className="flex flex-wrap items-end gap-2">
          <Field className="min-w-60 flex-1">
            <Label htmlFor="share-email">对方邮箱</Label>
            <Input id="share-email" name="email" type="email" required defaultValue={options.email ?? ""} placeholder="colleague@example.com" />
          </Field>
          <Field>
            <Label htmlFor="share-role">可</Label>
            <NativeSelect id="share-role" name="role" defaultValue="edit">
              <option value="edit">编辑</option>
              <option value="view">仅查看</option>
            </NativeSelect>
          </Field>
          <Button type="submit" size="lg">
            邀请
          </Button>
        </form> : <CardContent><Button asChild><a href="/settings">前往设置</a></Button></CardContent>}
      </Card>
      {options.offer ? (
        <Card>
          <CardHeader>
            <CardTitle>所有权转让请求：{options.offer.recipient_name}</CardTitle>
            <CardDescription>在他们接受之前，模型仍归你所有。该转让将于 {formatWhen(options.offer.expires_at)} 过期。</CardDescription>
          </CardHeader>
          <CardContent><form method="post" action={`/transfers/${options.offer.id}/cancel`}>
            <Button type="submit" variant="outline">取消转让</Button>
          </form></CardContent>
        </Card>
      ) : shares.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>转让所有权</CardTitle>
            <CardDescription>模型与历史记录保持一体。受让方必须接受。</CardDescription>
          </CardHeader>
          <CardContent>
            <ConfirmForm action={`/models/${model.id}/transfer`} question={`向“${model.name}”发送所有权转让请求？`} className="flex flex-col gap-3">
              <Field><Label htmlFor="transfer-recipient">新所有者</Label>
                <NativeSelect name="recipient" id="transfer-recipient" data-confirm-label="新所有者" required defaultValue="">
                  <option value="" disabled>选择一位已有共享的成员</option>
                  {shares.map((s) => <option key={s.user_id} value={s.user_id}>{s.display_name} ({s.email})</option>)}
                </NativeSelect>
              </Field>
              <Field><Label htmlFor="transfer-retained">转让后你的个人访问权限</Label>
                <NativeSelect name="retained" id="transfer-retained" data-confirm-label="转让后你的个人访问权限" defaultValue="edit">
                  <option value="edit">可编辑</option><option value="view">可查看</option><option value="none">无</option>
                </NativeSelect>
              </Field>
              <div><Button type="submit">发送所有权转让请求</Button></div>
            </ConfirmForm>
          </CardContent>
        </Card>
      )}
      <div>
        <Button asChild variant="ghost">
          <a href="/models">← 返回我的模型</a>
        </Button>
      </div>
    </>,
    { title: `分享 ${model.name}`, user: frameUser(user), quote: config.quote, current: "models", flash: options.flash ?? null, scripts: ["/static/confirm.js"] },
  );
}

/** Each linked host's switch on the settings page: on, needs reconnecting, or off. */
export type LinkedSwitch = "on" | "reconnect" | "off";

function LinkedModelsSwitch({ provider, state }: { provider: LinkedProvider; state: LinkedSwitch }) {
  const label = provider.models.label;
  const start = `/auth/${provider.id}/models/start?return_to=%2Fsettings`;
  return (
    <div className="flex flex-wrap items-center gap-2 pl-4 text-sm">
      <span>显示 {label}：</span>
      {state === "on" ? (
        <>
          <Badge>已开启</Badge>
          <ConfirmForm action={`/settings/linked/${provider.id}/off`} question={`停止在此显示 ${label}？本应用和你已连接的助手将立即停止看到它们。${providerName(provider)} 或你的自有模型不会发生任何变化。`}>
            <Button type="submit" size="sm" variant="ghost" className="text-(--mutiny-danger)">
              关闭
            </Button>
          </ConfirmForm>
        </>
      ) : state === "reconnect" ? (
        <>
          <Badge variant="destructive">需要重新连接</Badge>
          <Button asChild size="sm" variant="outline">
            <a href={start}>重新连接</a>
          </Button>
        </>
      ) : (
        <>
          <Badge variant="secondary">已关闭</Badge>
          <Button asChild size="sm" variant="outline">
            <a href={start}>显示它们</a>
          </Button>
        </>
      )}
    </div>
  );
}

export interface SettingsSessionItem extends ActiveSessionRow {
  /** Number of live WebSocket model tabs currently open on this server for this session. */
  readonly liveModels?: number;
}

function sessionViaLabel(via: string, providers: readonly OAuthProviderConfig[]): string {
  if (via === "password") return "密码";
  if (via === "reset" || via === "recovery") return "密码重置";
  if (via === "google") return "Google";
  if (via === "supabase") return "邮箱";
  const match = providers.find((p) => p.id === via);
  return match ? providerName(match) : via;
}

export function settingsPage(
  config: WebConfig,
  user: UserRow,
  linked: readonly string[],
  options: {
    flash?: Flash;
    passwordFree?: boolean;
    mail?: boolean;
    linkedModels?: readonly { readonly provider: LinkedProvider; readonly state: LinkedSwitch }[];
    sessions?: readonly SettingsSessionItem[];
  } = {},
): string {
  const canUnlinkProvider = Boolean(user.password_hash) || linked.length > 1;
  const activeSessions = options.sessions ?? [];
  const hasOtherSessions = activeSessions.some((s) => !s.current);
  return page(
    <>
      <PageTitle>设置</PageTitle>
      <Card>
        <CardHeader>
          <CardTitle>你的账户</CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-2">
            <span>邮箱：{user.email}</span>
            {user.email_confirmed_at ? <Badge data-testid="email-confirmed">已确认</Badge> : <Badge variant="secondary" data-testid="email-unconfirmed">未确认</Badge>}
          </CardDescription>
        </CardHeader>
        {user.email_confirmed_at ? null : options.mail ? (
          <form method="post" action="/settings/confirm-email" className="flex flex-wrap items-center gap-2">
            <p className="text-sm">确认你能在此地址接收邮件，以便接受发往该地址的邀请。</p>
            <Button type="submit" variant="outline" size="sm">
              发送确认链接
            </Button>
          </form>
        ) : (
          <p className="text-sm text-(--mutiny-muted)">本服务器不发送邮件。由为你的地址背书的登录服务商确认它，或由服务器管理员确认。</p>
        )}
        <form method="post" action="/settings/profile" className="flex flex-wrap items-end gap-2">
          <Field className="min-w-60 flex-1">
            <Label htmlFor="profile-name">姓名</Label>
            <Input id="profile-name" name="name" required maxLength={80} defaultValue={user.display_name} />
          </Field>
          <Button type="submit" variant="outline" size="lg">
            保存姓名
          </Button>
        </form>
        {config.providers.length > 0 || linked.includes("google") ? (
          <>
            <Separator />
            <div className="flex flex-col gap-2">
              <h3 className="text-sm">登录方式</h3>
              <ul className="flex flex-col gap-2">
                {linked.includes("google") ? (
                  <li className="flex flex-wrap items-center gap-2 text-sm">
                    <strong>Google</strong>
                    <Badge>已关联</Badge>
                  </li>
                ) : null}
                {config.providers.map((p) => {
                  const isLinked = linked.includes(p.id);
                  const switchFor = isLinked ? options.linkedModels?.find((m) => m.provider.id === p.id) : undefined;
                  return (
                    <li key={p.id} className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <strong>{providerName(p)}</strong>
                        {isLinked ? (
                          <>
                            <Badge>已关联</Badge>
                            {canUnlinkProvider ? (
                              <form method="post" action={`/settings/identities/${p.id}/unlink`}>
                                <Button type="submit" size="sm" variant="outline">
                                  取消关联
                                </Button>
                              </form>
                            ) : (
                              <span className="text-xs text-(--mutiny-muted)">先设置密码才能取消关联</span>
                            )}
                          </>
                        ) : (
                          <>
                            <Badge variant="secondary">未关联</Badge>
                            <Button asChild size="sm" variant="outline">
                              <a href={`/auth/${p.id}/start?link=1&return_to=%2Fsettings`}>关联</a>
                            </Button>
                          </>
                        )}
                      </div>
                      {switchFor ? <LinkedModelsSwitch provider={switchFor.provider} state={switchFor.state} /> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        ) : null}
      </Card>
      <Card id="sessions">
        <CardHeader>
          <CardTitle>活动会话</CardTitle>
          <CardDescription>
            已登录你账户的浏览器。结束某个会话会登出该浏览器并立即关闭其打开的模型标签页。
          </CardDescription>
        </CardHeader>
        {activeSessions.length === 0 ? (
          <p className="text-sm text-(--mutiny-muted)">未记录到活动浏览器会话。</p>
        ) : (
          <div className="flex flex-col gap-3">
            <ul className="flex flex-col gap-2">
              {activeSessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-(--mutiny-border) px-3 py-2 text-sm">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{s.label}</strong>
                      {s.current ? <Badge>此浏览器</Badge> : null}
                      {s.liveModels && s.liveModels > 0 ? (
                        <Badge variant="secondary">{s.liveModels === 1 ? "1 个打开的模型" : `${s.liveModels} 个打开的模型`}</Badge>
                      ) : null}
                    </div>
                    <span className="text-xs text-(--mutiny-muted)">
                      通过 {sessionViaLabel(s.via, config.providers)} 登录 · 开始于 {formatWhen(s.created_at)} · 最后活动 {formatWhen(s.last_seen_at)}
                    </span>
                  </div>
                  <form method="post" action={`/settings/sessions/${encodeURIComponent(s.id)}/revoke`}>
                    <Button type="submit" size="sm" variant="outline">
                      {s.current ? "登出" : "撤销"}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
            {hasOtherSessions ? (
              <div>
                <form method="post" action="/settings/sessions/revoke-others">
                  <Button type="submit" size="sm" variant="outline">
                    登出所有其他浏览器
                  </Button>
                </form>
              </div>
            ) : null}
          </div>
        )}
      </Card>
      <Card id="password">
        <CardHeader>
          <CardTitle>密码</CardTitle>
          <CardDescription>
            {config.supabase
              ? "修改密码会登出所有其他浏览器，撤销所有代理密钥和 AI 助手连接，并关闭其打开的模型会话。用 Google 注册过？使用"忘记密码"设置邮箱密码。"
              : user.password_hash
                ? "修改密码会登出所有其他浏览器，撤销所有代理密钥和 AI 助手连接，并关闭其打开的模型会话。"
                : "你通过关联账户登录。设置密码后也可用邮箱登录。"}
          </CardDescription>
        </CardHeader>
        <form method="post" action="/settings/password" className="flex flex-col gap-3">
          {(config.supabase || user.password_hash) && !options.passwordFree ? <TextField label="当前密码" name="current" type="password" autoComplete="current-password" required /> : null}
          {!config.supabase && user.password_hash && options.passwordFree ? <FieldHint>你刚通过关联账户登录，接下来几分钟无需输入当前密码。</FieldHint> : null}
          <TextField label="新密码" hint="至少 8 个字符。" name="password" type="password" autoComplete="new-password" required minLength={8} />
          <div>
            <Button type="submit" variant="outline" size="lg">
              {config.supabase || user.password_hash ? "修改密码" : "设置密码"}
            </Button>
          </div>
        </form>
      </Card>
      <Card id="ai">
        <CardHeader>
          <CardTitle>你的 AI</CardTitle>
          <CardDescription>
            本应用不为 AI 付费。粘贴你自己的 AI 服务商密钥，编辑器中的<strong>Ask AI</strong>按钮即可使用。密钥仅保存在<strong>本浏览器</strong>中：不上传到本服务器，不存入你的账户，不出现在我们的日志中。你的浏览器将问题直接发送给服务商，由服务商向你收费。
          </CardDescription>
        </CardHeader>
        <div id="ai-settings" className="group flex flex-col gap-3" data-state="loading">
          <p className="text-sm text-(--mutiny-muted) group-data-[state=ready]:hidden">正在加载你的 AI 设置…</p>
          <Field>
            <Label htmlFor="ai-provider">服务商</Label>
            <NativeSelect id="ai-provider" name="provider">
              <option value="anthropic">Anthropic (Claude)</option>
              <option value="openai">OpenAI (ChatGPT 模型)</option>
              <option value="xai">xAI (Grok)</option>
              <option value="compatible">其他采用 OpenAI 风格地址的服务商</option>
            </NativeSelect>
          </Field>
          <Field className="hidden group-data-[provider=compatible]:flex">
            <Label htmlFor="ai-base">地址</Label>
            <Input id="ai-base" name="baseUrl" type="url" placeholder="https://api.example.com/v1" />
            <FieldHint>以 /v1 结尾。</FieldHint>
          </Field>
          <Field>
            <Label htmlFor="ai-model">模型</Label>
            <Input id="ai-model" name="model" />
            <FieldHint>留空使用服务商的默认模型。</FieldHint>
          </Field>
          <Field>
            <Label htmlFor="ai-key">API 密钥</Label>
            <Input id="ai-key" name="key" type="password" autoComplete="off" spellCheck={false} placeholder="粘贴你的密钥" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="button" data-action="save">
              在本浏览器保存
            </Button>
            <Button type="button" variant="outline" data-action="test">
              测试密钥
            </Button>
            <Button type="button" variant="ghost" className="text-(--mutiny-danger)" data-action="forget">
              忘记密钥
            </Button>
          </div>
          <p className="status text-sm text-(--mutiny-muted) data-[kind=error]:text-(--mutiny-danger) data-[kind=ok]:text-(--mutiny-text)" role="status" aria-live="polite" />
        </div>
        <CardDescription>
          更喜欢你自己的助手应用（Claude Desktop、ChatGPT、Cursor）？改为<a href="/connect">将其连接到你的模型</a>。
        </CardDescription>
      </Card>
    </>,
    { title: "设置", user: frameUser(user), quote: config.quote, current: "settings", flash: options.flash ?? null, scripts: ["/static/settings.js", "/static/confirm.js"] },
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded-(--mutiny-radius) bg-(--mutiny-subtle) px-1 py-0.5 text-[0.85em]">{children}</code>;
}

export interface ConnectView {
  readonly models: readonly ModelRow[];
  readonly keys: readonly AgentKeyRow[];
  readonly assistants: readonly AssistantGrantRow[];
  readonly newKey: string | null;
  /** Labels of the linked hosts' models this person has turned on (assistants see those too). */
  readonly linkedLabels?: readonly string[];
}

export function connectPage(config: WebConfig, user: UserRow, view: ConnectView, flash?: Flash): string {
  const { models, keys, assistants, newKey } = view;
  const mcpUrl = `${config.origin}/mcp`;
  const syncUrl = `${config.origin.replace(/^http/, "ws")}/sync`;
  const modelArgs = models.length > 0 ? models.slice(0, 5).map((m) => `--model ${m.id}`).join(" ") : "--model <model id>";
  const command = `node packages/bim-mcp/bin/mutinybim-mcp.mjs --http --model-server "${syncUrl}?key=${newKey ?? "<your agent key>"}" ${modelArgs}`;
  return page(
    <>
      <PageTitle lede="Claude、ChatGPT、Grok、Cursor 或任何支持模型上下文协议（MCP）的助手都可以读取和修改你的模型。它提出的每项修改都会先征得你同意，而你仅被共享查看的模型保持只读。你向自己的 AI 服务商付费；本应用不付费，也看不到你的 AI 账户。"}>连接你自己的助手</PageTitle>
      {newKey ? (
        <Card className="border-(--mutiny-selection) bg-(--mutiny-accent-subtle)" role="status">
          <CardTitle className="text-base">你的新代理密钥</CardTitle>
          <code className="block overflow-x-auto rounded-(--mutiny-radius) bg-(--mutiny-field) p-2 text-sm" data-testid="new-agent-key">
            {newKey}
          </code>
          <CardDescription>请立即复制。它只显示一次，之后仅保留指纹。拥有它的人可以编辑你的模型以及共享给你的可编辑模型，请像对待密码一样对待它。</CardDescription>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>将此地址粘贴到你的助手中</CardTitle>
          <CardDescription>将 MutinyBIM 添加为自定义连接器（MCP 服务器）并粘贴：</CardDescription>
        </CardHeader>
        <code className="block overflow-x-auto rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) p-3 text-base" data-testid="mcp-url">
          {mcpUrl}
        </code>
        <ul className="flex flex-col gap-2 text-sm">
          <li>
            <strong>Claude</strong>（claude.ai 或 Claude Desktop）：Settings → Connectors → Add custom connector，粘贴地址，然后 Connect。
          </li>
          <li>
            <strong>ChatGPT：</strong>Settings → Apps &amp; Connectors → Create（developer mode），粘贴地址，选择 OAuth，然后 Create。
          </li>
          <li>
            <strong>Grok：</strong>添加一个自定义连接器（MCP 服务器）并粘贴地址。
          </li>
          <li>
            <strong>Claude Code：</strong> <Code>{`claude mcp add --transport http mutinybim ${mcpUrl}`}</Code>
          </li>
          <li>
            <strong>Cursor：</strong>向 <Code>~/.cursor/mcp.json</Code> 添加 <Code>{`{ "mcpServers": { "mutinybim": { "url": "${mcpUrl}" } } }`}</Code>
          </li>
        </ul>
        <CardDescription>
          你的助手会打开 MutinyBIM 登录页：登录并按 Allow 确认。无密钥可复制。初始提供核心工具（至多十个）：<strong>@permitzip/bim-script</strong> 是主要的 AI 能力层，159 个旧版插件工具中已有 138 个由脚本覆盖。单用途旧版 MCP 插件正在退役，不会再新增 MCP 工具。
        </CardDescription>
        <CardDescription>
          只剩 21 个工具属于真正的宿主步骤（渲染视图/图纸图像、打印 PDF、发布图纸集、事务所与明细表库、Autodesk Docs 和 lint 设置）。仅在需要其中某个宿主步骤时才用 <Code>bim_enable_pack</Code> 开启某个插件族——或者，对不会动态刷新工具列表的客户端（如 Claude 远程连接器），直接连接到 <Code>{`${config.origin}/packs/<family>/mcp`}</Code>（例如渲染/打印用 <Code>{`${config.origin}/packs/model/mcp`}</Code>）。
        </CardDescription>
        <CardDescription>
          当你的助手无法亲自向你询问时，其修改会在 <a href="/approvals">审批</a> 页等待，直到你按 Approve。其脚本在此处以无网络的封闭环境运行；脚本只会预演，直到你批准其操作。
        </CardDescription>
        {view.linkedLabels && view.linkedLabels.length > 0 ? <CardDescription>在此连接的助手也能看到你的 {view.linkedLabels.join(" 和 ")}。</CardDescription> : null}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>已登录的助手</CardTitle>
        </CardHeader>
        {assistants.length === 0 ? (
          <CardDescription>还没有。在你的助手中按 Allow 后，它会列在这里，你可以将其登出。</CardDescription>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="assistant-list">
            {assistants.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <strong>{a.client_name}</strong> <span className="text-(--mutiny-muted)">登录于 {formatWhen(a.created_at)} · {a.last_used_at ? `最后使用 ${formatWhen(a.last_used_at)}` : "尚未使用"}</span>
                </span>
                <ConfirmForm action={`/connect/assistants/${a.id}/delete`} question={`登出“${a.client_name}”？它会立即失去对你模型的访问权限。`}>
                  <Button type="submit" size="sm" variant="ghost" className="text-(--mutiny-danger)">
                    登出
                  </Button>
                </ConfirmForm>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>或在你自己的电脑上运行工具服务器</CardTitle>
          <CardDescription>适用于只能启动本地工具的助手。你需要 Node 22.13 或更高版本、开源仓库和一个代理密钥。</CardDescription>
        </CardHeader>
        {keys.length === 0 ? (
          <CardDescription>还没有代理密钥。</CardDescription>
        ) : (
          <ul className="flex flex-col gap-2">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2 rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-field) px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <strong>{k.label}</strong> <span className="text-(--mutiny-muted)">结尾 …{k.last4} · 创建于 {formatWhen(k.created_at)} · {k.last_used_at ? `最后使用 ${formatWhen(k.last_used_at)}` : "从未使用"}</span>
                </span>
                <ConfirmForm action={`/connect/keys/${k.id}/delete`} question={`关闭“${k.label}”？使用它的助手会立即失去访问权限。`}>
                  <Button type="submit" size="sm" variant="ghost" className="text-(--mutiny-danger)">
                    关闭
                  </Button>
                </ConfirmForm>
              </li>
            ))}
          </ul>
        )}
        <form method="post" action="/connect/keys" className="flex flex-wrap gap-2">
          <Input name="label" required maxLength={60} placeholder="例：笔记本上的 Claude" aria-label="密钥用途" className="max-w-xs" />
          <Button type="submit" variant="outline">
            创建密钥
          </Button>
        </form>
        <pre className="overflow-x-auto rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-canvas) p-3 text-xs/relaxed">
          <code>{`git clone https://github.com/permitzip/mutinybim.git\ncd mutinybim\nnpm install\n${command}`}</code>
        </pre>
        <CardDescription>
          这会在 <Code>http://127.0.0.1:3333/mcp</Code> 为你的助手提供服务，并连接你在此的模型；省略 <Code>--http</Code> 可让你的助手自行启动它。完整指南：<a href="https://github.com/permitzip/mutinybim/blob/main/docs/CONNECT-AN-AGENT.md">连接 AI 助手</a>。
        </CardDescription>
        {models.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {models.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-40">{m.name}</span>
                <Code>{m.id}</Code>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </>,
    { title: "连接助手", user: frameUser(user), quote: config.quote, current: "connect", flash: flash ?? null, scripts: ["/static/confirm.js"] },
  );
}

/** What the sign-in approval for an outside assistant shows. */
export interface AssistantConsent {
  readonly scope?: string;
  readonly clientName: string;
  /** Where the person goes back to after answering (the assistant's address). */
  readonly backTo: string;
  /** The original request, posted back with the answer. */
  readonly request: string;
  readonly models: number;
  readonly shared: number;
}

export function assistantConsentPage(_config: WebConfig, user: UserRow, consent: AssistantConsent): string {
  const cli = cliGrant(consent.scope ?? "");
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">允许“{consent.clientName}”使用你的模型？</CardTitle>
        <CardDescription>
          <strong>{user.display_name}</strong> {user.email}<br />
          确认后你将返回 <strong>{consent.backTo}</strong>。
        </CardDescription>
      </CardHeader>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {cli ? (
          <>
            <li>
              {cli.kind === "branch" ? "该 CLI 可以读取并下载此副本。"
                : cli.target ? "该 CLI 可以读取并下载此模型。"
                : "该 CLI 可以读取并下载你能访问的任何模型。"}
              {cli.target && <code className="block break-all">{cli.target}</code>}
            </li>
            <li>{cli.kind === "read" ? "它无法进行修改。"
              : <>它可以向{cli.kind === "member" ? "Main" : "此副本"}提议修改。你在浏览器中批准每项修改。</>}</li>
          </>
        ) : <>
        <li>
          它可以读取你的 {consent.models} 个模型{consent.models === 1 ? "" : ""}
          {consent.shared > 0 ? ` 以及共享给你的 ${consent.shared} 个` : ""}。
        </li>
        <li>它可以提议修改。每项修改都会先征得你同意，而你仅被共享查看的模型保持只读。</li>
        </>}
        <li>它不能共享或删除模型。你的密码、设置和 AI 密钥保持私密。</li>
        <li>在<strong>连接助手</strong>中可撤销访问权限。</li>
      </ul>
      <CardDescription>{cli
        ? "任何人都可以使用这个名称。只有在你运行过登录命令时才允许访问。"
        : "上方的名称是助手自报的名称。只有在你刚刚要求助手连接 MutinyBIM 时才允许。"}</CardDescription>
      <form method="post" action="/oauth/authorize" className="flex flex-wrap gap-2">
        <input type="hidden" name="request" value={consent.request} />
        <Button type="submit" name="decision" value="allow" size="lg">
          允许
        </Button>
        <Button type="submit" name="decision" value="deny" size="lg" variant="outline">
          不允许
        </Button>
      </form>
    </Card>,
    { title: "连接助手", user: frameUser(user), quote: null, narrow: true },
  );
}

const APPROVAL_STATE_WORDS: Record<PendingApproval["state"], string> = {
  waiting: "等待你处理",
  approved: "已批准，尚未应用",
  declined: "已拒绝",
  landed: "已应用",
  failed: "无法应用",
  expired: "已失效",
};

function ApprovalBadge({ state, returned = false }: { state: PendingApproval["state"]; returned?: boolean }) {
  return <Badge variant={state === "waiting" ? "default" : !returned && (state === "failed" || state === "declined") ? "destructive" : "secondary"}>{returned ? "已退回修改" : APPROVAL_STATE_WORDS[state]}</Badge>;
}

function ApprovalButtons({ item, stale = false }: { item: PendingApproval; stale?: boolean }) {
  if (item.state !== "waiting") return null;
  return (
    <form method="post" action={`/approvals/${item.id}`} className="flex flex-wrap gap-2">
      <Button type="submit" name="decision" value="approve" data-testid="approve" disabled={stale}>
        批准
      </Button>
      <Button type="submit" name="decision" value="decline" variant="outline">
        拒绝
      </Button>
    </form>
  );
}

export function approvalsPage(config: WebConfig, user: UserRow, items: readonly PendingApproval[], hosted: readonly HostedApprovalCard[] = [], unavailable = false): string {
  return page(
    <>
      <PageTitle lede="先审阅请求及其确切范围，再决定下一步。">审批</PageTitle>
      {unavailable && <p role="alert">项目检查点不可用。<a href="/approvals">重新加载审批</a></p>}
      {items.length === 0 && hosted.length === 0 && !unavailable ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>没有待处理事项</EmptyTitle>
            <EmptyDescription>
              当你<a href="/connect">连接</a>的助手提出修改且无法亲自询问你时，它会显示在这里。
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    <a href={`/approvals/${item.id}`} className="min-w-0 break-words">
                      {approvalTitle(item)}
                    </a>{" "}
                    <ApprovalBadge state={item.state} returned={Boolean(returnedPlanReview(item.landing))} />
                  </CardTitle>
                  <CardDescription>
                    {item.clientName} · {formatWhen(new Date(item.createdAt).toISOString())}
                  </CardDescription>
                </CardHeader>
                {item.outcome ? <CardDescription>{item.outcome}</CardDescription> : null}
                {item.kind === "retry" && approvalPlanEvidence(item.landing) ? <Button asChild size="sm" variant="outline"><a href={`/approvals/${item.id}`}>审阅修改前后</a></Button> : <ApprovalButtons item={item} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {hosted.length ? <ul className="flex flex-col gap-3" aria-label="项目检查点">{hosted.map(item => <li key={item.id}><Card><CardHeader><CardTitle>{item.title}</CardTitle><CardDescription>{item.summary}</CardDescription></CardHeader><CardFooter><Button asChild variant="outline"><a href={`/approvals/${item.id}`}>审阅请求</a></Button></CardFooter></Card></li>)}</ul> : null}
    </>,
    { title: "审批", user: frameUser(user), quote: config.quote, current: "approvals" },
  );
}

/** Preserve the submitted operation after an uncertain response; never retry automatically. */
export function hostedApprovalUnavailablePage(config: WebConfig, user: UserRow, id: string, submission?: HostedApprovalSubmission): string {
  return page(<Card><CardHeader><CardTitle>请求不可用</CardTitle><CardDescription>当前结果无法确认。该请求可能已被记录。</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-3">
      {submission ? <p>查看其状态，或明确重试同一请求。重试会保留原始操作，且无法选择不同的审阅。</p> : null}
      {submission ? <form method="post" action={`/approvals/${id}`}>
        <input type="hidden" name="action" value={submission.action} /><input type="hidden" name="operationId" value={submission.operationId} />
        <input type="hidden" name="confirmation" value={submission.confirmation} />
        {submission.selection ? <input type="hidden" name="selection" value={submission.selection} /> : null}
        <Button type="submit">重试此精确请求</Button>
      </form> : null}
    </CardContent><CardFooter><Button asChild variant="outline"><a href={`/approvals/${id}`}>查看请求状态</a></Button></CardFooter>
  </Card>, { title: "请求不可用", user: frameUser(user), quote: config.quote, current: "approvals" });
}

/** A host supplies plain facts and opaque choices; the app never interprets approval policy. */
export function hostedApprovalPage(config: WebConfig, user: UserRow, item: HostedApprovalDetail): string {
  const model = item.model;
  const modelHref = model ? `/m/${encodeURIComponent(model.id)}${model.branchId ? `?branch=${encodeURIComponent(model.branchId)}` : ""}` : null;
  return page(<Card>
    <CardHeader><CardTitle>{item.title}</CardTitle><CardDescription>{item.summary}</CardDescription></CardHeader>
    <CardContent className="flex flex-col gap-5">
      {model && modelHref ? <p><a href={modelHref}>{model.name}</a> · Rev {model.revision}{model.branchId ? " · 工作副本" : ""}</p> : null}
      <dl className="grid gap-3">{item.facts.map((fact, index) => <div key={index}><dt className="font-medium">{fact.label}</dt><dd className="whitespace-pre-wrap text-(--mutiny-muted)">{fact.value}</dd></div>)}</dl>
      {item.outcome ? <p role="status">{item.outcome}</p> : null}
      {item.actions.map(action => <form key={action.key} method="post" action={`/approvals/${item.id}`} className="flex flex-col gap-3">
        <input type="hidden" name="action" value={action.key} />
        <input type="hidden" name="operationId" value={action.operationId} />
        <input type="hidden" name="confirmation" value={action.confirmation} />
        {action.choices ? <Field><Label htmlFor={`choice-${action.key}`}>选择一个选项</Label><NativeSelect id={`choice-${action.key}`} name="selection" required defaultValue=""><option value="" disabled>选择一个选项</option>{action.choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</NativeSelect></Field> : null}
        <Button type="submit">{action.label}</Button>
      </form>)}
    </CardContent>
    <CardFooter><Button asChild variant="outline"><a href="/approvals">全部审批</a></Button></CardFooter>
  </Card>, { title: item.title, user: frameUser(user), quote: config.quote, current: "approvals" });
}

export function approvalPage(config: WebConfig, user: UserRow, item: PendingApproval, mode: ApprovalPlanMode = "overlay", stale = false): string {
  const title = approvalTitle(item);
  const review = item.kind === "retry" ? approvalPlanEvidence(item.landing) : undefined;
  const canReturn = !stale && item.state === "waiting" && Boolean(requestedPlanReview(item.landing));
  const [baseId, copyId] = item.modelId.split("~");
  const modelHref = baseId ? `/m/${encodeURIComponent(baseId)}${copyId ? `?branch=${encodeURIComponent(copyId)}` : ""}` : null;
  // The request word for word, as the assistant sent it, under the plain title.
  const details = item.summary === title ? item.details : [item.summary, ...item.details];
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-2xl">
          <span className="min-w-0 break-words">{title}</span> <ApprovalBadge state={item.state} returned={Boolean(returnedPlanReview(item.landing))} />
        </CardTitle>
        <CardDescription>
          {item.clientName} 想在 {modelHref ? <a href={modelHref}>“{item.modelName}”</a> : item.modelName} 中进行此修改，提出于 {formatWhen(new Date(item.createdAt).toISOString())}。
        </CardDescription>
      </CardHeader>
      {details.length > 0 ? (
        <pre className="max-h-80 overflow-auto rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-canvas) p-3 text-xs/relaxed whitespace-pre-wrap" aria-label="确切的修改内容">
          <code>{details.join("\n")}</code>
        </pre>
      ) : null}
      {review ? <ApprovalPlanView id={item.id} review={review} mode={mode} canReturn={canReturn} /> : null}
      {stale ? <Alert role="status">已保存的版本自该提议提出后发生了变化。此请求没有产生任何改动。请让助手重新预演。</Alert> : null}
      {item.outcome ? (
        <CardDescription role="status" data-testid="approval-outcome">
          {item.outcome}
        </CardDescription>
      ) : null}
      <ApprovalButtons item={item} stale={stale} />
      <CardFooter>
        <a href="/approvals">全部审批</a>
      </CardFooter>
    </Card>,
    { title: "批准修改", user: frameUser(user), quote: config.quote, current: "approvals", narrow: !review, ...(canReturn ? { scripts: ["/static/approval-feedback.js"] } : {}) },
  );
}

export function quotePage(config: WebConfig, quote: QuoteConfig, user: UserRow, models: readonly ModelRow[], chosen: ModelRow | null, summary: ModelSummary | null): string {
  const target = new URL(quote.url);
  target.searchParams.set("source", "mutinybim");
  if (chosen) target.searchParams.set("model", chosen.name);
  target.searchParams.set("email", user.email);
  const kinds = summary
    ? Object.entries(summary.byKind)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k, n]) => `${n} ${k.replace(/_/g, " ")}`)
        .join(", ")
    : "";
  return page(
    <>
      <PageTitle lede={quote.blurb ?? `${quote.provider} 可以为你的项目进行工程计价。`}>{quote.label}</PageTitle>
      <Card>
        {models.length === 0 ? (
          <CardDescription>你还没有模型，但仍然可以申请报价。</CardDescription>
        ) : (
          <form method="get" action="/quote" className="flex flex-wrap items-end gap-2">
            <Field className="min-w-60 flex-1">
              <Label htmlFor="quote-model">选择项目？</Label>
              <NativeSelect id="quote-model" name="model" defaultValue={chosen?.id}>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Button type="submit" variant="outline" size="lg">
              使用此项目
            </Button>
          </form>
        )}
        <Separator />
        <CardHeader>
          <CardTitle>报价表单所需的内容</CardTitle>
        </CardHeader>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
          <li>
            你的姓名和邮箱（此处的你：<strong>{user.display_name}</strong>，{user.email}）
          </li>
          <li>
            项目{chosen ? <>（<strong>{chosen.name}</strong>）</> : null}、其规模及其需求
          </li>
        </ul>
        {summary ? (
          <CardDescription>
            此模型在 {summary.levels.length} 个楼层上有 {summary.elements} 个构件（{kinds || "暂无"}）。此模型不会发送任何内容；{quote.provider} 如需图纸会向你索取。
          </CardDescription>
        ) : null}
        <CardFooter>
          <Button asChild size="lg">
            <a href={target.toString()} target="_blank" rel="noopener" data-testid="quote-link">
              打开 {quote.provider} 的报价表单
            </a>
          </Button>
        </CardFooter>
        <CardDescription>
          表单会在新标签页打开于 {target.host}。它会收到来自 MutinyBIM 的提示，并已填入此项目名称和你的邮箱，因此 {quote.provider} 知道请求来源。{quote.provider} 通过邮件回复。
        </CardDescription>
      </Card>
    </>,
    { title: quote.label, user: frameUser(user), quote: config.quote, current: "quote" },
  );
}

/** Right after a sign-in with a linked host: one question, asked once. */
export function linkedOfferPage(config: WebConfig, user: UserRow, provider: LinkedProvider, returnTo: string): string {
  const host = providerName(provider);
  const label = provider.models.label;
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">同时显示你的 {label}？</CardTitle>
        <CardDescription>
          {host} 可以在你的自有模型下方列出你在其中可打开的项目，你已连接的助手也能处理它们。接下来 {host} 会请求你的授权。
        </CardDescription>
      </CardHeader>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        <li>它只打开建筑模型：你 {host} 账户中的其他内容不受影响。</li>
        <li>你能看到和修改的内容取决于你在 {host} 中的角色，每次都会检查。</li>
        <li>不会在此复制任何内容。可随时在"设置"中或在 {host} 内关闭。</li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="lg">
          <a href={`/auth/${provider.id}/models/start?return_to=${encodeURIComponent(returnTo)}`}>显示它们</a>
        </Button>
        <form method="post" action={`/auth/${provider.id}/models/offer`}>
          <input type="hidden" name="return_to" value={returnTo} />
          <Button type="submit" size="lg" variant="outline">
            暂不
          </Button>
        </form>
      </div>
    </Card>,
    { title: `显示你的 ${label}`, user: frameUser(user), quote: config.quote, narrow: true },
  );
}

export function messagePage(config: WebConfig, user: UserRow | null, title: string, words: string, action?: { href: string; label: string }): string {
  return page(
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{title}</CardTitle>
        <CardDescription>{words}</CardDescription>
      </CardHeader>
      {action ? (
        <CardFooter>
          <Button asChild>
            <a href={action.href}>{action.label}</a>
          </Button>
        </CardFooter>
      ) : null}
    </Card>,
    { title, user: user ? frameUser(user) : null, quote: user ? config.quote : null, narrow: true },
  );
}
