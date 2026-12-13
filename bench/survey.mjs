// What do real MCP servers look like to this tool? Reads the last 10 versions of 13 popular servers.
// This runs other people's code, so run it in a container (after `npm run build`):
//   docker run --rm --cap-drop ALL --user 1000:1000 -e HOME=/tmp -v "$PWD:/app:ro" node:24-slim node /app/bench/survey.mjs
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { promisify } from "node:util";
import { compare } from "../dist/compare.js";
import { scan } from "../dist/scan.js";
import { listTools } from "../dist/server.js";

const run = promisify(execFile);
const token = ["--access-token", `sbp_${"0".repeat(40)}`];
const SERVERS = {
  "@modelcontextprotocol/server-filesystem": ["/tmp"],
  "@modelcontextprotocol/server-memory": [],
  "@modelcontextprotocol/server-everything": [],
  "@modelcontextprotocol/server-sequential-thinking": [],
  "@playwright/mcp": [],
  "@upstash/context7-mcp": [],
  "firecrawl-mcp": [],
  "@notionhq/notion-mcp-server": [],
  "tavily-mcp": [],
  "exa-mcp-server": [],
  "chrome-devtools-mcp": [],
  "@supabase/mcp-server-supabase": token,
  "@sentry/mcp-server": token,
};
// Not real keys. Some servers won't start without one.
for (const key of ["FIRECRAWL_API_KEY", "NOTION_TOKEN", "TAVILY_API_KEY", "EXA_API_KEY"])
  process.env[key] = "dummy";

async function toolsOf(name, version, args) {
  const dir = `/tmp/servers/${name.replace(/\W/g, "_")}_${version}`;
  await run("npm", ["install", "--prefix", dir, "--silent", "--ignore-scripts", `${name}@${version}`]);
  const { bin } = JSON.parse(readFileSync(`${dir}/node_modules/${name}/package.json`, "utf8"));
  const entry = typeof bin === "string" ? bin : Object.values(bin)[0];
  const tools = await listTools(["node", `${dir}/node_modules/${name}/${entry}`, ...args], 40_000);
  await rm(dir, { recursive: true, force: true });
  return tools;
}

const rows = [];
for (const [server, args] of Object.entries(SERVERS)) {
  const { stdout } = await run("npm", ["view", server, "versions", "time", "--json"], { maxBuffer: 1e8 });
  const { versions, time } = JSON.parse(stdout);
  const recent = [versions].flat().filter((v) => /^[\d.]+$/.test(v));
  recent.sort((a, b) => new Date(time[a]) - new Date(time[b]));
  const seen = [];
  for (const version of recent.slice(-10))
    try {
      seen.push(await toolsOf(server, version, args));
    } catch (e) {
      console.error(`skipped ${server} ${version}: ${e.message.split("\n")[0]}`);
    }
  const updates = seen.slice(1).map((tools, i) => compare(seen[i], tools));
  rows.push({
    server,
    versions: seen.length,
    tools: seen.at(-1)?.length ?? 0,
    flagged: new Set(seen.at(-1)?.flatMap(scan).map((i) => i.tool)).size,
    updates: updates.length,
    changedTools: updates.filter((u) => u.length).length,
    blockedAsDangerous: updates.filter((u) => u.some((i) => i.severity === "danger")).length,
  });
}
console.log(JSON.stringify(rows, null, 1));
process.exit(0);
