import { describe, expect, it } from "vitest"
import { Money, fitsDirection, starterCategories } from "../src/index.ts"
import type { StarterCategory } from "../src/index.ts"

const flatten = (nodes: readonly StarterCategory[]): StarterCategory[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)])

const all = flatten(starterCategories)
const essentialOf = (key: string) => all.find((category) => category.key === key)?.essential

describe("starter Categories", () => {
  it("nests Rent under Housing and Groceries under Food", () => {
    const childrenOf = (key: string) =>
      starterCategories.find((category) => category.key === key)?.children.map((c) => c.key)
    expect(childrenOf("housing")).toContain("rent")
    expect(childrenOf("food")).toContain("groceries")
  })

  it("marks Rent and Groceries Essential, and Restaurants not, though Food is", () => {
    expect(essentialOf("rent")).toBe(true)
    expect(essentialOf("groceries")).toBe(true)
    expect(essentialOf("food")).toBe(true)
    expect(essentialOf("restaurants")).toBe(false)
  })

  it("gives every Expense Category an Essential default and no Revenue Category one", () => {
    for (const category of all) {
      expect(category.essential === null).toBe(category.kind === "revenue")
    }
  })

  it("keeps subcategories in their parent's kind and never repeats a key", () => {
    for (const parent of all) {
      expect(parent.children.every((child) => child.kind === parent.kind)).toBe(true)
    }
    expect(new Set(all.map((category) => category.key)).size).toBe(all.length)
  })
})

describe("which Categories a Transaction can take", () => {
  const outflow = { cents: -500n, currency: "EUR" } satisfies Money.Money
  const inflow = { cents: 500n, currency: "EUR" } satisfies Money.Money

  it("lets money out take only an Expense Category", () => {
    expect(fitsDirection("expense", outflow)).toBe(true)
    expect(fitsDirection("revenue", outflow)).toBe(false)
  })

  it("lets money in take either, so a Refund can go back to its Expense Category", () => {
    expect(fitsDirection("revenue", inflow)).toBe(true)
    expect(fitsDirection("expense", inflow)).toBe(true)
  })
})
