/** What an MCP server tells the model about one tool. Everything here can steer the model. */
export interface Tool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  annotations?: Record<string, unknown>;
}

export type Severity = "danger" | "review" | "note";

export interface Issue {
  severity: Severity;
  tool: string;
  what: string;
  detail: string;
}

/** The parts of a definition a model sees. Anything else, such as icons, may change freely. */
export function essence(tool: Tool): Tool {
  const { name, title, description, inputSchema, outputSchema, annotations } = tool;
  return JSON.parse(
    JSON.stringify({ name, title, description, inputSchema, outputSchema, annotations }),
  ) as Tool;
}

/** JSON with sorted keys, so reordering a definition is not a change. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

export function same(a: Tool, b: Tool): boolean {
  return canonical(essence(a)) === canonical(essence(b));
}

/** Every piece of text in a definition, with where it was found. */
export function texts(tool: Tool): [where: string, text: string][] {
  const found: [string, string][] = [];
  const walk = (value: unknown, where: string): void => {
    if (typeof value === "string") found.push([where, value]);
    else if (value !== null && typeof value === "object")
      for (const [key, inner] of Object.entries(value)) {
        if (!Array.isArray(value)) found.push([`${where} key`, key]);
        walk(inner, where ? `${where}.${key}` : key);
      }
  };
  const { name, ...rest } = essence(tool);
  found.push(["name", name]);
  walk(rest, "");
  return found;
}
