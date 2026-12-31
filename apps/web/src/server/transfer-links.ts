import { TransactionId } from "@ballast/core"
import type { OwnerId, TransferPair } from "@ballast/core"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"

const PairRows = Schema.Array(Schema.Struct({ outflowId: TransactionId, inflowId: TransactionId }))

const decodePairs = (rows: unknown): Effect.Effect<readonly TransferPair[]> =>
  Schema.decodeUnknownEffect(PairRows)(rows).pipe(Effect.orDie)

/** The Owner's confirmed Transfers. */
export const listTransfers = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* decodePairs(
      yield* sql`
        SELECT outflow_id AS "outflowId", inflow_id AS "inflowId"
        FROM transfer WHERE owner_id = ${ownerId}
        ORDER BY created_at, outflow_id
      `,
    )
  })

/** The pairs the Owner said are not Transfers. */
export const listRejectedTransfers = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* decodePairs(
      yield* sql`
        SELECT outflow_id AS "outflowId", inflow_id AS "inflowId"
        FROM rejected_transfer WHERE owner_id = ${ownerId}
      `,
    )
  })

/** The other leg of the Transfer a Transaction is in, or `null`. */
export const transferCounterpart = (ownerId: OwnerId, transactionId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const [row] = yield* sql<{ id: string }>`
      SELECT CASE WHEN outflow_id = ${transactionId} THEN inflow_id ELSE outflow_id END AS id
      FROM transfer
      WHERE owner_id = ${ownerId} AND ${transactionId} IN (outflow_id, inflow_id)
    `
    return row?.id ?? null
  })

/** Moves the Transfer a Transaction is in onto another standing for the same movement. */
export const moveTransfer = (ownerId: OwnerId, from: string, to: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    yield* sql`
      UPDATE transfer SET outflow_id = ${to} WHERE owner_id = ${ownerId} AND outflow_id = ${from}
    `
    yield* sql`
      UPDATE transfer SET inflow_id = ${to} WHERE owner_id = ${ownerId} AND inflow_id = ${from}
    `
  })

/**
 * Carries what was decided about one Transaction, other than its own Transfer,
 * over to another standing for the same movement: rejected pairs, and the
 * confirmed Matches remembering it as a counterpart. Run before `from` is deleted.
 */
export const carryTransferDecisions = (ownerId: OwnerId, from: string, to: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    yield* sql`
      INSERT INTO rejected_transfer (owner_id, outflow_id, inflow_id)
      SELECT owner_id,
             CASE WHEN outflow_id = ${from} THEN ${to}::uuid ELSE outflow_id END,
             CASE WHEN inflow_id = ${from} THEN ${to}::uuid ELSE inflow_id END
      FROM rejected_transfer
      WHERE owner_id = ${ownerId} AND ${from} IN (outflow_id, inflow_id)
      ON CONFLICT DO NOTHING
    `
    yield* sql`
      UPDATE confirmed_match SET manual_transfer_counterpart_id = ${to}
      WHERE owner_id = ${ownerId} AND manual_transfer_counterpart_id = ${from}
    `
  })
