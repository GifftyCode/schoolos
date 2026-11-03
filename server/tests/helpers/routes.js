import app from "../../app.js";

/** Every route the API exposes, read from Express itself so a new route can never be forgotten. */
export function listRoutes() {
  const out = [];
  const mountPath = (layer) =>
    layer.regexp.source.replace("^\\/", "/").replace("\\/?(?=\\/|$)", "").replace(/\\\//g, "/").replace(/\/$/, "");
  const walk = (stack, prefix) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) out.push({ method: method.toUpperCase(), path: prefix + (layer.route.path === "/" ? "" : layer.route.path) || "/" });
      } else if (layer.name === "router" && layer.handle?.stack) {
        walk(layer.handle.stack, prefix + mountPath(layer));
      }
    }
  };
  walk(app._router.stack, "");
  return out;
}

export const fill = (path) => path.replace(/:[A-Za-z]+/g, "000000000000000000000000");
