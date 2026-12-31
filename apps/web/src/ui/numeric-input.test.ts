import { describe, expect, it } from "vitest"
import { keepDecimal, keepDigits } from "./numeric-input.ts"

describe("keepDigits", () => {
  it("keeps only digits, up to the length", () => {
    expect(keepDigits("1a2-3.45", 3)).toBe("123")
    expect(keepDigits("abc", 3)).toBe("")
  })
})

describe("keepDecimal", () => {
  it("keeps one separator and two decimals", () => {
    expect(keepDecimal("7,5", 3)).toBe("7,5")
    expect(keepDecimal("-1e2.3,4567€", 6)).toBe("12.34")
  })

  it("limits the whole part, and lets a separator be typed before the decimals", () => {
    expect(keepDecimal("12345", 3)).toBe("123")
    expect(keepDecimal("8,", 3)).toBe("8,")
  })
})
