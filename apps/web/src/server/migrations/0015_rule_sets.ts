import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Each Owner's Rule Set, one row per version. Versions are immutable, so past
 * results stay explainable: the database refuses to change or remove one.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient

  yield* sql.unsafe(`
    CREATE TABLE rule_set_version (
      owner_id uuid NOT NULL REFERENCES owner (id),
      version integer NOT NULL CHECK (version >= 1),
      parameters jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_id, version),
      CONSTRAINT rule_set_version_matches CHECK ((parameters ->> 'version')::integer = version)
    )
  `)
  yield* sql.unsafe(`
    CREATE FUNCTION rule_set_version_is_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'A Rule Set version is immutable';
    END
    $$
  `)
  yield* sql.unsafe(`
    CREATE TRIGGER rule_set_version_immutable
    BEFORE UPDATE OR DELETE ON rule_set_version
    FOR EACH ROW EXECUTE FUNCTION rule_set_version_is_immutable()
  `)
  yield* sql.unsafe(`
    CREATE TRIGGER rule_set_version_never_truncated
    BEFORE TRUNCATE ON rule_set_version
    FOR EACH STATEMENT EXECUTE FUNCTION rule_set_version_is_immutable()
  `)
})
