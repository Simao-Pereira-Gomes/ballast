import { Data, Result, Schema } from "effect"
import type * as Money from "./money.ts"
import type { OwnerId } from "./owner.ts"

export const CategoryId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("CategoryId"))
export type CategoryId = typeof CategoryId.Type

/** Whether a Category classifies Expenses or Revenue. Subcategories share their parent's kind. */
export const CategoryKind = Schema.Literals(["expense", "revenue"])
export type CategoryKind = typeof CategoryKind.Type

/** Names a starter Category, so the interface can show it in the Owner's language. */
export const StarterCategoryKey = Schema.Literals([
  "housing",
  "rent",
  "mortgage",
  "utilities",
  "internet_phone",
  "condominium",
  "home_maintenance",
  "food",
  "groceries",
  "restaurants",
  "transport",
  "public_transport",
  "fuel",
  "car_maintenance",
  "taxi",
  "health",
  "pharmacy",
  "medical_appointments",
  "insurance",
  "debt_payments",
  "taxes",
  "education",
  "family_support",
  "leisure",
  "streaming",
  "travel",
  "culture_sport",
  "shopping",
  "clothing",
  "technology",
  "household_goods",
  "bank_fees",
  "other_expenses",
  "salary",
  "holiday_christmas_pay",
  "interest_dividends",
  "gifts",
  "other_revenue",
])
export type StarterCategoryKey = typeof StarterCategoryKey.Type

export interface Category {
  readonly id: CategoryId
  readonly ownerId: OwnerId
  readonly parentId: CategoryId | null
  readonly kind: CategoryKind
  /** Set for a starter Category; its name then follows the interface language. */
  readonly starterKey: StarterCategoryKey | null
  /** The Owner's own name, which replaces the starter name; `null` while untouched. */
  readonly name: string | null
  /** The default Essential flag of an Expense Category; `null` for a Revenue one. */
  readonly essential: boolean | null
}

/** A Category every Owner starts with, and its subcategories. */
export interface StarterCategory {
  readonly key: StarterCategoryKey
  readonly kind: CategoryKind
  readonly essential: boolean | null
  readonly children: readonly StarterCategory[]
}

const expense = (
  key: StarterCategoryKey,
  essential: boolean,
  children: readonly StarterCategory[] = [],
): StarterCategory => ({ key, kind: "expense", essential, children })

const revenue = (key: StarterCategoryKey): StarterCategory => ({
  key,
  kind: "revenue",
  essential: null,
  children: [],
})

/** The starter hierarchy, in the order it is shown. */
export const starterCategories: readonly StarterCategory[] = [
  expense("housing", true, [
    expense("rent", true),
    expense("mortgage", true),
    expense("utilities", true),
    expense("internet_phone", true),
    expense("condominium", true),
    expense("home_maintenance", false),
  ]),
  expense("food", true, [expense("groceries", true), expense("restaurants", false)]),
  expense("transport", true, [
    expense("public_transport", true),
    expense("fuel", true),
    expense("car_maintenance", true),
    expense("taxi", false),
  ]),
  expense("health", true, [expense("pharmacy", true), expense("medical_appointments", true)]),
  expense("insurance", true),
  expense("debt_payments", true),
  expense("taxes", true),
  expense("education", true),
  expense("family_support", false),
  expense("leisure", false, [
    expense("streaming", false),
    expense("travel", false),
    expense("culture_sport", false),
  ]),
  expense("shopping", false, [
    expense("clothing", false),
    expense("technology", false),
    expense("household_goods", false),
  ]),
  expense("bank_fees", false),
  expense("other_expenses", false),
  revenue("salary"),
  revenue("holiday_christmas_pay"),
  revenue("interest_dividends"),
  revenue("gifts"),
  revenue("other_revenue"),
]

/**
 * Whether a Transaction of this amount can take a Category of this kind.
 * Money out is only ever an Expense; money in can be Revenue, or a Refund
 * going back to its Expense Category.
 */
export const fitsDirection = (kind: CategoryKind, amount: Money.Money): boolean =>
  kind === "expense" || amount.cents > 0n

/**
 * Whether a Transaction can carry its own Essential flag: only an Expense can,
 * which is money out or a Refund (money in with an Expense Category).
 */
export const takesEssentialOverride = (amount: Money.Money, kind: CategoryKind | null): boolean =>
  amount.cents < 0n || kind === "expense"

/** Whether a Transaction is Essential, and whether that is the Owner's own choice for it. */
export interface EffectiveEssential {
  /** `null` when there is nothing to say: not an Expense, or no Category and no override. */
  readonly essential: boolean | null
  readonly overridden: boolean
}

/**
 * The override wins over the Category's default. It is ignored, though kept,
 * while the line isn't an Expense.
 */
export const resolveEssential = (
  transaction: { readonly amount: Money.Money; readonly essentialOverride: boolean | null },
  category: Pick<Category, "kind" | "essential"> | null,
): EffectiveEssential => {
  if (!takesEssentialOverride(transaction.amount, category?.kind ?? null)) {
    return { essential: null, overridden: false }
  }
  return transaction.essentialOverride === null
    ? { essential: category?.essential ?? null, overridden: false }
    : { essential: transaction.essentialOverride, overridden: true }
}

/** The Transaction isn't an Expense, so it can't be marked Essential or not. */
export class EssentialUnavailable extends Data.TaggedError("EssentialUnavailable")<{
  readonly transactionId: string
}> {}

/** The Category isn't the Owner's, or doesn't fit the Transaction's direction. */
export class CategoryUnavailable extends Data.TaggedError("CategoryUnavailable")<{
  readonly categoryId: string
}> {}

export type CategoryProblem =
  | { readonly field: "name"; readonly problem: "required" | "too_long" }
  | { readonly field: "parent"; readonly problem: "own_descendant" }

export class InvalidCategory extends Data.TaggedError("InvalidCategory")<{
  readonly problems: readonly CategoryProblem[]
}> {}

const maximumNameLength = 100

/** Checks the name the Owner gives a Category. */
export const decodeCategoryName = (input: string): Result.Result<string, InvalidCategory> => {
  const name = input.trim()
  const problem = name === "" ? "required" : name.length > maximumNameLength ? "too_long" : null
  return problem === null
    ? Result.succeed(name)
    : Result.fail(new InvalidCategory({ problems: [{ field: "name", problem }] }))
}

/** Whether `id` is `ancestorId` or sits anywhere under it. */
const isWithin = (categories: readonly Category[], id: CategoryId, ancestorId: CategoryId) => {
  let current: CategoryId | null = id
  while (current !== null) {
    if (current === ancestorId) return true
    const wanted: CategoryId = current
    current = categories.find((category) => category.id === wanted)?.parentId ?? null
  }
  return false
}

/**
 * The Categories a Category of this kind can sit under: any of the same kind
 * except itself and its own subcategories. `id` is `null` for a new one.
 */
export const parentChoices = (
  categories: readonly Category[],
  kind: CategoryKind,
  id: CategoryId | null,
): readonly Category[] =>
  categories.filter(
    (category) => category.kind === kind && (id === null || !isWithin(categories, category.id, id)),
  )

/** Checks that a Category may sit under `parentId`, `null` being the top level. */
export const checkParent = (
  categories: readonly Category[],
  kind: CategoryKind,
  id: CategoryId | null,
  parentId: CategoryId | null,
): Result.Result<CategoryId | null, InvalidCategory | CategoryUnavailable> => {
  if (parentId === null) return Result.succeed(null)
  const parent = categories.find((category) => category.id === parentId)
  if (parent === undefined || parent.kind !== kind) {
    return Result.fail(new CategoryUnavailable({ categoryId: parentId }))
  }
  return id !== null && isWithin(categories, parentId, id)
    ? Result.fail(
        new InvalidCategory({ problems: [{ field: "parent", problem: "own_descendant" }] }),
      )
    : Result.succeed(parentId)
}

/** The Categories that can take a removed Category's Transactions. */
export const replacementChoices = (
  categories: readonly Category[],
  id: CategoryId,
): readonly Category[] => {
  const removed = categories.find((category) => category.id === id)
  return categories.filter((category) => category.id !== id && category.kind === removed?.kind)
}
