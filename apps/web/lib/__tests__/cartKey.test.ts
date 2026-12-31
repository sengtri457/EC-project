import { describe, expect, it } from "vitest";
import { getCartLineKey } from "../cartKey";

describe("getCartLineKey", () => {
  it("separates identical products with different sizes", () => {
    expect(getCartLineKey(1, "M")).not.toBe(getCartLineKey(1, "L"));
    expect(getCartLineKey(1, "M")).toBe("1::M");
  });

  it("normalizes missing or blank size for one-size items", () => {
    expect(getCartLineKey(12, undefined)).toBe("12::ONE_SIZE");
    expect(getCartLineKey(12, "")).toBe("12::ONE_SIZE");
    expect(getCartLineKey(12, "   ")).toBe("12::ONE_SIZE");
  });

  it("normalizes size casing consistently", () => {
    expect(getCartLineKey(1, "m")).toBe(getCartLineKey(1, "M"));
    expect(getCartLineKey(1, "  xl ")).toBe("1::XL");
  });
});
