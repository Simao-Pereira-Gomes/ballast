import type { EmploymentType } from "@ballast/core"
import { m } from "@/paraglide/messages.js"

/** What each employment type is called in the interface language. */
export const employmentLabel: Record<EmploymentType, () => string> = {
  permanent: m.profile_employment_permanent,
  fixed_term: m.profile_employment_fixed_term,
  public_sector: m.profile_employment_public_sector,
  self_employed: m.profile_employment_self_employed,
  retired: m.profile_employment_retired,
  not_employed: m.profile_employment_not_employed,
}
