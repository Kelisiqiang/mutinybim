import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";

export const hosted = "https://app.mutinybim.com";

export function serverOrigin(value: string): string {
  const url = new URL(value);
  const local = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))
  ) {
    throw new Error("Give an HTTPS server origin. HTTP is allowed only on loopback.");
  }
  return url.origin;
}

async function post(origin: string, path: string, body: URLSearchParams | string) {
  const response = await fetch(origin + path, {
    method: "POST",
    body,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: typeof body === "string" ? { "content-type": "application/json" } : {},
  });
  if (!response.ok) throw new Error(`Sign-in request failed (${response.status}). Check the server and sign in again.`);
  return response.json();
}

function openBrowser(url: string) {
  const [command, ...args] =
    process.platform === "win32"
      ? ["rundll32.exe", "url.dll,FileProtocolHandler"]
      : [process.platform === "darwin" ? "open" : "xdg-open"];
  const child = spawn(command!, [...args, url], { stdio: "ignore" });
  child.on("error", () => {
    /* The terminal also shows the address. */
  });
  child.unref();
}

export async function authorize(origin: string, scope: string, show: (url: string) => void, open = openBrowser) {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const callback = createServer();
  callback.listen(0, "127.0.0.1");
  await once(callback, "listening");
  try {
    const address = callback.address();
    if (!address || typeof address === "string") throw new Error("Cannot listen for sign-in.");
    const redirect_uri = `http://127.0.0.1:${address.port}/callback`;
    const { client_id } = await post(
      origin,
      "/oauth/register",
      JSON.stringify({
        client_name: "Mutiny CLI",
        redirect_uris: [redirect_uri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
      }),
    );
    if (typeof client_id !== "string") throw new Error("The server did not register the CLI.");
    const resource = origin + "/mcp";
    const params = new URLSearchParams({
      client_id,
      redirect_uri,
      resource,
      scope,
      state,
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Sign-in timed out.")), 180000);
      timer.unref();
      callback.on("request", (req, res) => {
        if (!req.url?.startsWith("/callback?")) {
          res.writeHead(404).end();
          return;
        }
        const url = new URL(req.url, redirect_uri);
        if (
          req.method !== "GET" ||
          url.pathname !== "/callback" ||
          url.searchParams.get("state") !== state ||
          url.searchParams.get("iss") !== origin
        ) {
          res.writeHead(400).end("Invalid callback.");
          return;
        }
        clearTimeout(timer);
        res.end("Return to the Mutiny CLI to see the result.");
        const value = url.searchParams.get("code");
        if (value) resolve(value);
        else reject(new Error("Sign-in declined."));
      });
      const url = origin + "/oauth/authorize?" + params;
      show(url);
      open(url);
    });
    return { client_id, grant_type: "authorization_code", code, redirect_uri, resource, code_verifier: verifier };
  } finally {
    callback.close();
    callback.closeAllConnections();
  }
}

interface Credentials {
  access: string;
  refresh: string;
  expires: number;
  client: string;
  scope: string;
}

export async function credential(origin: string, action: string, scope: string, show: (url: string) => void): Promise<string> {
  const token = process.env.MUTINYBIM_TOKEN;
  if (token !== undefined) {
    if (origin !== serverOrigin(process.env.MUTINYBIM_SERVER ?? hosted))
      throw new Error("MUTINYBIM_TOKEN belongs to a different server. Set MUTINYBIM_SERVER explicitly.");
    if (action === "login" || action === "logout" || action === "token")
      throw new Error("Unset MUTINYBIM_TOKEN before managing a saved login.");
    if (!token) throw new Error("MUTINYBIM_TOKEN is empty.");
    return token;
  }
  if (action === "token") {
    if (scope === "cli:read" || process.stdout.isTTY)
      throw new Error("Give --model and pipe the access token directly to a trusted consumer.");
    const form = await authorize(origin, scope, show);
    const result = await post(origin, "/oauth/token", new URLSearchParams(form));
    if (result.scope !== scope || typeof result.access_token !== "string")
      throw new Error("The server did not grant the requested scope.");
    return result.access_token;
  }
  const { AsyncEntry } = await import("@napi-rs/keyring");
  const entry = new AsyncEntry("MutinyBIM CLI", origin);
  const value = await entry.getPassword();
  const saved: Credentials | null = value ? JSON.parse(value) : null;
  const revoke = (refresh: string) => post(origin, "/oauth/revoke", new URLSearchParams({ token: refresh }));
  if (action === "logout") {
    if (saved) {
      try {
        await revoke(saved.refresh);
      } catch {
        throw new Error("Remote sign-out could not be confirmed. Revoke the grant under Connect an assistant.");
      } finally {
        await entry.deleteCredential();
      }
    }
    return "";
  }
  if (action === "login" && saved) throw new Error("Sign out first with mutiny auth logout to replace your login.");
  if (!saved && action !== "login") throw new Error("Run mutiny auth login first.");
  if (saved && saved.expires > Date.now() + 60000) return saved.access;
  const form = saved
    ? { grant_type: "refresh_token", client_id: saved.client, refresh_token: saved.refresh }
    : await authorize(origin, scope, show);
  const result = await post(origin, "/oauth/token", new URLSearchParams(form));
  if (
    typeof result.refresh_token !== "string" ||
    typeof result.access_token !== "string" ||
    result.scope !== (saved?.scope ?? scope) ||
    !Number.isFinite(result.expires_in)
  ) {
    throw new Error("Server did not return the requested access.");
  }
  const next: Credentials = {
    access: result.access_token,
    refresh: result.refresh_token,
    scope: result.scope,
    client: form.client_id,
    expires: Date.now() + result.expires_in * 1000,
  };
  try {
    await entry.setPassword(JSON.stringify(next));
  } catch {
    await revoke(next.refresh);
    throw new Error("Could not save your login in the OS keychain.");
  }
  return next.access;
}
