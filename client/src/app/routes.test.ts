import { describe, it, expect } from "vitest";
import { APP_ROUTES, getNavForRole, toPath } from "./routes";
import { ROLES, type Role } from "@/utils/roles";

const ALL = Object.values(ROLES) as Role[];

describe("route registry", () => {
  it("has unique paths", () => {
    const paths = APP_ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("every route is either a built page or an honest coming-soon (never neither)", () => {
    for (const r of APP_ROUTES.filter((r) => r.path)) {
      expect(Boolean(r.page) !== Boolean(r.comingSoon), r.path).toBe(true);
    }
  });

  it.each(ALL)("%s has a dashboard and at least one nav item", (role) => {
    const nav = getNavForRole(role);
    expect(nav[0]?.items[0]?.to).toBe("/dashboard");
    expect(nav.flatMap((s) => s.items).length).toBeGreaterThan(0);
  });

  it.each(ALL)("%s never sees a dead or forbidden link", (role) => {
    for (const { items } of getNavForRole(role)) {
      for (const item of items) {
        const route = APP_ROUTES.find((r) => toPath(r) === item.to);
        expect(route, `${role} -> ${item.to} has no route`).toBeDefined();
        if (route!.roles) {
          expect(route!.roles.includes(role), `${role} is linked to ${item.to} but cannot open it`).toBe(true);
        }
      }
    }
  });

  it("does not show admin-only areas to teachers, parents or students", () => {
    for (const role of [ROLES.TEACHER, ROLES.PARENT, ROLES.STUDENT]) {
      const links = getNavForRole(role).flatMap((s) => s.items.map((i) => i.to));
      expect(links).not.toContain("/dashboard/settings");
      expect(links).not.toContain("/dashboard/staff");
    }
  });

  it("no nav label is duplicated within a role", () => {
    for (const role of ALL) {
      const labels = getNavForRole(role).flatMap((s) => s.items.map((i) => i.label));
      expect(new Set(labels).size, role).toBe(labels.length);
    }
  });
});
