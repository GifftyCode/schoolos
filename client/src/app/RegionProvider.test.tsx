import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { RegionProvider } from "./RegionProvider";
import { api } from "@/api/axios";
import { formatCurrency } from "@/lib/format";
import { getRegion, resetRegion } from "@/lib/region";

afterEach(() => { vi.restoreAllMocks(); resetRegion(); localStorage.clear(); });

function Price() { return <p data-testid="p">{formatCurrency(2500)}</p>; }

describe("RegionProvider", () => {
  it("switches the whole screen to the school's region once it's known", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { success: true, data: { country: "GB", countryName: "United Kingdom", locale: "en-GB", timezone: "Europe/London", dial: "44", currency: "GBP" } } });
    render(<RegionProvider><Price /></RegionProvider>);
    expect(screen.getByTestId("p").textContent).toMatch(/₦/); // the built-in profile, instantly
    await waitFor(() => expect(screen.getByTestId("p").textContent).toBe("£2,500"));
    expect(getRegion().country).toBe("GB");
    expect(document.documentElement.lang).toBe("en-GB");
  });

  it("leaves everything alone when the profile hasn't changed", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({ data: { success: true, data: { country: "NG", countryName: "Nigeria", locale: "en-NG", timezone: "Africa/Lagos", dial: "234", currency: "NGN" } } });
    const { container } = render(<RegionProvider><Price /></RegionProvider>);
    const before = container.querySelector("p");
    await waitFor(() => expect(get).toHaveBeenCalledWith("/settings/region"));
    expect(container.querySelector("p")).toBe(before); // not rebuilt
  });

  it("keeps working when the profile can't be loaded (for example offline)", async () => {
    vi.spyOn(api, "get").mockRejectedValue(new Error("Network Error"));
    render(<RegionProvider><Price /></RegionProvider>);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByTestId("p").textContent).toMatch(/₦/);
  });
});
