import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Whether a Liability is a loan repaid in instalments, so payments into it
 * count as Essential Expenses. No other Role can be.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    ALTER TABLE account
      ADD COLUMN repaid_in_instalments boolean NOT NULL DEFAULT false,
      ADD CONSTRAINT account_instalments_on_liability
        CHECK (NOT repaid_in_instalments OR role = 'liability')
  `)
})
