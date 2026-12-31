import { Data, Result, Schema } from "effect"
import { CategoryId, fitsDirection } from "./category.ts"
import type { Category } from "./category.ts"
import { descriptionPattern, normaliseDescription } from "./description.ts"
import type * as Money from "./money.ts"
import type { OwnerId } from "./owner.ts"
import type { Transaction, TransactionId } from "./transaction.ts"

export const RuleId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("RuleId"))
export type RuleId = typeof RuleId.Type

/** Assigns its Category to Transactions whose description contains `pattern`. */
export interface CategorisationRule {
  readonly id: RuleId
  readonly ownerId: OwnerId
  /** As the Owner typed it; compared in normalised form. */
  readonly pattern: string
  readonly categoryId: CategoryId
}

/**
 * Why a Transaction has the Category it has: a Rule, the Owner's own hand
 * (also when they removed it), or neither yet. A `null` `ruleId` means the
 * Rule has since been deleted.
 */
export type CategoryReason =
  | { readonly source: "none" }
  | { readonly source: "manual" }
  | { readonly source: "rule"; readonly ruleId: RuleId | null }

export interface Classification {
  readonly categoryId: CategoryId | null
  readonly categoryReason: CategoryReason
}

/**
 * Classifies one line by the Owner's Rules, given in priority order: the first
 * whose text the description contains, and whose Category fits the line's
 * direction, wins.
 */
export const classify = (
  line: { readonly description: string; readonly amount: Money.Money },
  rules: readonly CategorisationRule[],
  categories: readonly Category[],
): Classification => {
  const description = normaliseDescription(line.description)
  const winner = rules.find((rule) => {
    const category = categories.find((c) => c.id === rule.categoryId)
    return (
      category !== undefined &&
      fitsDirection(category.kind, line.amount) &&
      description.includes(normaliseDescription(rule.pattern))
    )
  })
  return winner === undefined
    ? { categoryId: null, categoryReason: { source: "none" } }
    : { categoryId: winner.categoryId, categoryReason: { source: "rule", ruleId: winner.id } }
}

/** The new Category of one past Transaction, and why. */
export interface Reclassification extends Classification {
  readonly transactionId: TransactionId
}

/**
 * What re-applying the Rules to past Transactions changes. Only imported lines
 * take part, as on Import, and never one the Owner categorised (or cleared) by
 * hand. A Rule-categorised line no Rule matches any more loses its Category.
 */
export const reclassify = (
  transactions: readonly Pick<
    Transaction,
    "id" | "description" | "amount" | "source" | "categoryId" | "categoryReason"
  >[],
  rules: readonly CategorisationRule[],
  categories: readonly Category[],
): readonly Reclassification[] =>
  transactions.flatMap((transaction) => {
    const { categoryReason: before } = transaction
    if (transaction.source !== "import" || before.source === "manual") return []
    const after = classify(transaction, rules, categories)
    const reason = after.categoryReason
    const unchanged =
      after.categoryId === transaction.categoryId &&
      reason.source === before.source &&
      (reason.source !== "rule" || before.source !== "rule" || reason.ruleId === before.ruleId)
    return unchanged ? [] : [{ transactionId: transaction.id, ...after }]
  })

/** What the Owner enters for a Rule, once checked. */
export interface RuleDetails {
  readonly pattern: string
  readonly categoryId: CategoryId
}

/**
 * The Rule to offer after the Owner gives these lines a Category by hand, or
 * `null` for none: when the Category was removed, when their Rules already
 * give it to every line, or when the other lines don't share one
 * `descriptionPattern`.
 */
export const proposeRule = (
  lines: readonly { readonly description: string; readonly amount: Money.Money }[],
  categoryId: CategoryId | null,
  rules: readonly CategorisationRule[],
  categories: readonly Category[],
): RuleDetails | null => {
  if (categoryId === null || !categories.some((category) => category.id === categoryId)) return null
  const patterns = new Set(
    lines
      .filter((line) => classify(line, rules, categories).categoryId !== categoryId)
      .map((line) => descriptionPattern(line.description)),
  )
  const [pattern] = patterns
  return pattern === undefined || patterns.size > 1 ? null : { pattern, categoryId }
}

export type RuleProblem =
  | { readonly field: "pattern"; readonly problem: "required" | "too_long" }
  | { readonly field: "category"; readonly problem: "required" }

export class InvalidRule extends Data.TaggedError("InvalidRule")<{
  readonly problems: readonly RuleProblem[]
}> {}

/** The longest text a Rule can look for: no description is longer. */
export const maxPatternLength = 200

const RuleInput = Schema.Struct({ pattern: Schema.String, categoryId: Schema.String })

/** Checks what the Owner entered for a Rule: some text to look for and a Category. */
export const decodeRuleDetails = (input: unknown): Result.Result<RuleDetails, InvalidRule> => {
  const { pattern, categoryId } = Schema.decodeUnknownSync(RuleInput)(input)
  const text = pattern.trim()
  const category = Schema.decodeUnknownOption(CategoryId)(categoryId)
  const problems: RuleProblem[] = []
  if (text === "") problems.push({ field: "pattern", problem: "required" })
  else if (text.length > maxPatternLength) {
    problems.push({ field: "pattern", problem: "too_long" })
  }
  if (category._tag === "None") problems.push({ field: "category", problem: "required" })

  if (problems.length > 0 || category._tag === "None") {
    return Result.fail(new InvalidRule({ problems }))
  }
  return Result.succeed({ pattern: text, categoryId: category.value })
}

/** No Rule with this id belongs to the Owner. */
export class RuleNotFound extends Data.TaggedError("RuleNotFound")<{
  readonly ruleId: string
}> {}
