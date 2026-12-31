import { describe, expect, it } from "vitest"
import { formatDate, formatMonth, formatShortMonth } from "../src/index.ts"

describe("formatDate", () => {
  const date = Temporal.PlainDate.from("2026-10-31")

  it("formats a calendar date the Portuguese way", () => {
    expect(formatDate(date, "pt-PT")).toBe("31/10/2026")
  })

  it("formats a calendar date in English with the month spelled out", () => {
    expect(formatDate(date, "en")).toBe("31 Oct 2026")
  })
})

describe("formatMonth", () => {
  it("names the month and year in the interface language", () => {
    const march = Temporal.PlainYearMonth.from("2026-03")
    expect(formatMonth(march, "en")).toBe("March 2026")
    expect(formatMonth(march, "pt-PT")).toBe("março de 2026")
  })
})

describe("formatShortMonth", () => {
  it("abbreviates the month alone, for a chart axis", () => {
    const march = Temporal.PlainYearMonth.from("2026-03")
    expect(formatShortMonth(march, "en")).toBe("Mar")
    expect(formatShortMonth(march, "pt-PT")).toBe("mar.")
  })
})
