import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { kitExample } from "@permitzip/bim-script";
import type { MutinyIo, Parsed } from "./cli";
import { credential, hosted, serverOrigin } from "./login";

type Body = Record<string, unknown>;

export function modelTarget(origin: string, value?: string, branch?: string) {
  let id = value;
  if (value?.includes("://")) {
    const url = new URL(value);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash)
      throw new Error("Use a model link on the selected server without query parameters.");
    id = /^\/(?:m|models)\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? "";
  }
  if (id !== undefined && (!/^[a-z0-9-]{1,100}$/.test(id) || id === "list"))
    throw new Error("Give a model ID from mutiny model list.");
  if (branch !== undefined && (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(branch)))
    throw new Error("Give --model and an existing --branch ID.");
  return branch ? id + "~" + branch : id;
}

export async function runRemote(command: string, p: Parsed, io: MutinyIo): Promise<number> {
  const origin = serverOrigin(p.named.get("server") ?? process.env.MUTINYBIM_SERVER ?? hosted);
  const branch = p.named.get("branch");
  const target = modelTarget(origin, p.named.get("model"), branch);
  const action = command === "auth" ? (p.positional[0] ?? "") : "";
  if (command === "auth" && !["login", "logout", "status", "token"].includes(action))
    throw new Error("Use auth login, status, token or logout.");
  if (command === "model" && p.positional[0] !== "list") throw new Error("Use model list.");
  if (p.positional.length !== (["auth", "model", "run"].includes(command) ? 1 : 0))
    throw new Error("Select a single remote target. Do not combine a local file and a remote model.");
  const options = [
    "server",
    ...(action === "login" || action === "token" || !["auth", "model"].includes(command) ? ["model", "branch"] : []),
    ...(command === "query" ? ["kind", "level", "ids", "limit"] : []),
    ...(command === "run" ? ["values"] : []),
  ];
  for (const key of p.named.keys()) if (!options.includes(key)) throw new Error(`Unsupported remote option --${key}.`);
  for (const key of p.on)
    if (key !== "json" && !(key === "apply" && command === "run")) throw new Error(`Unsupported remote option --${key}.`);
  if (!["auth", "model"].includes(command) && !target) throw new Error("Give --model for this server.");
  if (command === "run" && !branch) throw new Error("Remote scripts need an explicit --branch ID.");
  const scope = branch ? "cli:branch:" + target : target ? "cli:read:" + target : "cli:read";
  const print = (value: unknown, human?: string) =>
    io.stdout(p.on.has("json") ? JSON.stringify(value) : (human ?? JSON.stringify(value, null, 2)));
  const token = await credential(origin, action, scope, (url) => io.stderr("Complete sign-in in your browser at " + url));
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
  if (!response.ok) throw new Error(`Cannot read the CLI account (${response.status}). Check the server and sign in again.`);
  const account: { name: string; scope: string; project_id: string; models: { id: string; name: string; access: string }[] } =
    await response.json();
  if (command === "auth") {
    print({ server: origin, name: account.name, scope: account.scope }, `${account.name} on ${origin} (${account.scope})`);
    return 0;
  }
  if (command === "model") {
    print(account.models, account.models.map((m) => [m.id, m.name, m.access].join("\t")).join("\n") || "No accessible models.");
    return 0;
  }
  if (command === "run" && account.scope !== "cli:branch:" + target) {
    throw new Error("Sign in with --model and --branch for this copy before running a remote script.");
  }
  const client = new Client({ name: "mutiny-cli", version: "1" });
  const transport = new StreamableHTTPClientTransport(new URL("/mcp", origin), { requestInit: { headers, redirect: "error" } });
  const args = { project_id: account.project_id, model_id: target };
  async function call(name: string, input: Body) {
    const answer = await client.callTool({ name, arguments: input }, undefined, { timeout: 180000 });
    const first = Array.isArray(answer.content) ? answer.content[0] : null;
    if (answer.isError || first?.type !== "text") throw new Error(`${name} refused. Check your model, options and access.`);
    return JSON.parse(first.text) as Body;
  }
  try {
    await client.connect(transport);
    if (command === "run") {
      const file = p.positional[0]!;
      const bytes = await io.readFileIfExists(file);
      const source = bytes ? new TextDecoder().decode(bytes) : kitExample(file)?.source;
      if (!source) throw new Error("Give a script file or example.");
      const input = { ...args, script: { source } };
      const checked = await call("bim_check_output", input);
      if (Array.isArray(checked.findings) && checked.findings.length) {
        print(checked);
        return 1;
      }
      const preview = await call("bim_run_script", { ...input, values: JSON.parse(p.named.get("values") ?? "{}") });
      if (!p.on.has("apply") || preview.status !== "previewed") {
        print(preview);
        return preview.status === "previewed" || preview.status === "reported" ? 0 : 1;
      }
      const apply = (preview.apply_with as { args?: Body } | undefined)?.args;
      if (!apply || apply.model_id !== target || apply.branch !== undefined)
        throw new Error("The preview did not identify the requested copy.");
      io.stderr("Review the proposed change at " + origin + "/approvals");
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
    await transport.terminateSession().catch(() => {});
    await client.close();
  }
}
