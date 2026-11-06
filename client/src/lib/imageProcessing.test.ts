import { describe, it, expect } from "vitest";
import { preparePhoto } from "./imageProcessing";

describe("preparePhoto's guard rails", () => {
  it("refuses things that aren't photos", async () => {
    await expect(preparePhoto(new File(["%PDF"], "form.pdf", { type: "application/pdf" }))).rejects.toThrow(/Choose a photo/);
    await expect(preparePhoto(new File(["x"], "notes.txt", { type: "text/plain" }))).rejects.toThrow(/Choose a photo/);
  });
  it("refuses a very large file before reading it", async () => {
    const big = new File(["x"], "huge.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 30 * 1024 * 1024 });
    await expect(preparePhoto(big)).rejects.toThrow(/over 25 MB/);
  });
  it("says so plainly when the file can't be read as a picture", async () => {
    // (jsdom has no image decoder, which is the same situation as a corrupt file)
    await expect(preparePhoto(new File(["not an image"], "broken.jpg", { type: "image/jpeg" }))).rejects.toThrow(/couldn't be read as a photo/);
  });
});
