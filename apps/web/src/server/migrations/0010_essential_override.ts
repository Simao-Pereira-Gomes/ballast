import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Essential override (#34). A Transaction can carry its own Essential flag,
 * which wins over its Category's default; NULL follows the default.
 * `confirmed_match` also snapshots the manual entry's override.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`ALTER TABLE transaction ADD COLUMN essential_override boolean`)
  yield* sql.unsafe(`ALTER TABLE confirmed_match ADD COLUMN manual_essential_override boolean`)
})
