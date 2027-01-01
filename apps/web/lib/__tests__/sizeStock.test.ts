import { describe, expect, it } from "vitest";
import {
  distributeStock,
  findDuplicateSize,
  parseSizeLabels,
  parseStockInput,
} from "../sizeStock";

describe("size stock helpers", () => {
  it("splits total stock the same way the API does", () => {
    expect(distributeStock(7, ["S", "M", "L"])).toEqual({ S: "3", M: "2", L: "2" });
    expect(distributeStock(5, [])).toEqual({});
  });

  it("flags sizes that differ only by letter case", () => {
    expect(findDuplicateSize(parseSizeLabels("S, M, m"))).toBe("m");
    expect(findDuplicateSize(parseSizeLabels("S, M, L"))).toBeNull();
  });

  it("rejects blank, negative, and fractional stock instead of coercing to 0", () => {
    for (const value of ["", " ", "-1", "1.5", "abc"]) {
      expect(parseStockInput(value)).toBeNull();
    }
    expect(parseStockInput("0")).toBe(0);
  });
});
