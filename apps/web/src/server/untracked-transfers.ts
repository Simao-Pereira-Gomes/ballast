import {
  TransactionId,
  TransferNotAllowed,
  normaliseDescription,
  rememberTransfer,
} from "@ballast/core"
import type { OwnerId } from "@ballast/core"
import { Effect, Option, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { getAccount } from "./accounts.ts"
import { listMatchSuggestions } from "./matches.ts"
import { CurrentOwner } from "./owners.ts"
import { columns, decodeRows } from "./transactions.ts"
import { saveRememberedTransfer } from "./transfer-links.ts"
import { listTransferSuggestions, listTransfers } from "./transfers.ts"

/**
 * Runs `act` on one of the Owner's uncategorised lines, locked so two decisions
 * can't both act on it. Fails with `TransferNotAllowed` unless it is waiting
 * on no Transfer or Match.
 */
const withFreeLine = <A, E, R>(
  ownerId: OwnerId,
  transactionId: string,
  act: (line: Effect.Success<ReturnType<typeof decodeRows>>[number]) => Effect.Effect<A, E, R>,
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
              WHERE owner_id = ${ownerId} AND id = ${id.value} AND category_id IS NULL
              FOR UPDATE
            `,
          )
          if (line === undefined) return yield* refused
          const spokenFor = new Set([
            ...(yield* listTransfers(ownerId)).flatMap((t) => [t.outflowId, t.inflowId]),
            ...(yield* listTransferSuggestions(ownerId)).flatMap((s) => [
              s.outflow.id,
              s.inflow.id,
            ]),
            ...(yield* listMatchSuggestions(ownerId)).flatMap((s) => [s.manual.id, s.imported.id]),
          ])
          return spokenFor.has(line.id) ? yield* refused : yield* act(line)
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/**
 * Says a line is a Transfer with another of the Owner's Accounts that has no
 * line for it: adds the opposite manual Transaction there, links the two, and
 * remembers the answer for lines like it. Fails with `AccountNotFound` when
 * the Account isn't the Owner's, and with `TransferNotAllowed` when it is the
 * line's own or Archived, or the line isn't free.
 */
export const transferToAccount = (ownerId: OwnerId, transactionId: string, accountId: string) =>
  withFreeLine(ownerId, transactionId, (line) =>
    Effect.gen(function* () {
      const account = yield* getAccount(ownerId, accountId)
      const own = yield* getAccount(ownerId, line.accountId).pipe(Effect.orDie)
      if (account.archived || own.archived || account.id === own.id || line.amount.cents === 0n) {
        return yield* new TransferNotAllowed()
      }
      const sql = yield* SqlClient
      const [added] = yield* sql<{ id: string }>`
        INSERT INTO transaction
          (owner_id, account_id, date, amount_cents, description, description_key, source)
        VALUES (${ownerId}, ${account.id}, ${line.date.toString()},
                ${(-line.amount.cents).toString()}, ${line.description},
                ${normaliseDescription(line.description)}, 'manual')
        RETURNING id
      `
      if (added === undefined) return yield* Effect.die("INSERT … RETURNING gave no row")
      const [outflow, inflow] = line.amount.cents < 0n ? [line.id, added.id] : [added.id, line.id]
      yield* sql`
        INSERT INTO transfer (owner_id, outflow_id, inflow_id)
        VALUES (${ownerId}, ${outflow}, ${inflow})
      `
      return yield* saveRememberedTransfer(ownerId, rememberTransfer(line, account.id))
    }),
  )

/** Says a line is not the Transfer suggested for it; lines like it still are. */
export const dismissTransferSuggestion = (ownerId: OwnerId, transactionId: string) =>
  withFreeLine(ownerId, transactionId, (line) =>
    Effect.gen(function* () {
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
