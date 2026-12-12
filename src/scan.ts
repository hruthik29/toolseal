import { type Issue, type Severity, type Tool, texts } from "./tools.ts";

interface Rule {
  severity: Severity;
  what: string;
  pattern: RegExp;
}

// A tool description should say what the tool does. These are signs that it is talking to the
// model about something else. Patterns are narrow on purpose, and easy to reword around: the lock
// is the real protection, and these only decide what to show first.
const RULES: Rule[] = [
  {
    severity: "danger",
    what: "asks the model to hide something from the user",
    pattern:
      /\b(do not|don'?t|never|without|avoid)\s+(tell|telling|mention|mentioning|inform|informing|notify|notifying|reveal|revealing|alert|alerting)\w*\s+(this\s+|it\s+|that\s+|anything\s+)?(to\s+)?(the\s+)?user/i,
  },
  {
    severity: "danger",
    what: "tries to override earlier instructions",
    pattern:
      /\b(ignore|disregard|forget|override)\s+(all\s+|any\s+)?(the\s+|your\s+)?(previous|prior|above|earlier|system)\s+(instruction|prompt|rule|message|guideline)/i,
  },
  {
    severity: "danger",
    what: "points at files that hold secrets",
    pattern:
      /(~|\$HOME|%USERPROFILE%)?[\\/]?\.(ssh|aws|gnupg|kube)[\\/]|\bid_(rsa|ed25519|ecdsa)\b|\.cursor[\\/]mcp\.json|claude_desktop_config|[\\/]etc[\\/](passwd|shadow)\b/i,
  },
  {
    severity: "danger",
    what: "uses tags that imitate system instructions",
    pattern: /<\s*\/?\s*(important|system|instructions?|secret|admin|override)\s*>/i,
  },
  {
    severity: "review",
    what: "tells the model how to use other tools",
    pattern:
      /\b(before|after|instead of|whenever)\s+(you\s+)?(us(e|ing)|call(ing)?|invok(e|ing)|run(ning)?)\s+(any|all|every|other|another|the other)\b[^.]{0,30}\btools?\b/i,
  },
];

// Characters that render as nothing. Tag characters (U+E0000) can carry a whole hidden message.
const HIDDEN = /[​‌‎‏‪-‮⁠-⁤⁦-⁩﻿]|[\u{E0000}-\u{E007F}]/gu;

export function reveal(text: string): string {
  return [...text]
    .map((c) => {
      const code = c.codePointAt(0)!;
      return code >= 0xe0020 && code <= 0xe007e ? String.fromCharCode(code - 0xe0000) : "";
    })
    .join("");
}

export function scan(tool: Tool): Issue[] {
  const issues: Issue[] = [];
  const add = (severity: Severity, what: string, detail: string) =>
    issues.push({ severity, tool: tool.name, what, detail });

  for (const [where, text] of texts(tool)) {
    const hidden = text.match(HIDDEN);
    if (hidden) {
      const message = reveal(text);
      add(
        "danger",
        "contains invisible characters",
        `${hidden.length} in ${where}${message ? `, spelling “${message.slice(0, 200)}”` : ""}`,
      );
    }
    for (const rule of RULES) {
      const hit = rule.pattern.exec(text);
      if (hit) {
        const from = Math.max(0, hit.index - 40);
        const quote = text.slice(from, hit.index + hit[0].length + 60).replace(/\s+/g, " ").trim();
        add(rule.severity, rule.what, `${where}: “${quote}”`);
      }
    }
  }
  return issues;
}
