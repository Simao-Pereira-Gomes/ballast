import { directionOf, isRefund, resolveEssential } from "@ballast/core"
import type {
  AccountSummary,
  BalanceDiscrepancy,
  CategorisationRule,
  Category,
  CategoryId,
  CategoryReason,
  Holding,
  Import,
  RuleDetails,
  Transaction,
} from "@ballast/core"
import { Link } from "@tanstack/react-router"
import {
  Archive,
  ChevronLeft,
  FileUp,
  Pencil,
  Plus,
  ReceiptText,
  TriangleAlert,
} from "lucide-react"
import { useRef, useState } from "react"
import { AccountDialog } from "@/components/accounts/account-dialog.tsx"
import type { AccountFormDetails, AccountOutcome } from "@/components/accounts/account-dialog.tsx"
import { AccountSummaryLine } from "@/components/accounts/account-summary-line.tsx"
import { RoleDot } from "@/components/accounts/role-dot.tsx"
import type {
  HoldingFormDetails,
  HoldingOutcome,
  RemoveOutcome,
} from "@/components/holdings/holding-dialog.tsx"
import { HoldingsSection } from "@/components/holdings/holdings-section.tsx"
import { ImportDialog } from "@/components/statement-import/import-dialog.tsx"
import type { ImportOutcome } from "@/components/statement-import/import-dialog.tsx"
import { ImportHistory } from "@/components/statement-import/import-history.tsx"
import type { UndoOutcome } from "@/components/statement-import/import-history.tsx"
import { CompactEmpty } from "@/components/shell/compact-empty.tsx"
import { SearchField } from "@/components/shell/search-field.tsx"
import { Button } from "@/components/ui/button.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import { accountFigures } from "@/ui/account-figures.ts"
import type { LineTransfer } from "@/server/functions/transfers.ts"
import { categoryPath } from "@/ui/category-names.ts"
import { fold } from "@/ui/filter-categories.ts"
import { transactionTerms } from "@/ui/transaction-terms.ts"
import { formatDay, formatMoney } from "@/ui/format.ts"
import { RuleOffer } from "@/components/rules/rule-offer.tsx"
import type { CategoriseOutcome } from "@/components/rules/rule-offer.tsx"
import type { RuleOutcome } from "@/components/rules/rule-dialog.tsx"
import type { RuleFormDetails } from "@/server/functions/rules.ts"
import { CategoryPicker } from "./category-picker.tsx"
import { TransactionDialog } from "./transaction-dialog.tsx"
import { TransferLinkDialog } from "./transfer-link-dialog.tsx"
import type {
  DeleteOutcome,
  TransactionDialogMode,
  TransactionFormDetails,
  TransactionOutcome,
} from "./transaction-dialog.tsx"

/**
 * One Account: its balance, computed from its Transactions, and the
 * Transactions themselves, newest first. A bank export can be imported into
 * an active Account. Manual Transactions can be edited and deleted, imported
 * ones only deleted; the ways to add one mirror the Accounts page. An Investment
 * also shows its Valuation and Holdings. The Account itself can be edited
 * and archived, and an archived one unarchived. Above the Transactions, a
 * collapsed Import history lists each Import, which can be undone.
 */
export function AccountLedgerPage({
  account,
  transactions,
  categories,
  rules,
  holdings,
  imports,
  discrepancies,
  transfers,
  onLinkTransfer,
  onUnlinkTransfer,
  onAdd,
  onEdit,
  onDelete,
  onCategorise,
  onAcceptRule,
  onSetEssential,
  onImport,
  onUndoImport,
  onAddHolding,
  onChangeHolding,
  onRemoveHolding,
  onChangeAccount,
  onArchive,
  onUnarchive,
}: Readonly<{
  account: AccountSummary
  transactions: readonly Transaction[]
  categories: readonly Category[]
  rules: readonly CategorisationRule[]
  holdings: readonly Holding[]
  imports: readonly Import[]
  discrepancies: readonly BalanceDiscrepancy[]
  transfers: readonly LineTransfer[]
  onLinkTransfer: (transaction: Transaction, otherId: string) => Promise<{ readonly ok: boolean }>
  onUnlinkTransfer: (transaction: Transaction) => Promise<{ readonly ok: boolean }>
  onAddHolding: (details: HoldingFormDetails) => Promise<HoldingOutcome>
  onChangeHolding: (holding: Holding, details: HoldingFormDetails) => Promise<HoldingOutcome>
  onRemoveHolding: (holding: Holding) => Promise<RemoveOutcome>
  onAdd: (details: TransactionFormDetails) => Promise<TransactionOutcome>
  onEdit: (transaction: Transaction, details: TransactionFormDetails) => Promise<TransactionOutcome>
  onDelete: (transaction: Transaction) => Promise<DeleteOutcome>
  onCategorise: (
    transaction: Transaction,
    categoryId: CategoryId | null,
  ) => Promise<CategoriseOutcome>
  onAcceptRule: (details: RuleFormDetails) => Promise<RuleOutcome>
  onSetEssential: (
    transaction: Transaction,
    essential: boolean | null,
  ) => Promise<{ readonly ok: boolean }>
  onImport: (file: File) => Promise<ImportOutcome>
  onUndoImport: (imported: Import) => Promise<UndoOutcome>
  onChangeAccount: (details: AccountFormDetails) => Promise<AccountOutcome>
  onArchive: () => Promise<void>
  onUnarchive: () => Promise<void>
}>) {
  // Holdings only exist on Investments: the database won't let an Account with Holdings change Role.
  const investment = account.role === "investment"
  const [dialogOpen, setDialogOpen] = useState(false)
  const [accountDialogOpen, setAccountDialogOpen] = useState(false)
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [unarchiving, setUnarchiving] = useState(false)
  const [mode, setMode] = useState<TransactionDialogMode>({ kind: "add" })
  const [alreadyGone, setAlreadyGone] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [categorising, setCategorising] = useState<Transaction>()
  const [notSaved, setNotSaved] = useState<"category" | "essential">()
  const [ruleOffer, setRuleOffer] = useState<RuleDetails | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linking, setLinking] = useState<Transaction>()
  const [transferGone, setTransferGone] = useState(false)
  const [query, setQuery] = useState("")
  const wanted = fold(query.trim())
  const shown = transactions.filter((transaction) =>
    [
      transaction.description,
      transaction.notes ?? "",
      transaction.categoryId === null ? "" : categoryPath(categories, transaction.categoryId),
    ].some((text) => fold(text).includes(wanted)),
  )
  const transferOf = new Map(transfers.map((transfer) => [transfer.transactionId, transfer]))
  const opener = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  /** Remembers what opened a dialog, so focus can return there when it closes. */
  const rememberOpener = () => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  const openDialog = (next: TransactionDialogMode) => {
    rememberOpener()
    setMode(next)
    setAlreadyGone(false)
    setDialogOpen(true)
  }

  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    if (opener.current?.isConnected === true) opener.current.focus()
    else heading.current?.focus()
  }

  const startAdding = () => {
    openDialog({ kind: "add" })
  }

  const startImporting = () => {
    rememberOpener()
    setImportDialogOpen(true)
  }

  const startEditingAccount = () => {
    rememberOpener()
    setAccountDialogOpen(true)
  }

  const unarchive = async () => {
    setUnarchiving(true)
    try {
      await onUnarchive()
    } finally {
      setUnarchiving(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <Link
        to="/"
        className="-ml-1 inline-flex items-center gap-1 rounded-lg text-sm font-medium text-muted-foreground outline-ring hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {m.accounts_title()}
      </Link>

      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 ref={heading} tabIndex={-1} className="truncate text-title outline-none">
            {account.name}
          </h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <RoleDot role={account.role} className="size-2.5" />
            <AccountSummaryLine account={account} />
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="secondary"
            aria-label={m.edit_account()}
            className="size-12 rounded-2xl"
            onClick={startEditingAccount}
          >
            <Pencil aria-hidden />
          </Button>
          {!account.archived && (
            <Button
              variant="secondary"
              aria-label={m.import_statement()}
              className="h-12 rounded-2xl max-md:size-12 md:px-5 md:text-base md:font-semibold"
              onClick={startImporting}
            >
              <FileUp aria-hidden />
              <span className="max-md:sr-only">{m.import_statement()}</span>
            </Button>
          )}
          <Button
            className="hidden h-12 rounded-2xl px-5 text-base font-semibold shadow-sm md:inline-flex"
            onClick={startAdding}
          >
            <Plus aria-hidden />
            {m.add_transaction()}
          </Button>
        </div>
      </div>

      {account.archived && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground">
          <Archive className="size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">{m.account_archived_notice()}</p>
          <Button
            variant="outline"
            disabled={unarchiving}
            className="h-10 rounded-xl"
            onClick={() => void unarchive()}
          >
            {unarchiving ? m.unarchiving_account() : m.unarchive_account()}
          </Button>
        </div>
      )}

      {discrepancies.length > 0 && (
        <section
          aria-labelledby="discrepancy-heading"
          className="mt-6 rounded-2xl bg-destructive/10 p-4 text-sm"
        >
          <h2
            id="discrepancy-heading"
            className="flex items-center gap-2 font-semibold text-destructive"
          >
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {m.balance_discrepancy_title()}
          </h2>
          <p className="mt-1">{m.balance_discrepancy_body()}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {discrepancies.map((discrepancy) => (
              <li key={discrepancy.date.toString()}>
                {m.balance_discrepancy_item({
                  date: formatDay(discrepancy.date),
                  stated: formatMoney(discrepancy.stated),
                  computed: formatMoney(discrepancy.computed),
                  difference: formatMoney(discrepancy.difference),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {accountFigures(account).map((figure) => (
          <section
            key={figure.key}
            aria-labelledby={`${figure.key}-heading`}
            className="rounded-3xl bg-card p-5 shadow-sm"
          >
            <h2 id={`${figure.key}-heading`} className="text-sm font-medium text-muted-foreground">
              {figure.label}
            </h2>
            <p className="mt-1 text-3xl font-bold tabular-nums">{formatMoney(figure.value)}</p>
          </section>
        ))}
      </div>

      {investment && (
        <HoldingsSection
          holdings={holdings}
          onAdd={onAddHolding}
          onChange={onChangeHolding}
          onRemove={onRemoveHolding}
        />
      )}

      <ImportHistory imports={imports} onUndo={onUndoImport} />

      <section aria-labelledby="transactions-heading" className="mt-8">
        {/* Beside Holdings the section needs a visible heading; alone, the page title is enough. */}
        {investment ? (
          <h2 id="transactions-heading" className="mb-4 text-xl font-bold">
            {m.transactions_heading()}
          </h2>
        ) : (
          <h2 id="transactions-heading" className="sr-only">
            {m.account_transactions()}
          </h2>
        )}
        <output className="block">
          {alreadyGone && (
            <p className="mb-4 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground">
              {m.transaction_already_deleted()}
            </p>
          )}
          {transferGone && (
            <p className="mb-4 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground">
              {m.transfer_gone()}
            </p>
          )}
          {notSaved !== undefined && (
            <p className="mb-4 rounded-2xl bg-secondary px-5 py-3 text-sm text-secondary-foreground">
              {notSaved === "category" ? m.category_not_saved() : m.essential_not_saved()}
            </p>
          )}
        </output>
        {transactions.length > 0 && (
          <SearchField
            label={m.transactions_filter()}
            value={query}
            onChange={setQuery}
            className="mb-3 bg-card dark:bg-card"
          />
        )}
        {transactions.length > 0 && shown.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {m.transactions_no_match()}
          </p>
        )}
        {transactions.length === 0 && investment ? (
          <CompactEmpty
            icon={<ReceiptText className="size-5" aria-hidden />}
            title={m.no_transactions_title()}
            body={transactionTerms(account.role).emptyBody()}
          />
        ) : transactions.length === 0 ? (
          <div className="mx-auto mt-10 max-w-md text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
              <ReceiptText className="size-7" aria-hidden />
            </div>
            <p className="mt-4 text-xl font-bold">{m.no_transactions_title()}</p>
            <p className="mt-2 text-muted-foreground">
              {transactionTerms(account.role).emptyBody()}
            </p>
          </div>
        ) : shown.length === 0 ? null : (
          <ul className="divide-y divide-border overflow-hidden rounded-3xl bg-card shadow-sm">
            {shown.map((transaction) => (
              <li key={transaction.id}>
                <TransactionRow
                  transaction={transaction}
                  categories={categories}
                  rules={rules}
                  transfer={transferOf.get(transaction.id)}
                  onLink={() => {
                    rememberOpener()
                    setTransferGone(false)
                    setLinking(transaction)
                    setLinkOpen(true)
                  }}
                  onUnlink={async () => {
                    setTransferGone(false)
                    // The button goes with the Transfer, so focus moves to the page title.
                    const outcome = await onUnlinkTransfer(transaction)
                    setTransferGone(!outcome.ok)
                    heading.current?.focus()
                  }}
                  onCategorise={() => {
                    rememberOpener()
                    setNotSaved(undefined)
                    setCategorising(transaction)
                    setPickerOpen(true)
                  }}
                  onOpen={() => {
                    openDialog({
                      kind: transaction.source === "manual" ? "edit" : "imported",
                      transaction,
                    })
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Button
        aria-label={m.add_transaction()}
        className="fixed right-5 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg md:hidden [&_svg:not([class*='size-'])]:size-7"
        onClick={startAdding}
      >
        <Plus aria-hidden />
      </Button>

      <CategoryPicker
        open={pickerOpen}
        // The latest copy, so a change made while the picker is open shows in it.
        transaction={transactions.find((t) => t.id === categorising?.id) ?? categorising}
        categories={categories}
        onOpenChange={setPickerOpen}
        onChoose={async (transaction, categoryId) => {
          const outcome = await onCategorise(transaction, categoryId)
          setNotSaved(outcome.ok ? undefined : "category")
          setRuleOffer(outcome.ok ? outcome.value : null)
        }}
        onSetEssential={async (transaction, essential) => {
          const outcome = await onSetEssential(transaction, essential)
          setNotSaved(outcome.ok ? undefined : "essential")
          return outcome
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      />

      <RuleOffer
        proposal={ruleOffer}
        categories={categories}
        onAccept={onAcceptRule}
        onDismiss={() => {
          setRuleOffer(null)
          heading.current?.focus()
        }}
      />

      <TransferLinkDialog
        open={linkOpen}
        transaction={linking}
        candidates={linking === undefined ? [] : (transferOf.get(linking.id)?.candidates ?? [])}
        onOpenChange={setLinkOpen}
        onChoose={async (transaction, otherId) => {
          const outcome = await onLinkTransfer(transaction, otherId)
          setTransferGone(!outcome.ok)
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      />

      <TransactionDialog
        open={dialogOpen}
        role={account.role}
        mode={mode}
        onOpenChange={setDialogOpen}
        onSubmit={(details) =>
          mode.kind === "edit" ? onEdit(mode.transaction, details) : onAdd(details)
        }
        onDelete={onDelete}
        onGone={() => {
          setAlreadyGone(true)
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      />

      <ImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImport={onImport}
        onCloseAutoFocus={onCloseAutoFocus}
      />

      <AccountDialog
        open={accountDialogOpen}
        mode={{ kind: "edit", account, onArchive }}
        onOpenChange={setAccountDialogOpen}
        onSubmit={onChangeAccount}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </main>
  )
}

/** Why a categorised Transaction has its Category. */
const reasonText = (
  reason: CategoryReason,
  rules: readonly CategorisationRule[],
): string | undefined => {
  if (reason.source === "none") return undefined
  if (reason.source === "manual") return m.category_by_hand()
  const rule = rules.find((r) => r.id === reason.ruleId)
  return rule === undefined
    ? m.category_by_deleted_rule()
    : m.category_by_rule({ pattern: rule.pattern })
}

const transferActionClass =
  "rounded-full px-3 py-1 text-xs font-medium text-primary outline-ring hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2"

/**
 * A Transaction line, marked manual or imported, that opens the Transaction,
 * with its Category below as a separate control. A line in a Transfer says so
 * and can undo it; one that another Account's line balances can be linked.
 */
function TransactionRow({
  transaction,
  categories,
  transfer,
  rules,
  onOpen,
  onCategorise,
  onLink,
  onUnlink,
}: Readonly<{
  transaction: Transaction
  categories: readonly Category[]
  transfer: LineTransfer | undefined
  onLink: () => void
  onUnlink: () => Promise<void>
  rules: readonly CategorisationRule[]
  onOpen: () => void
  onCategorise: () => void
}>) {
  const category = categories.find((c) => c.id === transaction.categoryId)
  const { essential, overridden } = resolveEssential(transaction, category ?? null)
  let flag: string | undefined
  if (essential !== null) {
    flag = essential ? m.category_essential() : m.category_not_essential()
    if (overridden) flag = m.essential_overridden({ flag })
  }
  const descriptionId = `transaction-${transaction.id}-description`
  const counterpart = transfer?.counterpart ?? null
  const [unlinking, setUnlinking] = useState(false)
  const unlink = async () => {
    setUnlinking(true)
    try {
      await onUnlink()
    } finally {
      setUnlinking(false)
    }
  }
  const reason = category === undefined ? undefined : reasonText(transaction.categoryReason, rules)
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-4 px-5 pt-4 pb-2 text-left transition-colors outline-ring hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <div className="min-w-0 flex-1">
          <p id={descriptionId} className="truncate font-semibold">
            {transaction.description}
          </p>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground">
            {formatDay(transaction.date)}
            <span className="rounded-full bg-secondary px-2 text-xs leading-5 font-medium text-secondary-foreground">
              {transaction.source === "manual" ? m.source_manual() : m.source_import()}
            </span>
            {counterpart !== null && (
              <span className="rounded-full bg-primary/10 px-2 text-xs leading-5 font-medium text-primary">
                {m.transfer_badge()}
              </span>
            )}
            {counterpart === null && isRefund(transaction, category) && (
              <span className="rounded-full bg-primary/10 px-2 text-xs leading-5 font-medium text-primary">
                {m.transaction_refund()}
              </span>
            )}
          </p>
          {transaction.notes !== null && (
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{transaction.notes}</p>
          )}
        </div>
        <p
          className={cn(
            "shrink-0 font-semibold tabular-nums",
            directionOf(transaction) === "inflow" && "text-primary",
          )}
        >
          {formatMoney(transaction.amount)}
        </p>
      </button>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        {/* A Transfer is neither Revenue nor Expense, so its line isn't asked for a Category. */}
        {(counterpart === null || category !== undefined) && (
          <button
            type="button"
            aria-describedby={descriptionId}
            onClick={onCategorise}
            className={cn(
              "max-w-full rounded-2xl px-3 py-1 text-left text-xs font-medium outline-ring hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2",
              category === undefined
                ? "border border-dashed border-border text-muted-foreground"
                : "bg-secondary text-secondary-foreground",
            )}
          >
            {category === undefined ? m.category_add() : categoryPath(categories, category.id)}
            {flag !== undefined && ` · ${flag}`}
          </button>
        )}
        {reason !== undefined && (
          <span className="min-w-0 truncate text-xs text-muted-foreground">{reason}</span>
        )}
        {counterpart !== null && (
          <>
            <span className="text-xs text-muted-foreground">
              {counterpart.direction === "inflow"
                ? m.transfer_to({ account: counterpart.accountName })
                : m.transfer_from({ account: counterpart.accountName })}
            </span>
            <button
              type="button"
              disabled={unlinking}
              aria-describedby={descriptionId}
              onClick={() => void unlink()}
              className={transferActionClass}
            >
              {m.transfer_undo()}
            </button>
          </>
        )}
        {transfer !== undefined && transfer.candidates.length > 0 && (
          <button
            type="button"
            aria-describedby={descriptionId}
            onClick={onLink}
            className={transferActionClass}
          >
            {m.transfer_link()}
          </button>
        )}
      </div>
    </>
  )
}
