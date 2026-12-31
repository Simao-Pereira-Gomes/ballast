import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Transfers (#39). `transfer` links the two Transactions of a confirmed
 * Transfer and `rejected_transfer` records pairs that are not one; both go with
 * either Transaction. A confirmed Match remembers the counterpart of a manual
 * entry that was a Transfer leg, for undoing the Import to link it again. The
 * Owner chooses the Pairing Engine's day window.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    ALTER TABLE owner
      ADD COLUMN transfer_window_days smallint NOT NULL DEFAULT 3
        CHECK (transfer_window_days BETWEEN 1 AND 14)
  `)
  yield* sql.unsafe(`
    CREATE TABLE transfer (
      owner_id uuid NOT NULL REFERENCES owner (id),
      outflow_id uuid NOT NULL,
      inflow_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (outflow_id),
      UNIQUE (inflow_id),
      CHECK (outflow_id <> inflow_id),
      FOREIGN KEY (owner_id, outflow_id) REFERENCES transaction (owner_id, id) ON DELETE CASCADE,
      FOREIGN KEY (owner_id, inflow_id) REFERENCES transaction (owner_id, id) ON DELETE CASCADE
    )
  `)
  yield* sql.unsafe(`
    CREATE TABLE rejected_transfer (
      owner_id uuid NOT NULL REFERENCES owner (id),
      outflow_id uuid NOT NULL,
      inflow_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (outflow_id, inflow_id),
      FOREIGN KEY (owner_id, outflow_id) REFERENCES transaction (owner_id, id) ON DELETE CASCADE,
      FOREIGN KEY (owner_id, inflow_id) REFERENCES transaction (owner_id, id) ON DELETE CASCADE
    )
  `)
  yield* sql.unsafe(`
    ALTER TABLE confirmed_match
      ADD COLUMN manual_transfer_counterpart_id uuid,
      ADD FOREIGN KEY (owner_id, manual_transfer_counterpart_id)
        REFERENCES transaction (owner_id, id) ON DELETE SET NULL (manual_transfer_counterpart_id)
  `)
})
