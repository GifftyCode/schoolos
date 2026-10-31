import request from "supertest";
import app from "../../app.js";
import User from "../../models/User.js";
import { ROLES } from "../../utils/roles.js";

export const PASSWORD = "Str0ng-Pass-123";
export const api = () => request(app);

let n = 0;
export async function createUser(role = ROLES.PARENT, overrides = {}) {
  n += 1;
  return User.create({
    firstName: "Test",
    lastName: role,
    email: `${role}${n}@example.com`,
    password: PASSWORD,
    role,
    isEmailVerified: true,
    ...overrides,
  });
}

export async function loginAs(user) {
  const res = await api().post("/api/auth/login").send({ email: user.email, password: PASSWORD });
  return { token: res.body.data?.accessToken, cookie: res.headers["set-cookie"], res };
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
