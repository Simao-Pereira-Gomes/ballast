import { Data, Schema } from "effect"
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

/** The Category isn't the Owner's, or doesn't fit the Transaction's direction. */
export class CategoryUnavailable extends Data.TaggedError("CategoryUnavailable")<{
  readonly categoryId: string
}> {}
