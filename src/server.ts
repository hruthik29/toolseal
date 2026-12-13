import { type ChildProcess, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { Tool } from "./tools.ts";

export const PROTOCOL = "2025-06-18";

/** Start a server's own command. Its stderr goes to ours. */
export function start(command: string[]): ChildProcess {
  const [program, ...args] = command;
  if (!program) throw new Error("no server command given");
  // npx and friends are .cmd files on Windows, which only a shell can run.
  const shell = process.platform === "win32" && !/\.exe$/i.test(program);
  const quote = (s: string) => (shell && /[\s&|<>^"]/.test(s) ? `"${s.replaceAll('"', '\\"')}"` : s);
  return shell
    ? spawn([program, ...args].map(quote).join(" "), { shell, stdio: ["pipe", "pipe", "inherit"] })
    : spawn(program, args, { stdio: ["pipe", "pipe", "inherit"] });
}

export async function listTools(command: string[], timeout = 60_000): Promise<Tool[]> {
  const child = start(command);
  const waiting = new Map<number, (message: Message) => void>();
  let next = 1;
  let fail: (reason: Error) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  failed.catch(() => {});
  child.on("error", fail);
  child.on("exit", (code) => fail(new Error(`the server stopped (exit code ${code})`)));
  child.stdin!.on("error", fail);
  const timer = setTimeout(() => fail(new Error(`no answer within ${timeout / 1000} s`)), timeout);

  createInterface({ input: child.stdout! }).on("line", (line) => {
    const message = parse(line);
    if (message && typeof message.id === "number" && !message.method) {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    }
  });
  const send = (message: object) =>
    child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  const ask = async (method: string, params: object): Promise<Record<string, unknown>> => {
    const id = next++;
    const answer = new Promise<Message>((resolve) => waiting.set(id, resolve));
    send({ id, method, params });
    const { result, error } = await Promise.race([answer, failed]);
    if (error) throw new Error(`${method}: ${error.message}`);
    return result ?? {};
  };

  try {
    await ask("initialize", {
      protocolVersion: PROTOCOL,
      capabilities: {},
      clientInfo: { name: "mcp-tool-lock", version: "0.1.0" },
    });
    send({ method: "notifications/initialized" });
    const tools: Tool[] = [];
    let cursor: unknown;
    do {
      const page = await ask("tools/list", cursor ? { cursor } : {});
      tools.push(...((page.tools as Tool[] | undefined) ?? []));
      cursor = page.nextCursor;
    } while (cursor);
    return tools;
  } finally {
    clearTimeout(timer);
    stop(child);
  }
}

/** On Windows the server is a grandchild of the shell, so the whole tree has to go. */
export function stop(child: ChildProcess): void {
  if (process.platform === "win32" && child.pid !== undefined)
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill();
}

export interface Message {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

export function parse(line: string): Message | null {
  try {
    const value: unknown = JSON.parse(line);
    return value !== null && typeof value === "object" ? (value as Message) : null;
  } catch {
    return null;
  }
}
