import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Whether a Liability is a card paid in full every month, so what it owes is
 * not debt to pay down. No other Role can be.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    ALTER TABLE account
      ADD COLUMN paid_in_full boolean NOT NULL DEFAULT false,
      ADD CONSTRAINT account_paid_in_full_on_liability
        CHECK (NOT paid_in_full OR role = 'liability')
  `)
})
