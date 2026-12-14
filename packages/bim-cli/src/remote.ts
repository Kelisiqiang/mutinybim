import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import type { ModelState } from "@permitzip/bim-kernel";
import { LOCAL_PROJECT_ID } from "@permitzip/bim-mcp";
import { nativeModel } from "./native";
import { parseModelFile } from "./model-file";
import { kitExample } from "@permitzip/bim-script";
import type { MutinyIo, Parsed } from "./cli";
import { credential, failure, hosted, openBrowser, serverOrigin } from "./login";

type Body = Record<string, unknown>;

function modelTarget(origin: string, value?: string, branch?: string) {
  let id = value;
  if (value?.includes("://")) {
    const url = URL.parse(value);
    if (!url || url.origin !== origin || url.username || url.password || url.search || url.hash)
      return failure("usage", "Use a model link on the selected server without query parameters.");
    id = /^\/(?:m|models)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? "";
  }
  if (id !== undefined && (!/^[a-z0-9-]{1,100}$/.test(id) || id === "list"))
    return failure("usage", "Give a model ID from mutiny model list.");
  if (branch !== undefined && (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(branch)))
    return failure("usage", "Give --model and an existing --branch ID.");
  return branch ? id + "~" + branch : id;
}

export async function runRemote(command: string, p: Parsed, io: MutinyIo, write: (model: ModelState) => Promise<number>) {
  const origin = serverOrigin(p.named.get("server") ?? process.env.MUTINYBIM_SERVER ?? hosted);
  if (typeof origin !== "string") return origin;
  const native = p.on.has("native");
  const member = p.on.has("member");
  const main = p.on.has("main");
  const branch = p.named.get("branch");
  const target = modelTarget(origin, p.named.get("model"), branch);
  if (typeof target === "object") return target;
  const action = command === "auth" ? (p.positional[0] ?? "") : "";
  if (command === "auth" && !["login", "logout", "status", "token"].includes(action))
    return failure("usage", "Use auth login, status, token or logout.");
  if (command === "model" && p.positional[0] !== "list") return failure("usage", "Use model list.");
  if (command === "export" && p.positional[0] !== "ifc") return failure("usage", "Remote export supports IFC.");
  if (p.positional.length !== (command === "render" ? 2 : ["auth", "model", "run", "export"].includes(command) ? 1 : 0))
    return failure("usage", "Select a single remote target. Do not combine a local file and a remote model.");
  const options = [
    "server",
    ...(command === "export" ? ["out", "name", "time"] : []),
    ...(command === "render" ? ["out", "dpi"] : []),
    ...(action === "login" || action === "token" || !["auth", "model"].includes(command) ? ["model", "branch"] : []),
    ...(command === "query" ? ["kind", "level", "ids", "limit"] : []),
    ...(command === "run" ? ["values"] : []),
  ];
  for (const key of p.named.keys()) if (!options.includes(key)) return failure("usage", `Unsupported remote option --${key}.`);
  for (const key of p.on) {
    if (["json", "native"].includes(key) || (command === "run" && ["main", "apply"].includes(key)) ||
        (action === "login" && key === "member")) continue;
    return failure("usage", `Unsupported remote option --${key}.`);
  }
  if (native && (action === "token" || (action === "login" && (!member || target))))
    return failure("usage", "Standalone sign-in uses auth login --native --member without a model.");
  if (member && !native && (!target || branch)) return failure("usage", "Use --member with one Main model.");
  if (command === "run" && Boolean(branch) === main) return failure("usage", "Choose one --branch ID or explicitly select --main.");
  if (command !== "auth" && command !== "model" && !target) return failure("usage", "Give --model for this server.");
  const scope = native ? "native:member" : member || main ? "cli:member:" + target :
    branch ? "cli:branch:" + target : target ? "cli:read:" + target : "cli:read";
  const print = (value: unknown, human?: string) =>
    io.stdout(p.on.has("json") ? JSON.stringify(value) : (human ?? JSON.stringify(value, null, 2)));
  const token = await credential(origin, action, scope, (url) => {
    io.stderr("Complete sign-in in your browser at " + url);
    openBrowser(url);
  });
  if (typeof token !== "string") return token;
  if (action === "token") {
    print({ access_token: token }, token);
    return 0;
  }
  if (action === "logout") {
    print({ server: origin, signed_in: false }, "Signed out of " + origin);
    return 0;
  }
  const headers = { authorization: "Bearer " + token };
  const response = await fetch(origin + "/cli/account", { headers, redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok) return failure("denied", `Cannot read the CLI account (${response.status}). Check the server and sign in again.`);
  const account = z.object({
    name: z.string(), scope: z.string(), project_id: z.string().optional(),
    models: z.array(z.object({ id: z.string(), name: z.string(), access: z.string() })),
  }).parse(await response.json());
  if (native !== (account.scope === "native:member")) return failure("usage", "Check --native and the server address.");
  if (command === "auth") {
    print({ server: origin, name: account.name, scope: account.scope }, `${account.name} on ${origin} (${account.scope})`);
    return 0;
  }
  if (command === "model") {
    print(account.models, account.models.map((m) => [m.id, m.name, m.access].join("\t")).join("\n") || "No accessible models.");
    return 0;
  }
  if (!target) return failure("usage", "Give --model for this server.");
  if (command === "run" && account.scope !== scope) return failure("denied", "Sign in for the requested model and edit scope.");
  const standalone = native ? nativeModel(origin, token, account.name, target) : null;
  if (command === "export" || command === "render") {
    let model: ModelState;
    if (standalone) model = await standalone.snapshot();
    else {
      const result = await fetch(origin + "/cli/snapshot?model=" + encodeURIComponent(target), { headers, redirect: "error", signal: AbortSignal.timeout(60000) });
      if (!result.ok) return failure("denied", "Cannot export this model. Check your access.");
      model = parseModelFile(await result.text(), target);
    }
    if (model.modelId !== target) return failure("response", "Server returned a different model.");
    return write(model);
  }
  const client = new Client({ name: "mutiny-cli", version: "1" }, { capabilities: native ? { elicitation: {} } : {} });
  const transport = standalone ? null : new StreamableHTTPClientTransport(new URL("/mcp", origin), { requestInit: { headers, redirect: "error" } });
  const args = { project_id: native ? LOCAL_PROJECT_ID : account.project_id, model_id: target };
  async function call(name: string, input: Body): Promise<Body> {
    const answer = await client.callTool({ name, arguments: input }, undefined, { timeout: 180000 });
    const first = Array.isArray(answer.content) ? answer.content[0] : null;
    if (answer.isError || first?.type !== "text") return { status: "refused", message: `${name} refused. Check your model, options and access.` };
    return z.record(z.string(), z.unknown()).parse(JSON.parse(first.text));
  }
  let dispose: (() => void) | undefined;
  try {
    if (standalone) dispose = await standalone.connect(client, io.repoRoot, p.on.has("apply"));
    if (transport) await client.connect(transport);
    if (command === "run") {
      const file = p.positional[0] ?? "";
      const bytes = await io.readFileIfExists(file);
      const source = bytes ? new TextDecoder().decode(bytes) : kitExample(file)?.source;
      if (!source) return failure("usage", "Give a script file or example.");
      const input = { ...args, script: { source } };
      const checked = await call("bim_check_output", input);
      if (checked.status === "refused" || (Array.isArray(checked.findings) && checked.findings.length)) {
        print(checked);
        return 1;
      }
      const preview = await call("bim_run_script", { ...input, values: JSON.parse(p.named.get("values") ?? "{}") });
      if (!p.on.has("apply") || preview.status !== "previewed") {
        print(preview);
        return preview.status === "previewed" || preview.status === "reported" ? 0 : 1;
      }
      const apply = z.object({ args: z.record(z.string(), z.unknown()) }).safeParse(preview.apply_with).data?.args;
      if (!apply || apply.model_id !== target || apply.branch !== undefined)
        return failure("response", "The preview did not identify the requested copy.");
      if (!native) io.stderr("Review the proposed change at " + origin + "/approvals");
      const saved = await call("bim_apply_output", apply);
      print(saved);
      return saved.status === "saved" ? 0 : 1;
    }
    const body =
      command === "query"
        ? await call("bim_query_elements", {
            ...args,
            kinds: p.named.get("kind")?.split(","),
            ids: p.named.get("ids")?.split(","),
            level: p.named.get("level"),
            limit: p.named.has("limit") ? Number(p.named.get("limit")) : undefined,
          })
        : await call(command === "check" ? "bim_validation_issues" : "bim_model_summary", args);
    print(body);
    return body.status === "refused" || (command === "check" && body.total !== 0) ? 1 : 0;
  } finally {
    dispose?.();
    await transport?.terminateSession().catch(() => {});
    await client.close();
  }
}
