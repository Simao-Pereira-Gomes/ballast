import {
  TransactionId,
  TransferNotAllowed,
  TransferNotFound,
  canTransfer,
  directionOf,
  decodeTransferWindowDays,
  rememberTransfer,
  suggestTransfers,
  withoutTransfers,
} from "@ballast/core"
import type { OwnerId, Transaction } from "@ballast/core"
import { Effect, Option, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { accountsOfCurrentOwner } from "./accounts.ts"
import { listMatchSuggestions } from "./matches.ts"
import type { MatchSuggestionView } from "./matches.ts"
import { CurrentOwner } from "./owners.ts"
import { columns, decodeRows } from "./transactions.ts"
import {
  forgetRememberedTransfer,
  insertTransfer,
  listRejectedTransfers,
  listTransfers,
  removeLeftoverTransferLines,
} from "./transfer-links.ts"

export { listTransfers } from "./transfer-links.ts"

/** The Transactions on the Owner's active Accounts. */
export const listActiveTransactions = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    return yield* decodeRows(
      yield* sql`
        SELECT ${sql.literal(columns)}
        FROM transaction
        WHERE owner_id = ${ownerId}
          AND account_id IN (
            SELECT id FROM account WHERE owner_id = ${ownerId} AND archived_at IS NULL
          )
        ORDER BY transaction.date DESC, created_at DESC, id
      `,
    )
  })

/** How many days apart the Owner lets the two sides of a suggested Transfer be. */
export const getTransferWindowDays = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const [row] = yield* sql<{ days: number }>`
      SELECT transfer_window_days AS days FROM owner WHERE id = ${ownerId}
    `
    if (row === undefined) return yield* Effect.die("The Owner doesn't exist")
    return row.days
  }).pipe(Effect.catchTag("SqlError", Effect.die))

/**
 * Sets the day window. Suggestions follow at once; confirmed Transfers stay.
 * Fails with `InvalidTransferWindow` outside the allowed range.
 */
export const setTransferWindowDays = (ownerId: OwnerId, input: unknown) =>
  Effect.gen(function* () {
    const days = yield* Effect.fromResult(decodeTransferWindowDays(input))
    const sql = yield* SqlClient
    yield* sql`
      UPDATE owner SET transfer_window_days = ${days} WHERE id = ${ownerId}
    `.pipe(Effect.orDie)
  })

/** A suggested Transfer, with both Transactions in full for the Review Queue. */
export interface TransferSuggestionView {
  readonly outflow: Transaction
  readonly inflow: Transaction
  readonly daysApart: number
}

/**
 * The Transfers suggested to the Owner right now. Never stored: the Pairing
 * Engine runs over the Transactions on the Owner's active Accounts. A line in
 * a suggested Match waits for that decision first.
 */
export const listTransferSuggestions = (ownerId: OwnerId) =>
  Effect.gen(function* () {
    const matching = new Set(
      (yield* listMatchSuggestions(ownerId)).flatMap((s) => [s.manual.id, s.imported.id]),
    )
    const transactions = (yield* listActiveTransactions(ownerId)).filter((t) => !matching.has(t.id))
    const suggestions = suggestTransfers(
      transactions,
      yield* listRejectedTransfers(ownerId),
      yield* getTransferWindowDays(ownerId),
      yield* listTransfers(ownerId),
    )
    const byId = new Map(transactions.map((t) => [t.id, t]))
    return suggestions.flatMap((suggestion): TransferSuggestionView[] => {
      const outflow = byId.get(suggestion.outflowId)
      const inflow = byId.get(suggestion.inflowId)
      return outflow && inflow ? [{ outflow, inflow, daysApart: suggestion.daysApart }] : []
    })
  })

/** The ids of the lines in a suggestion the Owner hasn't decided. */
export const linesWaitingOnSuggestion = (
  matches: readonly MatchSuggestionView[],
  transfers: readonly TransferSuggestionView[],
): ReadonlySet<string> =>
  new Set([
    ...matches.flatMap((s) => [s.manual.id, s.imported.id]),
    ...transfers.flatMap((s) => [s.outflow.id, s.inflow.id]),
  ])

const decodeIds = Schema.decodeUnknownOption(Schema.Tuple([TransactionId, TransactionId]))

/**
 * Runs a decision about two of the Owner's Transactions inside one database
 * transaction that locks both, so two decisions made at once can't both act.
 * Fails with `missing` unless both are the Owner's.
 */
const withBothLocked = <A, E, E2, R>(
  ownerId: OwnerId,
  ids: readonly [string, string],
  missing: E,
  act: (first: Transaction, second: Transaction) => Effect.Effect<A, E2, R>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const decoded = decodeIds(ids)
    if (Option.isNone(decoded)) return yield* Effect.fail(missing)
    const [first, second] = decoded.value
    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const locked = yield* decodeRows(
            yield* sql`
              SELECT ${sql.literal(columns)} FROM transaction
              WHERE owner_id = ${ownerId} AND id IN (${first}, ${second})
              ORDER BY id
              FOR UPDATE
            `,
          )
          const a = locked.find((t) => t.id === first)
          const b = locked.find((t) => t.id === second)
          if (a === undefined || b === undefined) return yield* Effect.fail(missing)
          return yield* act(a, b)
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/** Decides one suggested Transfer, failing with `TransferNotFound` if it is no longer suggested. */
const decide = <A, E, R>(
  ownerId: OwnerId,
  outflowId: string,
  inflowId: string,
  act: (suggestion: TransferSuggestionView) => Effect.Effect<A, E, R>,
) => {
  const gone = new TransferNotFound()
  return withBothLocked(ownerId, [outflowId, inflowId], gone, (outflow, inflow) =>
    Effect.gen(function* () {
      const found = (yield* listTransferSuggestions(ownerId)).find(
        (s) => s.outflow.id === outflow.id && s.inflow.id === inflow.id,
      )
      return found === undefined ? yield* gone : yield* act(found)
    }),
  )
}

/** Confirms a suggested Transfer. Each side keeps its Category, which totals ignore. */
export const confirmTransfer = (ownerId: OwnerId, outflowId: string, inflowId: string) =>
  decide(ownerId, outflowId, inflowId, ({ outflow, inflow }) =>
    insertTransfer(ownerId, outflow.id, inflow.id),
  )

/** Rejects a suggested Transfer: the pair is not suggested again. */
export const rejectTransfer = (ownerId: OwnerId, outflowId: string, inflowId: string) =>
  decide(ownerId, outflowId, inflowId, ({ outflow, inflow }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient
      yield* sql`
        INSERT INTO rejected_transfer (owner_id, outflow_id, inflow_id)
        VALUES (${ownerId}, ${outflow.id}, ${inflow.id})
      `
    }),
  )

/**
 * Links two Transactions as a Transfer by hand, in either order and any date
 * gap apart. Fails with `TransferNotAllowed` unless they are the Owner's, equal
 * and opposite on two Accounts, and neither is already in a Transfer.
 */
export const linkTransfer = (ownerId: OwnerId, firstId: string, secondId: string) => {
  const refused = new TransferNotAllowed()
  return withBothLocked(ownerId, [firstId, secondId], refused, (first, second) =>
    Effect.gen(function* () {
      const free = withoutTransfers([first, second], yield* listTransfers(ownerId))
      if (free.length !== 2 || !canTransfer(first, second)) return yield* refused
      const [outflow, inflow] = first.amount.cents < 0n ? [first, second] : [second, first]
      return yield* insertTransfer(ownerId, outflow.id, inflow.id)
    }),
  )
}

/**
 * Undoes the Transfer a Transaction is in. The pair counts as rejected, and
 * both Transactions stay, except a line Ballast added for the Transfer. Fails with `TransferNotFound` when there is none.
 */
export const unlinkTransfer = (ownerId: OwnerId, transactionId: string) =>
  Effect.gen(function* () {
    const id = yield* Effect.fromOption(
      Schema.decodeUnknownOption(TransactionId)(transactionId),
    ).pipe(Effect.mapError(() => new TransferNotFound()))
    const sql = yield* SqlClient
    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const undone = yield* sql<{ outflowId: string; inflowId: string }>`
            WITH undone AS (
              DELETE FROM transfer
              WHERE owner_id = ${ownerId} AND ${id} IN (outflow_id, inflow_id)
              RETURNING owner_id, outflow_id, inflow_id
            )
            INSERT INTO rejected_transfer (owner_id, outflow_id, inflow_id)
            SELECT owner_id, outflow_id, inflow_id FROM undone
            ON CONFLICT (outflow_id, inflow_id) DO UPDATE SET created_at = now()
            RETURNING outflow_id AS "outflowId", inflow_id AS "inflowId"
          `
          const pair = undone[0] ?? (yield* new TransferNotFound())
          // What was said of lines like either side no longer holds.
          const legs = yield* decodeRows(
            yield* sql`
              SELECT ${sql.literal(columns)} FROM transaction
              WHERE owner_id = ${ownerId} AND id IN (${pair.outflowId}, ${pair.inflowId})
            `,
          )
          for (const leg of legs) {
            const other = legs.find((t) => t.id !== leg.id)
            if (other !== undefined) {
              yield* forgetRememberedTransfer(ownerId, rememberTransfer(leg, other.accountId))
            }
          }
          yield* removeLeftoverTransferLines(ownerId)
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/** What one line of an Account's ledger shows about Transfers. */
export interface LineTransfer {
  readonly transactionId: string
  /** The Account on the other side, when the line is in a Transfer. */
  readonly counterpart: {
    readonly accountName: string
    readonly direction: "inflow" | "outflow"
  } | null
  /** The lines on other active Accounts it can be linked with by hand, newest first. */
  readonly candidates: readonly {
    readonly id: string
    readonly accountName: string
    readonly date: Temporal.PlainDate
    readonly description: string
  }[]
}

/**
 * For the current Owner's ledger lines: the Transfer each is in, or what it
 * could be linked with. Lines with neither are left out.
 */
export const lineTransfersOfCurrentOwner = (lines: readonly Transaction[]) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    const sql = yield* SqlClient
    const { active, archived } = yield* accountsOfCurrentOwner
    const names = new Map([...active, ...archived].map(({ id, name }) => [id, name]))
    const transfers = yield* listTransfers(owner.id)
    const others = withoutTransfers(yield* listActiveTransactions(owner.id), transfers)

    const counterparts = new Map(
      transfers.flatMap((t) => [
        [t.outflowId, t.inflowId],
        [t.inflowId, t.outflowId],
      ]),
    )
    // The other legs can be on Archived Accounts, so they're read by id.
    const legIds = lines.flatMap((line) => counterparts.get(line.id) ?? [])
    const legs =
      legIds.length === 0
        ? []
        : yield* decodeRows(
            yield* sql`
              SELECT ${sql.literal(columns)} FROM transaction
              WHERE owner_id = ${owner.id} AND id IN ${sql.in(legIds)}
            `,
          )
    const legsById = new Map(legs.map((leg) => [leg.id, leg]))

    return lines.flatMap((line): LineTransfer[] => {
      const other = counterparts.get(line.id)
      if (other !== undefined) {
        const leg = legsById.get(other)
        if (leg === undefined) return []
        const counterpart = {
          accountName: names.get(leg.accountId) ?? "",
          direction: directionOf(leg),
        }
        return [{ transactionId: line.id, counterpart, candidates: [] }]
      }
      const candidates = others
        .filter((candidate) => canTransfer(line, candidate))
        .map(({ id, accountId, date, description }) => ({
          id,
          accountName: names.get(accountId) ?? "",
          date,
          description,
        }))
      return candidates.length === 0
        ? []
        : [{ transactionId: line.id, counterpart: null, candidates }]
    })
  })

export const transferWindowDaysOfCurrentOwner = Effect.gen(function* () {
  const owner = yield* CurrentOwner
  return yield* getTransferWindowDays(owner.id)
})

export const setTransferWindowDaysForCurrentOwner = (days: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* setTransferWindowDays(owner.id, days)
  })

export const confirmTransferForCurrentOwner = (outflowId: string, inflowId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* confirmTransfer(owner.id, outflowId, inflowId)
  })

export const rejectTransferForCurrentOwner = (outflowId: string, inflowId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* rejectTransfer(owner.id, outflowId, inflowId)
  })

export const linkTransferForCurrentOwner = (firstId: string, secondId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* linkTransfer(owner.id, firstId, secondId)
  })

export const unlinkTransferForCurrentOwner = (transactionId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* unlinkTransfer(owner.id, transactionId)
  })
