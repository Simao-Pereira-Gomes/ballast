import {
  TransactionId,
  TransferNotAllowed,
  normaliseDescription,
  rememberTransfer,
  suggestTransfers,
} from "@ballast/core"
import type { OwnerId, Transaction } from "@ballast/core"
import { Effect, Option, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { getAccount } from "./accounts.ts"
import { listMatchSuggestions } from "./matches.ts"
import { CurrentOwner } from "./owners.ts"
import { columns, decodeRows } from "./transactions.ts"
import {
  insertTransfer,
  listRejectedTransfers,
  listTransfers,
  saveRememberedTransfer,
} from "./transfer-links.ts"
import {
  getTransferWindowDays,
  linesWaitingOnSuggestion,
  listActiveTransactions,
  listTransferSuggestions,
} from "./transfers.ts"

/**
 * Runs `act` on one of the Owner's lines that has no Category of their own,
 * locked so two decisions can't both act on it. Fails with `TransferNotAllowed`
 * if it is in a Transfer or a suggested Match; `act` sees the Transfer
 * suggestions.
 */
const withOpenLine = <A, E, R>(
  ownerId: OwnerId,
  transactionId: string,
  act: (
    line: Transaction,
    suggestions: Effect.Success<ReturnType<typeof listTransferSuggestions>>,
  ) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const refused = new TransferNotAllowed()
    const id = Schema.decodeUnknownOption(TransactionId)(transactionId)
    if (Option.isNone(id)) return yield* refused
    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const [line] = yield* decodeRows(
            yield* sql`
              SELECT ${sql.literal(columns)} FROM transaction
              WHERE owner_id = ${ownerId} AND id = ${id.value}
                AND (category_id IS NULL OR category_source = 'rule')
              FOR UPDATE
            `,
          )
          if (line === undefined) return yield* refused
          const legs = (yield* listTransfers(ownerId)).flatMap((t) => [t.outflowId, t.inflowId])
          const matching = linesWaitingOnSuggestion(yield* listMatchSuggestions(ownerId), [])
          if (legs.includes(line.id) || matching.has(line.id)) return yield* refused
          return yield* act(line, yield* listTransferSuggestions(ownerId))
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/**
 * The line the Account already has that can be the other side: unlinked, within
 * the day window, closest first and the bank's before the Owner's.
 */
const existingOtherSide = (ownerId: OwnerId, line: Transaction, accountId: string) =>
  Effect.gen(function* () {
    const others = (yield* listActiveTransactions(ownerId)).filter((t) => t.accountId === accountId)
    const byId = new Map(others.map((t) => [t.id, t]))
    const found = suggestTransfers(
      [line, ...others],
      yield* listRejectedTransfers(ownerId),
      yield* getTransferWindowDays(ownerId),
      yield* listTransfers(ownerId),
    ).flatMap(({ outflowId, inflowId, daysApart }) => {
      const other = byId.get(outflowId) ?? byId.get(inflowId)
      return other === undefined ? [] : [{ other, daysApart }]
    })
    const [first] = found.toSorted(
      (a, b) =>
        a.daysApart - b.daysApart ||
        Number(a.other.source === "manual") - Number(b.other.source === "manual"),
    )
    return first?.other
  })

/** Adds the opposite of a line on another Account, marked to go when its Transfer does. */
const addOtherSide = (ownerId: OwnerId, line: Transaction, accountId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const [added] = yield* sql<{ id: string }>`
      INSERT INTO transaction
        (owner_id, account_id, date, amount_cents, description, description_key, source,
         added_for_transfer)
      VALUES (${ownerId}, ${accountId}, ${line.date.toString()},
              ${(-line.amount.cents).toString()}, ${line.description},
              ${normaliseDescription(line.description)}, 'manual', true)
      RETURNING id
    `
    if (added === undefined) return yield* Effect.die("INSERT … RETURNING gave no row")
    return added
  })

/**
 * Says a line is a Transfer with another of the Owner's Accounts: links it with
 * the line that Account already has for it, or adds the opposite manual
 * Transaction there, and remembers the answer for lines like it. Fails with
 * `AccountNotFound` when the Account isn't the Owner's, and with
 * `TransferNotAllowed` when it is the line's own or Archived, or the line isn't
 * free.
 */
export const transferToAccount = (ownerId: OwnerId, transactionId: string, accountId: string) =>
  withOpenLine(ownerId, transactionId, (line, suggestions) =>
    Effect.gen(function* () {
      const account = yield* getAccount(ownerId, accountId)
      const own = yield* getAccount(ownerId, line.accountId).pipe(Effect.orDie)
      if (account.archived || own.archived || account.id === own.id || line.amount.cents === 0n) {
        return yield* new TransferNotAllowed()
      }
      const existing = yield* existingOtherSide(ownerId, line, account.id)
      // A line suggested with some other Account waits for that decision first.
      if (existing === undefined && linesWaitingOnSuggestion([], suggestions).has(line.id)) {
        return yield* new TransferNotAllowed()
      }
      const other = existing ?? (yield* addOtherSide(ownerId, line, account.id))
      const [outflowId, inflowId] =
        line.amount.cents < 0n ? [line.id, other.id] : [other.id, line.id]
      yield* insertTransfer(ownerId, outflowId, inflowId)
      return yield* saveRememberedTransfer(ownerId, rememberTransfer(line, account.id))
    }),
  )

/** Says a line is not the Transfer suggested for it; lines like it still are. */
export const dismissTransferSuggestion = (ownerId: OwnerId, transactionId: string) =>
  withOpenLine(ownerId, transactionId, (line, suggestions) =>
    Effect.gen(function* () {
      if (linesWaitingOnSuggestion([], suggestions).has(line.id)) {
        yield* new TransferNotAllowed()
      }
      const sql = yield* SqlClient
      yield* sql`
        INSERT INTO dismissed_transfer_suggestion (owner_id, transaction_id)
        VALUES (${ownerId}, ${line.id})
        ON CONFLICT DO NOTHING
      `
    }),
  )

export const transferToAccountForCurrentOwner = (transactionId: string, accountId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* transferToAccount(owner.id, transactionId, accountId)
  })

export const dismissTransferSuggestionForCurrentOwner = (transactionId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* dismissTransferSuggestion(owner.id, transactionId)
  })
