import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Categories (#32). Each Owner has their own hierarchy; a subcategory shares
 * its parent's kind, and only Expense Categories carry an Essential default. A
 * starter Category is named by `starter_key` until the Owner gives it a `name`.
 * `owner.categories_seeded_at` records that the starter hierarchy was given,
 * so it is never given twice. `confirmed_match` also snapshots the manual
 * entry's Category.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`ALTER TABLE owner ADD COLUMN categories_seeded_at timestamptz`)
  yield* sql.unsafe(`
    CREATE TABLE category (
      owner_id uuid NOT NULL REFERENCES owner (id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      parent_id uuid,
      kind text NOT NULL CHECK (kind IN ('expense', 'revenue')),
      starter_key text,
      name text CHECK (name IS NULL OR length(btrim(name)) BETWEEN 1 AND 100),
      essential boolean,
      position integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id),
      UNIQUE (owner_id, id),
      UNIQUE (owner_id, id, kind),
      UNIQUE (owner_id, starter_key),
      FOREIGN KEY (owner_id, parent_id, kind) REFERENCES category (owner_id, id, kind),
      CHECK (starter_key IS NOT NULL OR name IS NOT NULL),
      CHECK ((kind = 'expense') = (essential IS NOT NULL))
    )
  `)
  yield* sql.unsafe(`
    ALTER TABLE transaction
      ADD COLUMN category_id uuid,
      ADD FOREIGN KEY (owner_id, category_id) REFERENCES category (owner_id, id)
  `)
  yield* sql.unsafe(`
    ALTER TABLE confirmed_match
      ADD COLUMN manual_category_id uuid,
      ADD FOREIGN KEY (owner_id, manual_category_id) REFERENCES category (owner_id, id)
  `)
})
