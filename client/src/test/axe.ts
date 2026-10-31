import axe from "axe-core";

/** Runs axe on a DOM node and returns readable violations (empty = pass). */
export async function violations(node: Element = document.body): Promise<string[]> {
  const results = await axe.run(node, {
    // jsdom has no layout engine, so contrast can't be measured here;
    // tokens are checked numerically in tokens.test.ts instead.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map(
    (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`
  );
}
