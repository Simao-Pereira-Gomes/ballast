import { AccountId, Direction, TransactionId } from "@ballast/core"
import type { OwnerId, RememberedTransfer, TransferPair } from "@ballast/core"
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

const MemoryRows = Schema.Array(
  Schema.Struct({
    accountId: AccountId,
    direction: Direction,
    description: Schema.String,
    counterpartId: AccountId,
  }),
)

/** What the Owner said about lines that are Transfers, newest first, for active Accounts. */
export const listRememberedTransfers = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rows = yield* sql`
      SELECT m.account_id AS "accountId", m.direction, m.description,
             m.counterpart_account_id AS "counterpartId"
      FROM transfer_memory m
      JOIN account a ON a.owner_id = m.owner_id AND a.id = m.counterpart_account_id
      WHERE m.owner_id = ${ownerId} AND a.archived_at IS NULL
      ORDER BY m.created_at DESC
    `
    const memories: readonly RememberedTransfer[] = yield* Schema.decodeUnknownEffect(MemoryRows)(
      rows,
    ).pipe(Effect.orDie)
    return memories
  })

/** Remembers the Owner's answer, replacing an earlier one about the same lines. */
export const saveRememberedTransfer = (ownerId: OwnerId, memory: RememberedTransfer) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    yield* sql`
      INSERT INTO transfer_memory
        (owner_id, account_id, direction, description, counterpart_account_id)
      VALUES (${ownerId}, ${memory.accountId}, ${memory.direction}, ${memory.description},
              ${memory.counterpartId})
      ON CONFLICT (owner_id, account_id, direction, description)
      DO UPDATE SET counterpart_account_id = EXCLUDED.counterpart_account_id, created_at = now()
    `
  })

/** Forgets an answer, if it is the one held. */
export const forgetRememberedTransfer = (ownerId: OwnerId, memory: RememberedTransfer) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    yield* sql`
      DELETE FROM transfer_memory
      WHERE owner_id = ${ownerId} AND account_id = ${memory.accountId}
        AND direction = ${memory.direction} AND description = ${memory.description}
        AND counterpart_account_id = ${memory.counterpartId}
    `
  })

/** The lines the Owner said are not the Transfer suggested for them. */
export const listDismissedSuggestions = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const rows = yield* sql<{ id: string }>`
      SELECT transaction_id AS id FROM dismissed_transfer_suggestion WHERE owner_id = ${ownerId}
    `
    return new Set(rows.map((row) => row.id))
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
 * over to another standing for the same movement: rejected pairs, a dismissed
 * suggestion, and the confirmed Matches remembering it as a counterpart. Run before `from` is deleted.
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
      INSERT INTO dismissed_transfer_suggestion (owner_id, transaction_id)
      SELECT owner_id, ${to}::uuid FROM dismissed_transfer_suggestion
      WHERE owner_id = ${ownerId} AND transaction_id = ${from}
      ON CONFLICT DO NOTHING
    `
    yield* sql`
      UPDATE confirmed_match SET manual_transfer_counterpart_id = ${to}
      WHERE owner_id = ${ownerId} AND manual_transfer_counterpart_id = ${from}
    `
  })
