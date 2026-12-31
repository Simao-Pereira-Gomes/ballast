import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Each Owner's Financial Profile, one row overwritten as their life changes,
 * with their estimate of a month's Expenses for while history is short. The
 * estimate has both figures or neither.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    CREATE TABLE financial_profile (
      owner_id uuid PRIMARY KEY REFERENCES owner (id),
      birth_date date NOT NULL,
      employment_type text NOT NULL CHECK (employment_type IN
        ('permanent', 'fixed_term', 'public_sector', 'self_employed', 'retired', 'not_employed')),
      dependents smallint NOT NULL CHECK (dependents BETWEEN 0 AND 99),
      household_incomes smallint NOT NULL CHECK (household_incomes BETWEEN 0 AND 99),
      adjustment_months smallint NOT NULL CHECK (adjustment_months BETWEEN -12 AND 12),
      essential_estimate_cents bigint CHECK (essential_estimate_cents >= 0),
      total_estimate_cents bigint,
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT financial_profile_estimate_whole CHECK (
        num_nonnulls(essential_estimate_cents, total_estimate_cents) IN (0, 2)
        AND total_estimate_cents >= essential_estimate_cents
      )
    )
  `)
})
