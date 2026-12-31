import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Categorisation Rules (#36), applied in `position` order. A Transaction
 * records why it has its Category: `category_source` is `rule` (naming the
 * Rule, or nothing once that Rule is deleted), `manual` (also when the Owner
 * removed the Category) or null while neither has touched it.
 * `confirmed_match` snapshots the manual entry's, too.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    CREATE TABLE categorisation_rule (
      owner_id uuid NOT NULL REFERENCES owner (id),
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      pattern text NOT NULL CHECK (length(btrim(pattern)) BETWEEN 1 AND 200),
      category_id uuid NOT NULL,
      position integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id),
      UNIQUE (owner_id, id),
      FOREIGN KEY (owner_id, category_id) REFERENCES category (owner_id, id)
    )
  `)
  yield* sql.unsafe(`
    ALTER TABLE transaction
      ADD COLUMN category_source text CHECK (category_source IN ('rule', 'manual')),
      ADD COLUMN category_rule_id uuid,
      ADD FOREIGN KEY (owner_id, category_rule_id)
        REFERENCES categorisation_rule (owner_id, id) ON DELETE SET NULL (category_rule_id)
  `)
  // Every Category given before there were Rules was chosen by hand.
  yield* sql.unsafe(`
    UPDATE transaction SET category_source = 'manual' WHERE category_id IS NOT NULL
  `)
  yield* sql.unsafe(`
    ALTER TABLE transaction
      ADD CHECK (category_id IS NULL OR category_source IS NOT NULL),
      ADD CHECK (category_source IS DISTINCT FROM 'rule' OR category_id IS NOT NULL),
      ADD CHECK (category_rule_id IS NULL OR category_source IS NOT DISTINCT FROM 'rule')
  `)
  yield* sql.unsafe(`
    ALTER TABLE confirmed_match
      ADD COLUMN manual_category_source text CHECK (manual_category_source = 'manual')
  `)
  yield* sql.unsafe(`
    UPDATE confirmed_match SET manual_category_source = 'manual'
    WHERE manual_category_id IS NOT NULL
  `)
})
