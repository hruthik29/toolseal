# mcp-tool-lock

[![ci](https://github.com/hruthik29/mcp-tool-lock/actions/workflows/ci.yml/badge.svg)](https://github.com/hruthik29/mcp-tool-lock/actions/workflows/ci.yml)

Locks the MCP tools you approved, and blocks any that change afterwards.

An AI agent reads a tool's description as instructions. You approve the tool once, but its server
can rewrite that description at any time, and most people would never know. This tool keeps a
lock file of what you approved, and stands between the agent and the server to enforce it.

**[Tamper with a tool in your browser](https://hruthik29.github.io/mcp-tool-lock/)**

![A changed tool, with the reasons it was blocked](docs/screenshot.png)

## At a glance

| | |
|---|---|
| **Problem** | A tool you approved can be given new instructions later, and the agent will follow them |
| **Approach** | Commit what you approved, and sit between agent and server to block anything else |
| **Built with** | TypeScript, with no runtime dependencies; speaks MCP over stdio |
| **Tested on** | 129 versions of 13 popular MCP servers |

## Use it

Needs Node.js 22 or later. Approve a server's tools, then read and commit `mcp-tools.lock.json`:

```sh
npx github:hruthik29/mcp-tool-lock lock --name docs -- npx -y some-mcp-server
```

Run the server through it in your agent's settings:

```json
{
  "mcpServers": {
    "docs": {
      "command": "npx",
      "args": ["github:hruthik29/mcp-tool-lock", "run", "--lock", "/path/to/mcp-tools.lock.json",
               "--name", "docs", "--", "npx", "-y", "some-mcp-server"]
    }
  }
}
```

Or check for changes in CI. This exits with 1 if anything changed:

```sh
npx github:hruthik29/mcp-tool-lock check --name docs -- npx -y some-mcp-server
```

## What happens to a changed tool

`run` removes it from the tool list and refuses calls to it. That also covers a server that behaves
at first and changes later in the session, which a test does on purpose. Unapproved tools are
treated the same way, and the server never sees the call.

`lock` and `check` explain each change, worst first:

| Level | Examples |
|---|---|
| **Danger** | Invisible characters (decoded for you), "do not tell the user", paths to keys, a tool that stops being read-only, two tools with one name |
| **Review** | A new tool, a rewritten description, new or changed inputs |
| **Note** | A tool or input that was removed |

These two descriptions look the same. The second hides a message in invisible characters:

<img src="docs/invisible-text.png" width="680" alt="Two descriptions that look the same, with the hidden message decoded">

An ordinary edit is held back too, but marked only for review:

<img src="docs/honest-edit.png" width="680" alt="An ordinary edit, blocked for review without a danger label">

## What real servers look like

I ran the last 10 versions of 13 popular MCP servers (129 versions, up to 11 December 2026), in a
container with no real keys.

| Question | Result |
|---|---|
| How often do updates change a tool you already approved, or add or remove one? | **64 of 116 updates** |
| How often do the phrase rules raise a false alarm? | **0 of 293 tools** |
| How many updates did it rank as dangerous? | 1, where a tool stopped claiming to be read-only |

So tools change under you all the time, nearly always harmlessly. Each server is in
[`results/survey.json`](results/survey.json), and [`bench/survey.mjs`](bench/survey.mjs) runs it.

## Design choices

- **The lock holds full definitions, not hashes.** Changes show up as a readable diff in review.
- **Any change blocks, not only suspicious ones.** The phrase rules decide what to show first. They
  are easy to reword around, so nothing depends on them.
- **No runtime dependencies.** A tool that guards your supply chain should not add to it.
- **Only what the model sees counts**: name, title, description, schemas and annotations. Key order
  and icons can change freely.

## Limits

- It cannot tell you whether to trust a tool. Approve a bad one and it stays approved.
- It checks what a tool says, not what its code does. Pin the server's version as well.
- It does not inspect tool results, prompts or resources, which can also carry instructions.
- It supports servers that run as a local command (stdio), not remote HTTP servers.
- The survey covers well-known servers. It shows few false alarms, not how many attacks get caught.

## Where things are

| Path | What it does |
|---|---|
| [`src/guard.ts`](src/guard.ts) | Sits between agent and server, and filters |
| [`src/compare.ts`](src/compare.ts) | Works out what changed |
| [`src/scan.ts`](src/scan.ts) | The phrase and invisible-character rules |
| [`src/server.ts`](src/server.ts) | Starts a server and lists its tools |
| [`src/cli.ts`](src/cli.ts) | The `lock`, `check` and `run` commands |
| [`bench/survey.mjs`](bench/survey.mjs) | The survey of real servers |
| [`site/`](site/) | The browser demo |

## Development

```sh
npm ci
npm run check && npm test
```
