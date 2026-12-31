import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
  AccountId,
  CategoryId,
  Money,
  OwnerId,
  TransactionId,
  defaultRuleSet,
  essentialBaseline,
  reserveTarget,
} from "../src/index.ts"
import type { Category, FinancialProfile, Transaction, TransferPair } from "../src/index.ts"

const owner = Schema.decodeSync(OwnerId)("00000000-0000-4000-8000-000000000001")
const account = (suffix: string) =>
  Schema.decodeSync(AccountId)(`00000000-0000-4000-8000-0000000000${suffix}`)
const checking = account("a1")
const mortgage = account("a2")
const card = account("a3")

const category = (n: number, essential: boolean): Category => ({
  id: Schema.decodeSync(CategoryId)(`00000000-0000-4000-8000-0000000000c${n}`),
  ownerId: owner,
  parentId: null,
  kind: "expense",
  starterKey: null,
  name: `Category ${n}`,
  essential,
})
const rent = category(1, true)
const leisure = category(2, false)
const categories = [rent, leisure]

let count = 0
const transaction = (
  date: string,
  cents: bigint,
  into: Category | null = rent,
  { accountId = checking, essentialOverride = null as boolean | null } = {},
): Transaction => ({
  id: Schema.decodeSync(TransactionId)(
    `00000000-0000-4000-8000-${String((count += 1)).padStart(12, "0")}`,
  ),
  ownerId: owner,
  accountId,
  date: Temporal.PlainDate.from(date),
  amount: Money.eur(cents),
  description: "line",
  source: "manual",
  importId: null,
  notes: null,
  categoryId: into?.id ?? null,
  essentialOverride,
  categoryReason: into === null ? { source: "none" } : { source: "manual" },
})

const today = Temporal.PlainDate.from("2026-12-31")

const baselineOf = (
  transactions: readonly Transaction[],
  {
    transfers = [],
    instalmentAccounts = new Set(),
    estimate = Money.eur(90_000n),
    on = today,
  }: {
    transfers?: readonly TransferPair[]
    instalmentAccounts?: ReadonlySet<AccountId>
    estimate?: Money.Money | null
    on?: Temporal.PlainDate
  } = {},
) =>
  essentialBaseline({
    transactions,
    transfers,
    categories,
    instalmentAccounts,
    estimate,
    today: on,
  })

describe("essentialBaseline", () => {
  it("is the Owner's estimate with under three complete months of history", () => {
    expect(baselineOf([transaction("2026-10-01", -100_000n)])).toEqual({
      source: "estimate",
      amount: Money.eur(90_000n),
    })
  })

  it("is unknown when history is short and there is no estimate", () => {
    expect(baselineOf([], { estimate: null })).toBeNull()
  })

  it("averages Essential Expenses over the complete months, empty ones included", () => {
    const baseline = baselineOf([
      transaction("2026-09-01", -100_000n),
      transaction("2026-09-02", -40_000n, leisure),
      // October has nothing; December is not over.
      transaction("2026-11-10", -50_000n),
      transaction("2026-12-10", -999_999n),
    ])

    expect(baseline).toEqual({
      source: "history",
      amount: Money.eur(50_000n),
      months: 3,
      from: Temporal.PlainYearMonth.from("2026-09"),
      to: Temporal.PlainYearMonth.from("2026-11"),
      essential: Money.eur(50_000n),
      uncategorised: Money.eur(0n),
      instalments: Money.eur(0n),
    })
  })

  it("looks back twelve months at most", () => {
    const baseline = baselineOf([
      transaction("2024-01-01", -500_000n),
      transaction("2025-11-30", -500_000n),
      transaction("2025-12-01", -120_000n),
    ])

    expect(baseline).toMatchObject({
      months: 12,
      from: Temporal.PlainYearMonth.from("2025-12"),
      amount: Money.eur(10_000n),
    })
  })

  it("follows the Essential override, nets Refunds and counts uncategorised spending apart", () => {
    const baseline = baselineOf([
      transaction("2026-09-01", -90_000n),
      transaction("2026-09-02", 30_000n),
      transaction("2026-09-03", -30_000n, leisure, { essentialOverride: true }),
      transaction("2026-09-04", -60_000n, rent, { essentialOverride: false }),
      transaction("2026-09-05", -15_000n, null),
      transaction("2026-09-06", -3_000n, null, { essentialOverride: false }),
      // Money in with no Category is Revenue.
      transaction("2026-09-07", 200_000n, null),
    ])

    expect(baseline).toMatchObject({
      essential: Money.eur(30_000n),
      uncategorised: Money.eur(5_000n),
      amount: Money.eur(35_000n),
    })
  })

  it("counts payments into a Liability repaid in instalments, and no other Transfer", () => {
    const loanOut = transaction("2026-09-01", -45_000n, null)
    const loanIn = transaction("2026-09-01", 45_000n, null, { accountId: mortgage })
    const cardOut = transaction("2026-09-02", -30_000n, null)
    const cardIn = transaction("2026-09-02", 30_000n, null, { accountId: card })

    const baseline = baselineOf([loanOut, loanIn, cardOut, cardIn], {
      transfers: [
        { outflowId: loanOut.id, inflowId: loanIn.id },
        { outflowId: cardOut.id, inflowId: cardIn.id },
      ],
      instalmentAccounts: new Set([mortgage]),
    })

    expect(baseline).toMatchObject({
      instalments: Money.eur(15_000n),
      uncategorised: Money.eur(0n),
      amount: Money.eur(15_000n),
    })
  })

  it("leaves out charges on a loan repaid in instalments, which its payments cover", () => {
    const baseline = baselineOf(
      [
        transaction("2026-09-01", -3_000n, rent, { accountId: mortgage }),
        transaction("2026-09-02", -6_000n, null, { accountId: mortgage }),
        transaction("2026-09-03", -9_000n, rent, { accountId: card }),
      ],
      { instalmentAccounts: new Set([mortgage]) },
    )

    expect(baseline).toMatchObject({
      essential: Money.eur(3_000n),
      uncategorised: Money.eur(0n),
    })
  })
})

const profile: FinancialProfile = {
  birthDate: Temporal.PlainDate.from("1990-05-20"),
  employmentType: "permanent",
  dependents: 0,
  householdIncomes: 1,
  adjustmentMonths: 0,
}

const estimate = { source: "estimate", amount: Money.eur(120_000n) } as const

const targetFor = (changes: Partial<FinancialProfile>) =>
  reserveTarget(defaultRuleSet, { ...profile, ...changes }, estimate)

describe("reserveTarget", () => {
  it("is the Rule Set's months for the Financial Profile times the Essential Baseline", () => {
    expect(targetFor({})).toEqual({
      baseMonths: 6,
      employment: { employmentType: "permanent", months: 0 },
      dependents: { count: 0, months: 0, atMost: false },
      incomes: { count: 1, months: 1 },
      adjustmentMonths: 0,
      months: 7,
      limit: null,
      baseline: estimate,
      amount: Money.eur(840_000n),
      provisional: true,
    })
  })

  it.each([
    ["public_sector", 6],
    ["fixed_term", 9],
    ["self_employed", 10],
    ["retired", 7],
    ["not_employed", 10],
  ] as const)("takes %s employment into account", (employmentType, months) => {
    expect(targetFor({ employmentType }).months).toBe(months)
  })

  it("adds a month for each dependent, up to three", () => {
    expect(targetFor({ dependents: 2 }).dependents).toEqual({ count: 2, months: 2, atMost: false })
    expect(targetFor({ dependents: 5 }).dependents).toEqual({ count: 5, months: 3, atMost: true })
  })

  it.each([
    [0, 9],
    [1, 7],
    [2, 6],
    [4, 6],
  ])("counts %i household incomes", (householdIncomes, months) => {
    expect(targetFor({ householdIncomes }).months).toBe(months)
  })

  it("keeps the months between three and twelve, after the adjustment", () => {
    expect(targetFor({ adjustmentMonths: -12 })).toMatchObject({ months: 3, limit: "minimum" })
    expect(targetFor({ adjustmentMonths: 12 })).toMatchObject({ months: 12, limit: "maximum" })
    expect(targetFor({ adjustmentMonths: 5 })).toMatchObject({ months: 12, limit: null })
  })

  it("is provisional only when it rests on the estimate", () => {
    const history = baselineOf([transaction("2026-09-01", -300_000n)])
    if (history === null) throw new Error("expected a baseline")

    expect(reserveTarget(defaultRuleSet, profile, history).provisional).toBe(false)
  })
})
