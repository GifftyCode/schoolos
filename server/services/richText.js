// Light formatting for news and page text, turned into safe HTML. Everything is escaped first, then a small set of
// patterns is switched back on, so there is no way for an editor (or an attacker who got hold of one) to inject markup.
//   blank line = new paragraph · "- item" lines = bullet list · **bold** · *italic* · [text](https://link)

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function inline(text) {
  return esc(text)
    .replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)"'<>]{1,300})\)/g, (_, label, url) => `<a href="${url}" rel="noopener noreferrer" target="_blank">${label}</a>`)
    .replace(/\*\*([^*\n]{1,200})\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]{1,200})\*(?!\*)/g, "$1<em>$2</em>");
}

export function renderRichText(text = "") {
  return String(text).replace(/\r\n/g, "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block) => {
    const lines = block.split("\n");
    if (lines.every((l) => /^\s*[-•]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-•]\s+/, ""))}</li>`).join("")}</ul>`;
    return `<p>${lines.map(inline).join("<br>")}</p>`;
  }).join("\n");
}

/** Plain text with the formatting marks removed, for meta descriptions and structured data. */
export const plainText = (text = "", max = 160) => {
  const t = String(text).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_]/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`; // end on a whole word
};

export function slugify(title) {
  return String(title).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "post";
}
