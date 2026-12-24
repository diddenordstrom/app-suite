import { Hono } from "hono";
import type { AuthUser } from "./auth";
import type { OAuth } from "./oauth";

/**
 * An MCP server over Streamable HTTP (POST /mcp, one JSON-RPC message per request, JSON replies, no
 * streaming or sessions). The app lists its tools; calls arrive with the user the bearer token stands for.
 */

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** The tool changes something; clients are told, so they can ask first. Leave out for tools that only read. */
  writes?: boolean;
  /** The result as JSON-able data, or a thrown Error whose message goes back to the model. */
  run(user: AuthUser, args: Record<string, unknown>): Promise<unknown> | unknown;
}

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_TEXT = 200_000;

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

export function createMcp(oauth: OAuth, info: { name: string; version: string; instructions?: string }, tools: McpTool[]) {
  const reply = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
  const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

  async function handle(msg: Rpc, user: AuthUser) {
    const { id, method, params = {} } = msg;
    // Notifications have no id and get no reply.
    if (id === undefined) return null;
    switch (method) {
      case "initialize": {
        const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
        return reply(id, {
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: info.name, version: info.version },
          ...(info.instructions ? { instructions: info.instructions } : {}),
        });
      }
      case "ping": return reply(id, {});
      case "tools/list":
        return reply(id, { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.writes ? { readOnlyHint: false, destructiveHint: false } : { readOnlyHint: true } })) });
      case "tools/call": {
        const tool = tools.find((t) => t.name === params.name);
        if (!tool) return fail(id, -32602, `Unknown tool: ${String(params.name)}`);
        const args = params.arguments && typeof params.arguments === "object" ? (params.arguments as Record<string, unknown>) : {};
        try {
          let text = JSON.stringify(await tool.run(user, args));
          if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}… (cut at ${MAX_TEXT} characters; ask for a shorter range)`;
          return reply(id, { content: [{ type: "text", text }] });
        } catch (err) {
          return reply(id, { isError: true, content: [{ type: "text", text: err instanceof Error ? err.message : "Tool failed" }] });
        }
      }
      default: return fail(id, -32601, `Method not found: ${String(method)}`);
    }
  }

  function routes() {
    const app = new Hono();
    app.all("/mcp", async (c) => {
      const user = oauth.userForBearer(c.req.header("authorization"));
      if (!user) return c.json({ error: "unauthorized" }, 401, { "www-authenticate": oauth.challenge });
      if (c.req.method !== "POST") return c.body(null, 405, { allow: "POST" });
      const body = await c.req.json().catch(() => null) as Rpc | Rpc[] | null;
      if (!body || typeof body !== "object") return c.json(fail(null, -32700, "Parse error"), 400);
      if (Array.isArray(body)) {
        const out = (await Promise.all(body.map((m) => handle(m, user)))).filter((r) => r !== null);
        return out.length ? c.json(out) : c.body(null, 202);
      }
      const out = await handle(body, user);
      return out ? c.json(out) : c.body(null, 202);
    });
    return app;
  }

  return { routes };
}
