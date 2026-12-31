import { intlLocale } from "./locale.ts"
import type { Locale } from "./locale.ts"

/** Formats a calendar date for display, e.g. "31/10/2026" (pt-PT) or "31 Oct 2026" (en). */
export const formatDate = (date: Temporal.PlainDate, locale: Locale): string =>
  date.toLocaleString(intlLocale[locale], { dateStyle: "medium" })

/** Formats a month for display, e.g. "março de 2026" (pt-PT) or "March 2026" (en). */
export const formatMonth = (month: Temporal.PlainYearMonth, locale: Locale): string =>
  // A PlainYearMonth only formats in its own calendar, so go through its first day.
  month
    .toPlainDate({ day: 1 })
    .toLocaleString(intlLocale[locale], { month: "long", year: "numeric" })

/** A month's abbreviated name without its year, e.g. "mar." (pt-PT) or "Mar" (en). */
export const formatShortMonth = (month: Temporal.PlainYearMonth, locale: Locale): string =>
  month.toPlainDate({ day: 1 }).toLocaleString(intlLocale[locale], { month: "short" })
