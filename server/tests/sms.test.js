import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The Termii driver is exercised with a fake network: no real messages are ever sent.
vi.mock("../config/env.js", () => ({
  env: { SMS_DRIVER: "termii", TERMII_API_KEY: "test-key", TERMII_SENDER_ID: "IvoryHall", NODE_ENV: "test", LOG_LEVEL: "silent" },
  isProd: false,
}));
vi.mock("../config/logger.js", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { sendSms, isSmsConfigured } = await import("../services/sms.js");

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
let fetchMock;
beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe("Termii SMS driver", () => {
  it("posts the message in the format Termii expects", async () => {
    fetchMock.mockResolvedValue(reply(200, { message_id: "m1", message: "Successfully Sent" }));
    const res = await sendSms({ to: "2348031234567", message: "Ada was marked absent today." });
    expect(res).toEqual({ status: "sent" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.ng.termii.com/api/sms/send");
    expect(JSON.parse(init.body)).toEqual({
      api_key: "test-key", to: "2348031234567", from: "IvoryHall", sms: "Ada was marked absent today.", type: "plain", channel: "generic",
    });
    expect(init.method).toBe("POST");
    expect(init.signal).toBeDefined(); // a timeout is always set
  });

  it("reports the gateway's reason, and does not retry a rejected number or bad key", async () => {
    fetchMock.mockResolvedValue(reply(400, { message: "Invalid phone number" }));
    expect(await sendSms({ to: "1", message: "x" })).toEqual({ status: "failed", error: "Invalid phone number", retry: false });
    fetchMock.mockResolvedValue(reply(401, { message: "Invalid API key" }));
    expect((await sendSms({ to: "2348031234567", message: "x" })).retry).toBe(false);
  });

  it("does retry server errors and rate limits", async () => {
    fetchMock.mockResolvedValue(reply(503, {}));
    expect(await sendSms({ to: "2348031234567", message: "x" })).toMatchObject({ status: "failed", error: "Termii returned 503", retry: true });
    fetchMock.mockResolvedValue(reply(429, { message: "Too many requests" }));
    expect((await sendSms({ to: "2348031234567", message: "x" })).retry).toBe(true);
  });

  it("treats a network failure or timeout as a retryable failure, never an exception", async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error("The operation timed out"), { name: "TimeoutError" }));
    expect(await sendSms({ to: "2348031234567", message: "x" })).toEqual({ status: "failed", error: "Termii timed out" });
    fetchMock.mockRejectedValue(new Error("getaddrinfo ENOTFOUND"));
    expect(await sendSms({ to: "2348031234567", message: "x" })).toEqual({ status: "failed", error: "getaddrinfo ENOTFOUND" });
  });

  it("copes with a non-JSON error body", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => { throw new Error("not json"); } });
    expect(await sendSms({ to: "2348031234567", message: "x" })).toMatchObject({ status: "failed", retry: true });
  });

  it("is reported as configured", () => {
    expect(isSmsConfigured()).toBe(true);
  });
});
