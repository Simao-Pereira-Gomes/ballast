import { starterCategories } from "@ballast/core"
import type { CategoryId, OwnerId, StarterCategory } from "@ballast/core"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

/**
 * Gives the Owner the starter Category hierarchy, unless they were given it
 * before, so Categories they have since removed don't come back. Safe to call
 * concurrently: claiming the Owner's row makes later callers do nothing.
 */
export const ensureStarterCategories = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    let position = 0

    const insert = (
      category: StarterCategory,
      parentId: CategoryId | null,
    ): Effect.Effect<void, unknown> =>
      Effect.gen(function* () {
        position += 1
        const [row] = yield* sql<{ id: CategoryId }>`
          INSERT INTO category
            (owner_id, parent_id, kind, starter_key, essential, position)
          VALUES (${ownerId}, ${parentId}, ${category.kind}, ${category.key},
                  ${category.essential}, ${position})
          RETURNING id
        `
        if (row === undefined) {
          yield* Effect.die("INSERT … RETURNING gave no row")
        } else {
          for (const child of category.children) yield* insert(child, row.id)
        }
      })

    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const claimed = yield* sql`
            UPDATE owner SET categories_seeded_at = now()
            WHERE id = ${ownerId} AND categories_seeded_at IS NULL
            RETURNING id
          `
          if (claimed.length > 0) {
            for (const category of starterCategories) yield* insert(category, null)
          }
        }),
      )
      .pipe(Effect.orDie)
  })
