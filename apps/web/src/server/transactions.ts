import {
  AccountId,
  CategoryId,
  CategoryKind,
  ImportId,
  OwnerId,
  RuleId,
  TransactionId,
  TransactionNotFound,
  TransactionSource,
  decodeTransactionDetails,
  findDiscrepancies,
  fitsDirection,
  normaliseDescription,
} from "@ballast/core"
import type { CategoryReason, Transaction } from "@ballast/core"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql/SqlClient"
import { getAccount } from "./accounts.ts"
import { listCategories } from "./categories.ts"
import { listCheckpoints } from "./checkpoints.ts"
import { listHoldings } from "./holdings.ts"
import { listImports } from "./imports.ts"
import { CurrentOwner } from "./owners.ts"
import { listRules } from "./rules.ts"

const TransactionRow = Schema.Struct({
  id: TransactionId,
  ownerId: OwnerId,
  accountId: AccountId,
  date: Schema.String,
  amountCents: Schema.BigIntFromString,
  description: Schema.String,
  source: TransactionSource,
  importId: Schema.NullOr(ImportId),
  notes: Schema.NullOr(Schema.String),
  categoryId: Schema.NullOr(CategoryId),
  categorySource: Schema.NullOr(Schema.Literals(["rule", "manual"])),
  categoryRuleId: Schema.NullOr(RuleId),
})

const reasonOf = (source: "rule" | "manual" | null, ruleId: RuleId | null): CategoryReason => {
  if (source === "rule") return { source, ruleId }
  return { source: source ?? "none" }
}

export const decodeRows = (rows: unknown) =>
  Schema.decodeUnknownEffect(Schema.Array(TransactionRow))(rows).pipe(
    Effect.orDie,
    Effect.map((decoded) =>
      decoded.map(({ date, amountCents, categorySource, categoryRuleId, ...row }): Transaction => ({
        ...row,
        categoryReason: reasonOf(categorySource, categoryRuleId),
        date: Temporal.PlainDate.from(date),
        amount: { cents: amountCents, currency: "EUR" },
      })),
    ),
  )

/** The `category_source` column for a reason. */
export const storedSource = (reason: CategoryReason) =>
  reason.source === "none" ? null : reason.source

/** The `category_rule_id` column for a reason. */
export const storedRuleId = (reason: CategoryReason) =>
  reason.source === "rule" ? reason.ruleId : null

/** Postgres would hand back a `date` as a JS Date, so it's read as ISO text. */
export const columns = `id, owner_id AS "ownerId", account_id AS "accountId", date::text AS date,
  amount_cents::text AS "amountCents", description, source, import_id AS "importId", notes,
  category_id AS "categoryId", category_source AS "categorySource",
  category_rule_id AS "categoryRuleId"`

export const asTransactionId = (transactionId: string) =>
  Effect.fromOption(Schema.decodeUnknownOption(TransactionId)(transactionId)).pipe(
    Effect.mapError(() => new TransactionNotFound({ transactionId })),
  )

/** The one Transaction a write affected, or `TransactionNotFound`. */
const affected = (transactionId: string, rows: readonly Transaction[]) => {
  const [transaction] = rows
  return transaction === undefined
    ? Effect.fail(new TransactionNotFound({ transactionId }))
    : Effect.succeed(transaction)
}

/**
 * Records a Transaction the Owner entered by hand on one of their Accounts.
 * Fails with `InvalidTransaction` when the details break a rule, and with
 * `AccountNotFound` when the Account isn't the Owner's.
 */
export const addManualTransaction = (ownerId: OwnerId, accountId: string, input: unknown) =>
  Effect.gen(function* () {
    const details = yield* Effect.fromResult(decodeTransactionDetails(input))
    const account = yield* getAccount(ownerId, accountId)
    const sql = yield* SqlClient
    const rows = yield* decodeRows(
      yield* sql`
        INSERT INTO transaction
          (owner_id, account_id, date, amount_cents, description, description_key, source)
        VALUES (${ownerId}, ${account.id}, ${details.date.toString()},
                ${details.amount.cents.toString()}, ${details.description},
                ${normaliseDescription(details.description)}, 'manual')
        RETURNING ${sql.literal(columns)}
      `,
    )
    const [transaction] = rows
    if (transaction === undefined) return yield* Effect.die("INSERT … RETURNING gave no row")
    return transaction
  })

/**
 * Replaces the date, amount, direction and description of one of the
 * Owner's manual Transactions. Imported Transactions can't be edited this way. A Category the new direction
 * doesn't fit is cleared.
 */
export const editManualTransaction = (ownerId: OwnerId, transactionId: string, input: unknown) =>
  Effect.gen(function* () {
    const details = yield* Effect.fromResult(decodeTransactionDetails(input))
    const id = yield* asTransactionId(transactionId)
    const sql = yield* SqlClient
    return yield* sql
      .withTransaction(
        Effect.gen(function* () {
          // Lock first and read the Category afterwards: a join in the locking
          // statement would miss one set while it waited for the lock.
          yield* sql`
            SELECT id FROM transaction WHERE owner_id = ${ownerId} AND id = ${id} FOR UPDATE
          `
          const [current] = yield* sql<{ kind: string }>`
            SELECT c.kind FROM transaction t
            JOIN category c ON c.owner_id = t.owner_id AND c.id = t.category_id
            WHERE t.owner_id = ${ownerId} AND t.id = ${id}
          `
          const keepsCategory =
            current === undefined ||
            fitsDirection(Schema.decodeUnknownSync(CategoryKind)(current.kind), details.amount)
          const rows = yield* decodeRows(
            yield* sql`
              UPDATE transaction
              SET date = ${details.date.toString()},
                  amount_cents = ${details.amount.cents.toString()},
                  description = ${details.description},
                  description_key = ${normaliseDescription(details.description)},
                  category_id = CASE WHEN ${keepsCategory}::boolean THEN category_id END,
                  category_source = CASE WHEN ${keepsCategory}::boolean THEN category_source END,
                  category_rule_id = CASE WHEN ${keepsCategory}::boolean THEN category_rule_id END,
                  updated_at = now()
              WHERE owner_id = ${ownerId} AND id = ${id} AND source = 'manual'
              RETURNING ${sql.literal(columns)}
            `,
          )
          return yield* affected(transactionId, rows)
        }),
      )
      .pipe(Effect.catchTag("SqlError", Effect.die))
  })

/**
 * Deletes one of the Owner's Transactions, manual or imported. An imported
 * line deleted this way can be imported again.
 */
export const deleteTransaction = (ownerId: OwnerId, transactionId: string) =>
  Effect.gen(function* () {
    const id = yield* asTransactionId(transactionId)
    const sql = yield* SqlClient
    const rows = yield* decodeRows(
      yield* sql`
        DELETE FROM transaction
        WHERE owner_id = ${ownerId} AND id = ${id}
        RETURNING ${sql.literal(columns)}
      `,
    )
    yield* affected(transactionId, rows)
  })

/** The Transactions on one of the Owner's Accounts, newest first. */
export const listTransactions = (ownerId: OwnerId, accountId: AccountId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient
    const transactions: readonly Transaction[] = yield* decodeRows(
      yield* sql`
        SELECT ${sql.literal(columns)}
        FROM transaction
        WHERE owner_id = ${ownerId} AND account_id = ${accountId}
        ORDER BY date DESC, created_at DESC, id
      `,
    )
    return transactions
  })

/**
 * One of the current Owner's Accounts, with its balance, its Transactions,
 * its Import history, any Balance Discrepancies and, for an Investment, its Holdings.
 */
export const accountLedgerOfCurrentOwner = (accountId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    const account = yield* getAccount(owner.id, accountId)
    const transactions = yield* listTransactions(owner.id, account.id)
    const categories = yield* listCategories(owner.id)
    const rules = yield* listRules(owner.id)
    const holdings = yield* listHoldings(owner.id, account.id)
    const imports = yield* listImports(owner.id, account.id)
    const discrepancies = findDiscrepancies(
      yield* listCheckpoints(owner.id, account.id),
      transactions,
    )
    return { account, transactions, categories, rules, holdings, imports, discrepancies }
  })

export const addManualTransactionForCurrentOwner = (accountId: string, input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    return yield* addManualTransaction(owner.id, accountId, input)
  })

export const editManualTransactionForCurrentOwner = (transactionId: string, input: unknown) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    return yield* editManualTransaction(owner.id, transactionId, input)
  })

export const deleteTransactionForCurrentOwner = (transactionId: string) =>
  Effect.gen(function* () {
    const owner = yield* CurrentOwner
    yield* deleteTransaction(owner.id, transactionId)
  })
