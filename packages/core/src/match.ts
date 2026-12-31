import { Data } from "effect"
import type { CategoryId } from "./category.ts"
import type { CategoryReason } from "./classifier.ts"
import * as Money from "./money.ts"
import type { Transaction, TransactionId } from "./transaction.ts"

/** How many days apart a manual and an imported Transaction can be and still be suggested as a Match. */
export const matchWindowDays = 3

/** A manual and an imported Transaction, identified by their ids. */
export interface MatchPair {
  readonly manualId: TransactionId
  readonly importedId: TransactionId
}

/** A suggested Match: a manual and an imported Transaction that may be the same movement. */
export interface MatchSuggestion extends MatchPair {
  readonly daysApart: number
}

const compareDates = (a: Temporal.PlainDate, b: Temporal.PlainDate): number =>
  Temporal.PlainDate.compare(a, b)

/**
 * Suggests Matches among an Owner's Transactions: a manual and an imported
 * Transaction on the same Account, with the same signed amount and dates at
 * most `matchWindowDays` apart, leaving out pairs the Owner has rejected.
 *
 * When a Transaction has several candidates, every pair is suggested, closest
 * dates first, then the older manual entry, then the older imported one.
 */
export const suggestMatches = (
  transactions: readonly Transaction[],
  rejected: readonly MatchPair[],
): MatchSuggestion[] => {
  const isRejected = (manualId: TransactionId, importedId: TransactionId) =>
    rejected.some((pair) => pair.manualId === manualId && pair.importedId === importedId)
  const manual = transactions.filter((t) => t.source === "manual")
  const imported = transactions.filter((t) => t.source === "import")

  const candidates = manual.flatMap((m) =>
    imported.flatMap((i) => {
      if (m.accountId !== i.accountId || !Money.equals(m.amount, i.amount)) return []
      if (isRejected(m.id, i.id)) return []
      const daysApart = Math.abs(m.date.until(i.date, { largestUnit: "days" }).days)
      return daysApart <= matchWindowDays ? [{ m, i, daysApart }] : []
    }),
  )

  return candidates
    .toSorted(
      (a, b) =>
        a.daysApart - b.daysApart ||
        compareDates(a.m.date, b.m.date) ||
        compareDates(a.i.date, b.i.date) ||
        a.m.id.localeCompare(b.m.id) ||
        a.i.id.localeCompare(b.i.id),
    )
    .map(({ m, i, daysApart }) => ({ manualId: m.id, importedId: i.id, daysApart }))
}

/** What a manual Transaction held before a Match merged it away, kept so undoing the Import can restore it. */
export interface MatchSnapshot {
  readonly date: Temporal.PlainDate
  readonly amount: Money.Money
  readonly description: string
  readonly notes: string | null
  readonly categoryId: CategoryId | null
  readonly essentialOverride: boolean | null
  readonly categoryReason: CategoryReason
}

/**
 * Merges a confirmed Match: the imported Transaction survives with the bank's
 * date, amount and description, and the Owner's manual description joins its
 * notes. The manual Transaction's Category and Essential override win when it has
 * them, and a Category removed from it by hand stays removed unless the bank's
 * line was given one by hand. The manual Transaction's own details are returned
 * as a snapshot.
 */
export const mergeMatch = (
  manual: Transaction,
  imported: Transaction,
): { readonly merged: Transaction; readonly snapshot: MatchSnapshot } => {
  const manualDecides =
    manual.categoryId !== null ||
    (manual.categoryReason.source === "manual" && imported.categoryReason.source !== "manual")
  const category = manualDecides ? manual : imported
  const merged: Transaction = {
    ...imported,
    categoryId: category.categoryId,
    essentialOverride: manual.essentialOverride ?? imported.essentialOverride,
    categoryReason: category.categoryReason,
    notes: [imported.notes, manual.notes, manual.description]
      .filter((part) => part !== null)
      .join("\n"),
  }
  const snapshot: MatchSnapshot = {
    date: manual.date,
    amount: manual.amount,
    description: manual.description,
    notes: manual.notes,
    categoryId: manual.categoryId,
    essentialOverride: manual.essentialOverride,
    categoryReason: manual.categoryReason,
  }
  return { merged, snapshot }
}

/** The pair isn't a Match currently suggested to this Owner: unknown, already decided, or not theirs. */
export class MatchNotFound extends Data.TaggedError("MatchNotFound")<{
  readonly manualId: string
  readonly importedId: string
}> {}
