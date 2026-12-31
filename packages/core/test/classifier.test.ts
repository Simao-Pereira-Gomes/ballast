import { Schema } from "effect"
import { Result } from "effect"
import { describe, expect, it } from "vitest"
import {
  CategoryId,
  Money,
  OwnerId,
  RuleId,
  TransactionId,
  classify,
  decodeRuleDetails,
  proposeRule,
  reclassify,
} from "../src/index.ts"
import type { CategorisationRule, Category, CategoryKind, CategoryReason } from "../src/index.ts"

const owner = Schema.decodeSync(OwnerId)("00000000-0000-4000-8000-000000000001")
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const categoryId = (n: number) => Schema.decodeSync(CategoryId)(uuid(n))

const category = (n: number, kind: CategoryKind): Category => ({
  id: categoryId(n),
  ownerId: owner,
  parentId: null,
  kind,
  starterKey: null,
  name: `Category ${n}`,
  essential: kind === "expense" ? false : null,
})

const groceries = category(1, "expense")
const restaurants = category(2, "expense")
const salary = category(3, "revenue")
const categories = [groceries, restaurants, salary]

const rule = (n: number, pattern: string, to: Category): CategorisationRule => ({
  id: Schema.decodeSync(RuleId)(uuid(100 + n)),
  ownerId: owner,
  pattern,
  categoryId: to.id,
})

const spent = (description: string) => ({ description, amount: Money.eur(-1250n) })
const received = (description: string) => ({ description, amount: Money.eur(1250n) })

describe("classify", () => {
  it("assigns the Category of a Rule whose text the description contains, and says which", () => {
    const continente = rule(1, "CONTINENTE", groceries)

    expect(classify(spent("COMPRA 1234 CONTINENTE MAIA"), [continente], categories)).toEqual({
      categoryId: groceries.id,
      categoryReason: { source: "rule", ruleId: continente.id },
    })
  })

  it("matches without regard to case or spacing, but keeps accents", () => {
    const cafe = rule(1, "  Café   Central ", restaurants)

    expect(classify(spent("COMPRA CAFÉ  CENTRAL"), [cafe], categories).categoryId).toBe(
      restaurants.id,
    )
    expect(classify(spent("COMPRA CAFE CENTRAL"), [cafe], categories).categoryId).toBeNull()
  })

  it("leaves a description no Rule matches uncategorised", () => {
    const rules = [rule(1, "continente", groceries)]

    expect(classify(spent("PINGO DOCE"), rules, categories)).toEqual({
      categoryId: null,
      categoryReason: { source: "none" },
    })
  })

  it("lets the first matching Rule in priority order win", () => {
    const narrow = rule(1, "continente cafetaria", restaurants)
    const broad = rule(2, "continente", groceries)
    const line = spent("CONTINENTE CAFETARIA")

    expect(classify(line, [narrow, broad], categories).categoryReason).toEqual({
      source: "rule",
      ruleId: narrow.id,
    })
    expect(classify(line, [broad, narrow], categories).categoryReason).toEqual({
      source: "rule",
      ruleId: broad.id,
    })
  })

  it("passes over a Rule whose Category doesn't fit the direction", () => {
    const payRule = rule(1, "acme", salary)
    const shopRule = rule(2, "acme", groceries)

    expect(classify(spent("ACME"), [payRule, shopRule], categories).categoryId).toBe(groceries.id)
    expect(classify(received("ACME"), [payRule, shopRule], categories).categoryId).toBe(salary.id)
    // Money back from a merchant is a Refund in its Expense Category.
    expect(classify(received("ACME"), [shopRule], categories).categoryId).toBe(groceries.id)
  })
})

describe("decodeRuleDetails", () => {
  it("trims the text to look for", () => {
    expect(decodeRuleDetails({ pattern: "  continente ", categoryId: groceries.id })).toEqual(
      Result.succeed({ pattern: "continente", categoryId: groceries.id }),
    )
  })

  it.each([
    [{ pattern: "  ", categoryId: groceries.id }, [{ field: "pattern", problem: "required" }]],
    [
      { pattern: "a".repeat(201), categoryId: groceries.id },
      [{ field: "pattern", problem: "too_long" }],
    ],
    [{ pattern: "a", categoryId: "" }, [{ field: "category", problem: "required" }]],
  ])("names what is wrong with %o", (input, problems) => {
    const result = decodeRuleDetails(input)

    expect(Result.isFailure(result) && result.failure.problems).toEqual(problems)
  })
})

describe("proposeRule", () => {
  const bought = spent("COMPRA 1234 CONTINENTE MAIA")

  it("proposes a Rule for the Category the Owner gave, built from the description", () => {
    expect(proposeRule([bought], groceries.id, [], categories)).toEqual({
      pattern: "continente maia",
      categoryId: groceries.id,
    })
  })

  it("proposes nothing when a Rule already gives the line that Category", () => {
    const rules = [rule(1, "continente", groceries)]

    expect(proposeRule([bought], groceries.id, rules, categories)).toBeNull()
  })

  it("proposes a Rule when the winning Rule gives another Category", () => {
    const rules = [rule(1, "continente", restaurants), rule(2, "maia", groceries)]

    expect(proposeRule([bought], groceries.id, rules, categories)).toEqual({
      pattern: "continente maia",
      categoryId: groceries.id,
    })
  })

  it("proposes nothing when the Category is removed or isn't one of the Owner's", () => {
    expect(proposeRule([bought], null, [], categories)).toBeNull()
    expect(proposeRule([bought], categoryId(9), [], categories)).toBeNull()
  })

  it("proposes one Rule for several lines from the same place", () => {
    const again = spent("Compra Continente Maia 12/09")

    expect(proposeRule([bought, again], groceries.id, [], categories)?.pattern).toBe(
      "continente maia",
    )
  })

  it("proposes nothing when the lines are from different places", () => {
    expect(
      proposeRule([bought, spent("Compra Pingo Doce")], groceries.id, [], categories),
    ).toBeNull()
  })
})

const past = (
  n: number,
  description: string,
  to: Category["id"] | null,
  categoryReason: CategoryReason,
  source: "import" | "manual" = "import",
) => ({
  id: Schema.decodeSync(TransactionId)(uuid(200 + n)),
  ...spent(description),
  source,
  categoryId: to,
  categoryReason,
})

describe("reclassify", () => {
  const continente = rule(1, "continente", groceries)
  const byRule = (ruleId: RuleId | null): CategoryReason => ({ source: "rule", ruleId })
  const none: CategoryReason = { source: "none" }

  it("gives uncategorised and Rule-categorised lines what the Rules say now", () => {
    const uncategorised = past(1, "Continente Maia", null, none)
    const moved = past(2, "Continente Porto", restaurants.id, byRule(rule(2, "x", restaurants).id))
    const orphaned = past(3, "Continente Gaia", groceries.id, byRule(null))

    expect(reclassify([uncategorised, moved, orphaned], [continente], categories)).toEqual(
      [uncategorised, moved, orphaned].map(({ id }) => ({
        transactionId: id,
        categoryId: groceries.id,
        categoryReason: byRule(continente.id),
      })),
    )
  })

  it("clears a Rule-categorised line that no Rule matches any more", () => {
    const stale = past(1, "Pingo Doce", groceries.id, byRule(null))

    expect(reclassify([stale], [continente], categories)).toEqual([
      { transactionId: stale.id, categoryId: null, categoryReason: none },
    ])
  })

  it("leaves what the Owner set or removed by hand, manual entries and unchanged lines", () => {
    const manual: CategoryReason = { source: "manual" }
    const lines = [
      past(1, "Continente", restaurants.id, manual),
      past(2, "Continente", null, manual),
      past(3, "Continente", null, none, "manual"),
      past(4, "Continente", groceries.id, byRule(continente.id)),
      past(5, "Pingo Doce", null, none),
    ]

    expect(reclassify(lines, [continente], categories)).toEqual([])
  })
})
