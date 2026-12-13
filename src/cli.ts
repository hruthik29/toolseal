#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { compare } from "./compare.ts";
import { Guard } from "./guard.ts";
import { scan } from "./scan.ts";
import { listTools, parse, start, stop } from "./server.ts";
import { essence, type Issue, type Tool } from "./tools.ts";

const HELP = `mcp-tool-lock <command> [--lock file] [--name server] -- <server command>

  lock    approve the server's tools as they are now
  check   compare the server with what you approved; exits 1 if anything changed
  run     start the server, hiding and refusing every tool that is not approved as is`;

interface Lock {
  version: 1;
  servers: Record<string, { tools: Tool[] }>;
}

const read = (file: string): Lock =>
  existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Lock) : { version: 1, servers: {} };

function print(issues: Issue[]): void {
  for (const { severity, tool, what, detail } of issues)
    console.log(`${severity.toUpperCase().padEnd(6)}  ${tool} ${what}\n        ${detail}`);
}

function guard(command: string[], approved: Tool[]): void {
  const child = start(command);
  const keeper = new Guard(approved, (text) => console.error(`mcp-tool-lock: ${text}`));
  const write = (to: NodeJS.WritableStream, message: unknown) => to.write(`${JSON.stringify(message)}\n`);

  createInterface({ input: process.stdin })
    .on("line", (line) => {
      const message = parse(line);
      // Batches left the protocol in 2025-06-18. Passing one on would skip the checks.
      if (!message || Array.isArray(message)) return;
      const decision = keeper.fromClient(message);
      if (decision.forward) write(child.stdin!, message);
      else if (decision.reply) write(process.stdout, decision.reply);
    })
    .on("close", () => child.stdin!.end());
  createInterface({ input: child.stdout! }).on("line", (line) => {
    const message = parse(line);
    if (message && !Array.isArray(message)) write(process.stdout, keeper.fromServer(message));
  });
  child.stdin!.on("error", () => {});
  child.on("error", (e) => {
    console.error(`mcp-tool-lock: ${e.message}`);
    process.exit(1);
  });
  child.on("exit", (code) => process.exit(code ?? 1));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => stop(child));
}

async function main(): Promise<number | null> {
  const split = process.argv.indexOf("--");
  const own = process.argv.slice(2, split < 0 ? undefined : split);
  const command = split < 0 ? [] : process.argv.slice(split + 1);
  const { values, positionals } = parseArgs({
    args: own,
    allowPositionals: true,
    options: { lock: { type: "string", default: "mcp-tools.lock.json" }, name: { type: "string" } },
  });
  const action = positionals[0];
  if (!action || !["lock", "check", "run"].includes(action) || !command.length) {
    console.error(HELP);
    return 2;
  }
  const file = values.lock;
  const name = values.name ?? command.join(" ");
  const lock = read(file);
  const approved = lock.servers[name]?.tools;

  if (action === "lock") {
    const tools = (await listTools(command)).map(essence).sort((a, b) => (a.name < b.name ? -1 : 1));
    const issues = approved ? compare(approved, tools) : tools.flatMap(scan);
    print(issues);
    lock.servers[name] = { tools };
    writeFileSync(file, `${JSON.stringify(lock, null, 2)}\n`);
    console.log(`Approved ${tools.length} tools in ${file}. Read them before you commit it.`);
    return 0;
  }
  if (!approved) {
    console.error(`${name} is not in ${file}. Run "mcp-tool-lock lock" first.`);
    return 2;
  }
  if (action === "run") {
    guard(command, approved);
    return null;
  }
  const issues = compare(approved, await listTools(command));
  print(issues);
  console.log(issues.length ? `${issues.length} changes since you approved it.` : "Nothing changed.");
  return issues.length ? 1 : 0;
}

main().then(
  (code) => {
    if (code !== null) process.exitCode = code;
  },
  (e: unknown) => {
    console.error(`mcp-tool-lock: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 2;
  },
);
