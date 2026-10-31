import { describe, it, expect } from "vitest";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

// Server-side authorisation is the real security boundary — hiding a button
// in the UI is not. These guard the rules that matter most.
describe("role-based access", () => {
  const forbiddenFor = [ROLES.PARENT, ROLES.STUDENT, ROLES.TEACHER, ROLES.ACCOUNTANT];

  it.each(forbiddenFor)("%s cannot list staff", async (role) => {
    const { token } = await loginAs(await createUser(role));
    expect((await api().get("/api/staff").set(bearer(token))).status).toBe(403);
  });

  it.each([ROLES.PARENT, ROLES.STUDENT, ROLES.TEACHER])("%s cannot change school settings", async (role) => {
    const { token } = await loginAs(await createUser(role));
    const res = await api().patch("/api/settings").set(bearer(token)).send({ schoolName: "Hacked" });
    expect([403, 404]).toContain(res.status);
  });

  it("anonymous requests to data routes are rejected", async () => {
    for (const path of ["/api/students", "/api/staff", "/api/finance/invoices", "/api/classes", "/api/admissions"]) {
      expect((await api().get(path)).status, path).toBe(401);
    }
  });

  it("a parent cannot record a payment", async () => {
    const { token } = await loginAs(await createUser(ROLES.PARENT));
    const res = await api()
      .post("/api/finance/invoices/000000000000000000000000/payments")
      .set(bearer(token))
      .send({ amount: 1000, method: "cash" });
    expect(res.status).toBe(403);
  });

  it("an admin can create a staff member", async () => {
    const { token } = await loginAs(await createUser(ROLES.ADMIN));
    const res = await api()
      .post("/api/staff")
      .set(bearer(token))
      .send({
        firstName: "Tunde", lastName: "Ade", email: "tunde@school.ng", role: ROLES.TEACHER,
        department: "Science", jobTitle: "Physics Teacher", employmentType: "full_time",
      });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.staff.user.email).toBe("tunde@school.ng");
  });
});
