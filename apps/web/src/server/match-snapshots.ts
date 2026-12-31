import { normaliseDescription } from "@ballast/core"
import type { ImportId, OwnerId } from "@ballast/core"
import { Effect } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { carryTransferDecisions, moveTransfer, transferCounterpart } from "./transfer-links.ts"

/**
 * Puts back the manual Transactions that confirmed Matches merged into an
 * Import's lines, as the Owner typed them, ready for undoing that Import to
 * delete the lines. A Transfer the entry was in is linked to it again. Run inside the undo's database transaction.
 */
export const restoreMergedManualEntries = (ownerId: OwnerId, importId: ImportId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const merged = yield* sql<{
      importedId: string
      counterpartId: string | null
      accountId: string
      date: string
      amountCents: string
      description: string
      notes: string | null
      categoryId: string | null
      essentialOverride: boolean | null
      categorySource: string | null
      addedForTransfer: boolean
    }>`
      SELECT c.imported_id AS "importedId",
             c.manual_transfer_counterpart_id AS "counterpartId", t.account_id AS "accountId", c.manual_date::text AS date,
             c.manual_amount_cents::text AS "amountCents",
             c.manual_description AS description, c.manual_notes AS notes,
             c.manual_category_id AS "categoryId",
             c.manual_essential_override AS "essentialOverride",
             c.manual_category_source AS "categorySource",
             c.manual_added_for_transfer AS "addedForTransfer"
      FROM confirmed_match c
      JOIN transaction t ON t.owner_id = c.owner_id AND t.id = c.imported_id
      WHERE c.owner_id = ${ownerId} AND t.import_id = ${importId}
    `
    for (const entry of merged) {
      const [restored] = yield* sql<{ id: string }>`
        INSERT INTO transaction
          (owner_id, account_id, date, amount_cents, description, description_key, source, notes,
           category_id, essential_override, category_source, added_for_transfer)
        VALUES (${ownerId}, ${entry.accountId}, ${entry.date}, ${entry.amountCents},
                ${entry.description}, ${normaliseDescription(entry.description)}, 'manual',
                ${entry.notes}, ${entry.categoryId}, ${entry.essentialOverride},
                ${entry.categorySource}, ${entry.addedForTransfer})
      RETURNING id
      `
      if (restored === undefined) return yield* Effect.die("INSERT … RETURNING gave no row")
      const counterpart = yield* transferCounterpart(ownerId, entry.importedId)
      if (counterpart !== null && counterpart === entry.counterpartId) {
        yield* moveTransfer(ownerId, entry.importedId, restored.id)
      }
      yield* carryTransferDecisions(ownerId, entry.importedId, restored.id)
    }
    return yield* Effect.void
  })
