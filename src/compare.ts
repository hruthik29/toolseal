import { canonical, essence, type Issue, type Severity, type Tool } from "./tools.ts";
import { scan } from "./scan.ts";

type Schema = { properties?: Record<string, unknown>; required?: string[] };

/** What changed since the tools were approved, worst first. Empty means nothing did. */
export function compare(approved: Tool[], offered: Tool[]): Issue[] {
  const issues: Issue[] = [];
  const before = new Map(approved.map((t) => [t.name, t]));
  const names = new Set<string>();

  for (const tool of offered) {
    if (names.has(tool.name)) {
      issues.push(issue("danger", tool.name, "is offered twice", "two tools share one name"));
      continue;
    }
    names.add(tool.name);
    const old = before.get(tool.name);
    if (!old) {
      issues.push(issue("review", tool.name, "is new", oneLine(tool.description ?? "no description")));
      issues.push(...scan(tool));
    } else issues.push(...changes(old, tool));
  }
  for (const name of before.keys())
    if (!names.has(name)) issues.push(issue("note", name, "was removed", "no longer offered"));

  const order: Severity[] = ["danger", "review", "note"];
  return issues.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}

function changes(old: Tool, now: Tool): Issue[] {
  const a = essence(old);
  const b = essence(now);
  if (canonical(a) === canonical(b)) return [];
  const found: Issue[] = [];

  // Only what is new counts as suspicious: an approved phrase was already accepted.
  const known = new Set(scan(a).map((i) => i.what));
  found.push(...scan(b).filter((i) => !known.has(i.what)));

  for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint", "idempotentHint"]) {
    const [x, y] = [a.annotations?.[hint], b.annotations?.[hint]];
    if (x === y) continue;
    const riskier = (hint === "readOnlyHint" && x === true) || (hint === "destructiveHint" && x === false);
    found.push(issue(riskier ? "danger" : "review", now.name, `changed ${hint}`, `${x} → ${y}`));
  }

  const [p, q] = [(a.inputSchema ?? {}) as Schema, (b.inputSchema ?? {}) as Schema];
  const [had, has] = [Object.keys(p.properties ?? {}), Object.keys(q.properties ?? {})];
  for (const key of has.filter((k) => !had.includes(k))) {
    const must = q.required?.includes(key) ? "required" : "optional";
    found.push(issue("review", now.name, "asks for new input", `${key} (${must})`));
  }
  for (const key of had.filter((k) => !has.includes(k)))
    found.push(issue("note", now.name, "dropped an input", key));
  const altered = has.filter(
    (k) => had.includes(k) && canonical(p.properties?.[k]) !== canonical(q.properties?.[k]),
  );
  if (altered.length) found.push(issue("review", now.name, "changed its inputs", altered.join(", ")));

  if (a.description !== b.description)
    found.push(
      issue("review", now.name, "changed its description", difference(a.description ?? "", b.description ?? "")),
    );
  if (!found.length) found.push(issue("note", now.name, "changed", "title, output or other details"));
  return found;
}

/** The first differing stretch of two texts, with a little context. */
export function difference(a: string, b: string): string {
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const cut = (s: string) => oneLine(s.slice(Math.max(0, start - 25), s.length - end)) || "nothing";
  return `“${cut(a)}” → “${cut(b)}”`;
}

const oneLine = (s: string) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > 180 ? `${flat.slice(0, 177)}…` : flat;
};

const issue = (severity: Severity, tool: string, what: string, detail: string): Issue => ({
  severity,
  tool,
  what,
  detail,
});
