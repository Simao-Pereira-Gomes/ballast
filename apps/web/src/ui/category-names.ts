import type { Category, CategoryId, CategoryKind, StarterCategoryKey } from "@ballast/core"
import { m } from "@/paraglide/messages.js"

const starterNames: Record<StarterCategoryKey, () => string> = {
  housing: m.category_name_housing,
  rent: m.category_name_rent,
  mortgage: m.category_name_mortgage,
  utilities: m.category_name_utilities,
  internet_phone: m.category_name_internet_phone,
  condominium: m.category_name_condominium,
  home_maintenance: m.category_name_home_maintenance,
  food: m.category_name_food,
  groceries: m.category_name_groceries,
  restaurants: m.category_name_restaurants,
  transport: m.category_name_transport,
  public_transport: m.category_name_public_transport,
  fuel: m.category_name_fuel,
  car_maintenance: m.category_name_car_maintenance,
  taxi: m.category_name_taxi,
  health: m.category_name_health,
  pharmacy: m.category_name_pharmacy,
  medical_appointments: m.category_name_medical_appointments,
  insurance: m.category_name_insurance,
  debt_payments: m.category_name_debt_payments,
  taxes: m.category_name_taxes,
  education: m.category_name_education,
  family_support: m.category_name_family_support,
  leisure: m.category_name_leisure,
  streaming: m.category_name_streaming,
  travel: m.category_name_travel,
  culture_sport: m.category_name_culture_sport,
  shopping: m.category_name_shopping,
  clothing: m.category_name_clothing,
  technology: m.category_name_technology,
  household_goods: m.category_name_household_goods,
  bank_fees: m.category_name_bank_fees,
  other_expenses: m.category_name_other_expenses,
  salary: m.category_name_salary,
  holiday_christmas_pay: m.category_name_holiday_christmas_pay,
  interest_dividends: m.category_name_interest_dividends,
  gifts: m.category_name_gifts,
  other_revenue: m.category_name_other_revenue,
}

/** The Owner's own name for a Category, or its starter name in the interface language. */
export const categoryName = (category: Category): string => {
  if (category.name !== null) return category.name
  if (category.starterKey === null) throw new Error(`Category ${category.id} has no name`)
  return starterNames[category.starterKey]()
}

/** The Category with its ancestors, e.g. "Food › Groceries". */
export const categoryPath = (categories: readonly Category[], id: CategoryId): string => {
  const category = categories.find((c) => c.id === id)
  if (category === undefined) throw new Error(`Category ${id} is missing`)
  return category.parentId === null
    ? categoryName(category)
    : `${categoryPath(categories, category.parentId)} › ${categoryName(category)}`
}

/** The heading over each kind's Categories. */
export const kindHeading: Record<CategoryKind, () => string> = {
  expense: m.category_expenses,
  revenue: m.category_revenue,
}
