// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Raw palette classes (bg-navy-900, text-red-600 …) don't adapt to dark mode.
// Everything outside the intentionally-dark chrome must use semantic tokens
// (bg-surface, text-fg, border-line, text-danger …).
const SRC = fileURLToPath(new URL("..", import.meta.url));
const ALLOWED = [
  "components/layout/Sidebar.tsx",
  "components/layout/SidebarNav.tsx",
  "components/layout/MobileNav.tsx",
  "layouts/AuthLayout.tsx",
];
const RAW = /\b(?:hover:|focus:|disabled:|placeholder:|group-hover:)?(?:bg|text|border|ring|divide|from|to|fill|stroke)-(?:navy|ivory|champagne|charcoal|red|emerald|amber|blue|green|yellow|gray|slate|zinc|neutral|orange|rose|sky|indigo|purple)(?:-\d+)?\b/g;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("design token usage", () => {
  const files = walk(SRC)
    .filter((f) => /\.(tsx|jsx)$/.test(f) && !f.endsWith(".test.tsx"))
    .map((f) => f.slice(SRC.length).replace(/\\/g, "/"))
    .filter((f) => !ALLOWED.includes(f));

  it("scans a meaningful number of files", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it("uses semantic tokens, not raw palette classes", () => {
    const offenders = files.flatMap((f) => {
      const hits = readFileSync(join(SRC, f), "utf8").match(RAW);
      return hits ? [`${f}: ${[...new Set(hits)].join(", ")}`] : [];
    });
    expect(offenders).toEqual([]);
  });
});
