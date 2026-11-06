import { describe, it, expect, afterEach, vi } from "vitest";
import { COUNTRIES, REGION, regionFor } from "../config/region.js";
import { normalizePhone } from "../utils/phone.js";
import { accountNumberHint, isValidAccountNumber } from "../utils/bankAccount.js";
import { sendViaTwilio } from "../services/sms.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { api } from "./helpers/factory.js";

afterEach(() => vi.unstubAllGlobals());

describe("the regional profile", () => {
  it("defaults to Nigeria, and the running deployment says so", () => {
    expect(REGION).toMatchObject({ country: "NG", countryName: "Nigeria", dial: "234", locale: "en-NG", timezone: "Africa/Lagos", known: true });
  });
  it("follows the school's country, writing English the way that country does", () => {
    expect(regionFor({ country: "gb", timezone: "Europe/London" })).toMatchObject({ country: "GB", countryName: "United Kingdom", dial: "44", locale: "en-GB", timezone: "Europe/London" });
    expect(regionFor({ country: "US", timezone: "America/New_York" })).toMatchObject({ locale: "en-US", dial: "1" });
    expect(regionFor({ country: "GH", locale: "en-GB" })).toMatchObject({ country: "GH", locale: "en-GB" }); // a school can choose day-first anywhere
  });
  it("copes with countries it doesn't know and nonsense locales", () => {
    const r = regionFor({ country: "ZZ" });
    expect(r).toMatchObject({ known: false, dial: null });
    expect(regionFor({ country: "NG", locale: "not a locale!!" }).locale).toBe("en-GB");
  });
  it("covers the main places schools like this are", () => {
    for (const c of ["NG", "GH", "KE", "ZA", "UG", "TZ", "GB", "IE", "US", "CA", "AE", "IN", "AU"]) expect(COUNTRIES[c].dial, c).toMatch(/^\d{1,3}$/);
  });
});

describe("phone numbers around the world", () => {
  const cases = [
    ["GH", ["024 412 3456", "233244123456"], ["+233 24 412 3456", "233244123456"], ["244123456", "233244123456"]],
    ["KE", ["0712 345 678", "254712345678"], ["+254 712 345 678", "254712345678"]],
    ["ZA", ["082 123 4567", "27821234567"], ["+27 82 123 4567", "27821234567"]],
    ["GB", ["07911 123456", "447911123456"], ["+44 7911 123456", "447911123456"]],
    ["US", ["(415) 555-2671", "14155552671"], ["+1 415 555 2671", "14155552671"]],
    ["AE", ["050 123 4567", "971501234567"]],
    ["NG", ["0803 123 4567", "2348031234567"], ["+234 803 123 4567", "2348031234567"]],
  ];
  for (const [country, ...pairs] of cases) {
    it(`understands ${COUNTRIES[country].name} numbers as people type them`, () => {
      for (const [typed, expected] of pairs) expect(normalizePhone(typed, country), `${country} ${typed}`).toBe(expected);
    });
  }
  it("accepts international numbers from any country, and rejects what can't be right", () => {
    expect(normalizePhone("+44 7911 123456", "NG")).toBe("447911123456");
    expect(normalizePhone("+1 415 555 2671", "GH")).toBe("14155552671");
    expect(normalizePhone("0803 123 4567", "GH")).toBeNull(); // a Nigerian number isn't a Ghanaian one
    expect(normalizePhone("12345", "KE")).toBeNull();
    expect(normalizePhone("0803 123 4567", "ZZ")).toBeNull(); // unknown country: only +international is trusted
    expect(normalizePhone("+233 12 345 6789", "GH")).toBeNull();
  });
});

describe("bank account numbers", () => {
  it("are strict in Nigeria and flexible elsewhere", () => {
    expect(isValidAccountNumber("0123456789", "NG")).toBe(true);
    expect(isValidAccountNumber("012345678", "NG")).toBe(false);
    expect(isValidAccountNumber("GB29 NWBK 6016 1331 9268 19", "GB")).toBe(true);
    expect(isValidAccountNumber("12345678", "GB")).toBe(true);
    expect(isValidAccountNumber("abc", "GB")).toBe(false);
    expect(isValidAccountNumber("123-456-789", "US")).toBe(true);
    expect(accountNumberHint("NG")).toMatch(/10 digits/);
    expect(accountNumberHint("GB")).toMatch(/IBAN/);
  });
});

describe("GET /api/settings/region", () => {
  it("tells any screen, signed in or not, how the school writes dates, money and phone numbers", async () => {
    const res = await api().get("/api/settings/region");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toContain("max-age=300");
    expect(res.body.data).toEqual({ country: "NG", countryName: "Nigeria", locale: "en-NG", timezone: "Africa/Lagos", dial: "234", currency: "NGN" });
    const settings = await SchoolSettings.getSettings();
    settings.currency = "GHS"; await settings.save();
    expect((await api().get("/api/settings/region")).body.data.currency).toBe("GHS");
  });
  it("reveals nothing private", async () => {
    const text = JSON.stringify((await api().get("/api/settings/region")).body);
    expect(text).not.toMatch(/email|phone|address|bank|secret|token/i);
  });
});

describe("text messages through Twilio", () => {
  const ok = (body = {}) => ({ ok: true, status: 201, json: async () => ({ sid: "SM1", ...body }) });
  const fail = (status, body) => ({ ok: false, status, json: async () => body });

  it("sends the number in international form with the account's credentials", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendViaTwilio({ to: "233244123456", message: "Ada was marked absent." })).toEqual({ status: "sent" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/ACtest0123456789/Messages.json");
    expect(init.headers.authorization).toBe(`Basic ${Buffer.from("ACtest0123456789:twilio-test-token").toString("base64")}`);
    const body = new URLSearchParams(String(init.body));
    expect(Object.fromEntries(body)).toEqual({ To: "+233244123456", From: "+15005550006", Body: "Ada was marked absent." });
  });

  it("retries faults and rate limits but not a bad number or blocked destination", async () => {
    for (const [status, code, retry] of [[500, undefined, true], [429, 20429, true], [400, 21211, false], [401, 20003, false], [403, 21408, false]]) {
      vi.stubGlobal("fetch", vi.fn(async () => fail(status, { message: "nope", code })));
      const r = await sendViaTwilio({ to: "233244123456", message: "x" });
      expect(r.status).toBe("failed");
      expect(r.retry, `${status}/${code}`).toBe(retry);
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw Object.assign(new Error("slow"), { name: "TimeoutError" }); }));
    expect((await sendViaTwilio({ to: "233244123456", message: "x" })).error).toMatch(/timed out/);
  });
});
