import { ChartColumn, Inbox, PieChart, TrendingUp, Wallet } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { m } from "@/paraglide/messages.js"

/** A top-level section of Ballast, as the rail and the tab bar show it. */
export interface Section {
  readonly key: SectionKey
  readonly label: () => string
  readonly shortLabel: () => string
  readonly icon: LucideIcon
  readonly to?: "/" | "/reports" | "/review" | "/allocation"
}

export type SectionKey = "accounts" | "reports" | "review" | "forecast" | "allocation"

export const sections: readonly Section[] = [
  {
    key: "accounts",
    label: m.section_accounts,
    shortLabel: m.section_accounts_short,
    icon: Wallet,
    to: "/",
  },
  {
    key: "reports",
    label: m.section_reports,
    shortLabel: m.section_reports_short,
    icon: ChartColumn,
    to: "/reports",
  },
  {
    key: "review",
    label: m.section_review,
    shortLabel: m.section_review_short,
    icon: Inbox,
    to: "/review",
  },
  {
    key: "forecast",
    label: m.section_forecast,
    shortLabel: m.section_forecast_short,
    icon: TrendingUp,
  },
  {
    key: "allocation",
    label: m.section_allocation,
    shortLabel: m.section_allocation_short,
    icon: PieChart,
    to: "/allocation",
  },
]

/** Count badges per section, e.g. how many items wait in the Review Queue. */
export type SectionBadges = Partial<Record<SectionKey, number>>
