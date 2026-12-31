import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Transfers to an untracked Account (#40). `transfer_memory` holds what the
 * Owner said of one line, so lines like it on the same Account are suggested;
 * `dismissed_transfer_suggestion` holds the lines they said no for.
 * `added_for_transfer` marks a line Ballast added as the other side of one,
 * which goes when its Transfer does; a confirmed Match remembers the mark.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    ALTER TABLE transaction ADD COLUMN added_for_transfer boolean NOT NULL DEFAULT false
  `)
  yield* sql.unsafe(`
    ALTER TABLE confirmed_match
      ADD COLUMN manual_added_for_transfer boolean NOT NULL DEFAULT false
  `)
  yield* sql.unsafe(`
    CREATE TABLE transfer_memory (
      owner_id uuid NOT NULL REFERENCES owner (id),
      account_id uuid NOT NULL,
      direction text NOT NULL CHECK (direction IN ('inflow', 'outflow')),
      description text NOT NULL,
      counterpart_account_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_id, account_id, direction, description),
      CHECK (account_id <> counterpart_account_id),
      FOREIGN KEY (owner_id, account_id) REFERENCES account (owner_id, id) ON DELETE CASCADE,
      FOREIGN KEY (owner_id, counterpart_account_id)
        REFERENCES account (owner_id, id) ON DELETE CASCADE
    )
  `)
  yield* sql.unsafe(`
    CREATE TABLE dismissed_transfer_suggestion (
      owner_id uuid NOT NULL REFERENCES owner (id),
      transaction_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (transaction_id),
      FOREIGN KEY (owner_id, transaction_id)
        REFERENCES transaction (owner_id, id) ON DELETE CASCADE
    )
  `)
})
