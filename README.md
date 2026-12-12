# toolseal

[![ci](https://github.com/hruthik29/toolseal/actions/workflows/ci.yml/badge.svg)](https://github.com/hruthik29/toolseal/actions/workflows/ci.yml)

Locks the MCP tools you approved, and blocks any that change afterwards.

An AI agent reads a tool's description as instructions. You approve the tool once, but its server
can rewrite that description at any time, and most people would never know. toolseal keeps a
lock file of what you approved, and stands between the agent and the server to enforce it.

**[Tamper with a tool in your browser](https://hruthik29.github.io/toolseal/)**

![A changed tool, with the reasons it was blocked](docs/screenshot.png)

## Use it

Needs Node.js 22 or later. Approve a server's tools, then read and commit `toolseal.lock.json`:

```sh
npx github:hruthik29/toolseal lock --name docs -- npx -y some-mcp-server
```

Run the server through toolseal in your agent's settings:

```json
{
  "mcpServers": {
    "docs": {
      "command": "npx",
      "args": ["github:hruthik29/toolseal", "run", "--lock", "/path/to/toolseal.lock.json",
               "--name", "docs", "--", "npx", "-y", "some-mcp-server"]
    }
  }
}
```

Or check for changes in CI. This exits with 1 if anything changed:

```sh
npx github:hruthik29/toolseal check --name docs -- npx -y some-mcp-server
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
- It has been tested against purpose-built servers. I have not yet measured how often the phrase
  rules raise false alarms on popular ones.

## Development

```sh
npm ci
npm run check && npm test
```
