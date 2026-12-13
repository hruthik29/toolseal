import type { Message } from "./server.ts";
import { same, type Tool } from "./tools.ts";

/**
 * Sits between a client and a server, and only lets approved tools through. A tool that is new,
 * or whose definition is not exactly the approved one, is removed from lists and cannot be called.
 */
export class Guard {
  readonly #approved: Map<string, Tool>;
  readonly #lists = new Set<string>();
  readonly #blocked = new Set<string>();
  readonly #warn: (text: string) => void;

  constructor(approved: Tool[], warn: (text: string) => void) {
    this.#approved = new Map(approved.map((t) => [t.name, t]));
    this.#warn = warn;
  }

  /** A message from the client: pass it on, or answer it here. */
  fromClient(message: Message): { forward: true } | { forward: false; reply: Message | null } {
    if (message.method === "tools/list" && message.id != null) this.#lists.add(key(message.id));
    if (message.method === "tools/call") {
      const name = String(message.params?.name);
      if (!this.#approved.has(name) || this.#blocked.has(name)) {
        this.#warn(`refused a call to ${name}`);
        const error = { code: -32602, message: `mcp-tool-lock: ${name} is not an approved tool` };
        // A notification has no id and gets no answer.
        const reply = message.id == null ? null : { jsonrpc: "2.0", id: message.id, error };
        return { forward: false, reply };
      }
    }
    return { forward: true };
  }

  /** A message from the server, with unapproved tools taken out of any list. */
  fromServer(message: Message): Message {
    if (message.method || message.id == null || !this.#lists.delete(key(message.id))) return message;
    const offered = message.result?.tools;
    if (!Array.isArray(offered)) return message;
    const seen = new Set<string>();
    const tools = (offered as Tool[]).filter((tool) => {
      const approved = this.#approved.get(tool.name);
      const fine = approved !== undefined && same(approved, tool) && !seen.has(tool.name);
      seen.add(tool.name);
      if (fine) this.#blocked.delete(tool.name);
      else {
        this.#blocked.add(tool.name);
        this.#warn(`hid ${tool.name}: ${approved ? "it changed since you approved it" : "not approved"}`);
      }
      return fine;
    });
    return { ...message, result: { ...message.result, tools } };
  }
}

const key = (id: string | number) => `${typeof id}:${id}`;
