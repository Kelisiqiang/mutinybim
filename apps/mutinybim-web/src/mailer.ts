/**
 * Outgoing mail. Routes build each message from a fixed plain-text template
 * here and hand it to a `Mailer`. `createApp` builds an SMTP mailer (through
 * Nodemailer) when MUTINYBIM_WEB_MAIL=smtp, or takes one through
 * `AppOptions.mailer` (tests pass a recording mailer). With neither, the app
 * sends nothing and keeps its no-email recovery paths.
 *
 * Rules for every message: a fixed subject per purpose, a plain-text body, one
 * recipient that passed the app's email check, and links built from
 * `MUTINYBIM_WEB_ORIGIN`. Callers never log a message's text, because it
 * carries a live link.
 */
import { createTransport } from "nodemailer";
import type { MailConfig } from "./config";
import { INVITATION_DAYS } from "./model-invitations";
import { CONFIRM_LINK_HOURS, RESET_LINK_HOURS } from "./secrets";

export interface Mail {
  readonly to: string;
  readonly purpose: "reset" | "confirm" | "invite";
  readonly subject: string;
  readonly text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** The app's email check: one address, no spaces or line breaks. */
export const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The message that carries a password reset link to the account's own address. */
export function resetMail(origin: string, to: string, token: string): Mail {
  if (!EMAIL_SHAPE.test(to)) throw new Error("[mutinybim-web mail] 消息需要一个纯文本的收件人地址");
  return {
    to,
    purpose: "reset",
    subject: "重置您的 MutinyBIM password",
    text: [
      `有人要求重置使用 ${to} 的 MutinyBIM 账户的 password。`,
      "",
      `要设置新 password，请在 ${RESET_LINK_HOURS} 小时内打开此链接：`,
      `${origin}/reset/${token}`,
      "",
      "此链接只能使用一次。保存新 password 会使您在其他所有设备退出登录。",
      "",
      "如果您没有发起此操作，请忽略此邮件。您的 password 保持不变。",
    ].join("\n"),
  };
}

/** The message that asks the account's owner to confirm its address. */
export function confirmMail(origin: string, to: string, token: string): Mail {
  if (!EMAIL_SHAPE.test(to)) throw new Error("[mutinybim-web mail] 消息需要一个纯文本的收件人地址");
  return {
    to,
    purpose: "confirm",
    subject: "确认 MutinyBIM 的 {{EMAIL}},",
    text: [
      `有人要求确认用于 MutinyBIM 账户的 ${to}。`,
      "",
      `要确认，请在登录该账户后的 ${CONFIRM_LINK_HOURS} 小时内打开此链接：`,
      `${origin}/confirm/${token}`,
      "",
      "确认完成后，您可以接受发送到此地址的模型邀请。",
      "",
      "如果您没有发起此操作，请忽略此邮件。",
    ].join("\n"),
  };
}

/** Person-supplied text for a message body: one line, no control characters, at most `max` characters. */
export function oneLine(text: string, max: number): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** The message that invites an address to a model. Names stay in the body, never the subject. */
export function invitationMail(origin: string, to: string, token: string, invite: { readonly inviter: string; readonly model: string; readonly role: "view" | "edit" }): Mail {
  if (!EMAIL_SHAPE.test(to)) throw new Error("[mutinybim-web mail] 消息需要一个纯文本的收件人地址");
  return {
    to,
    purpose: "invite",
    subject: "您受邀在 MutinyBIM 上查看模型",
    text: [
      `${oneLine(invite.inviter, 80)} 邀请 ${to} 到 MutinyBIM 上${invite.role === "edit" ? "编辑" : "查看"}模型「${oneLine(invite.model, 120)}」。`,
      "",
      `要接受，请在登录使用 ${to} 的账户后的 ${INVITATION_DAYS} 天内打开此链接：`,
      `${origin}/invitations/${token}`,
      "",
      "还没有账户？使用该地址注册并在“设置”中确认，然后再次打开此链接。",
      "地址确认后，邀请也会出现在您的“我的模型”页面上。",
      "",
      "如果您不认识发件人，请忽略此邮件。在您接受之前不会共享任何内容。",
    ].join("\n"),
  };
}

/** How long one SMTP exchange may take, so a stuck server can't hold a send (or shutdown) forever. */
export interface SmtpTimeouts {
  readonly connectMs: number;
  readonly greetingMs: number;
  readonly socketMs: number;
}

const SMTP_TIMEOUTS: SmtpTimeouts = { connectMs: 10_000, greetingMs: 10_000, socketMs: 20_000 };
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * A Mailer that hands each message to an SMTP server. smtps:// connects over
 * TLS; smtp:// must upgrade with STARTTLS unless the server is this computer.
 * Messages carry no attachments, and Nodemailer may not read files or fetch
 * addresses while building them.
 */
export function smtpMailer(config: MailConfig, timeouts: SmtpTimeouts = SMTP_TIMEOUTS): Mailer {
  const server = new URL(config.url);
  const transport = createTransport(
    {
      url: config.url,
      requireTLS: server.protocol === "smtp:" && !LOOPBACK_HOSTS.has(server.hostname),
      connectionTimeout: timeouts.connectMs,
      greetingTimeout: timeouts.greetingMs,
      socketTimeout: timeouts.socketMs,
      disableFileAccess: true,
      disableUrlAccess: true,
    },
    { from: config.from },
  );
  return {
    async send(mail) {
      if (!EMAIL_SHAPE.test(mail.to)) throw new Error("[mutinybim-web mail] 消息需要一个纯文本的收件人地址");
      await transport.sendMail({ to: mail.to, subject: mail.subject, text: mail.text, disableFileAccess: true, disableUrlAccess: true });
    },
  };
}
