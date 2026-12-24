import type { Category, StarterCategoryKey } from "@ballast/core"
import {
  Banknote,
  Bus,
  Coins,
  CreditCard,
  Ellipsis,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  PartyPopper,
  Percent,
  PiggyBank,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Ticket,
  Users,
  Utensils,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

/** An icon for each top-level starter Category; subcategories go without. */
const starterIcons: Partial<Record<StarterCategoryKey, LucideIcon>> = {
  housing: House,
  food: Utensils,
  transport: Bus,
  health: HeartPulse,
  insurance: ShieldCheck,
  debt_payments: CreditCard,
  taxes: Landmark,
  education: GraduationCap,
  family_support: Users,
  leisure: Ticket,
  shopping: ShoppingBag,
  bank_fees: ReceiptText,
  other_expenses: Ellipsis,
  salary: Banknote,
  holiday_christmas_pay: PartyPopper,
  interest_dividends: Percent,
  gifts: Gift,
  other_revenue: PiggyBank,
}

export const categoryIcon = (category: Category): LucideIcon =>
  (category.starterKey === null ? undefined : starterIcons[category.starterKey]) ??
  (category.kind === "revenue" ? Coins : Tag)
