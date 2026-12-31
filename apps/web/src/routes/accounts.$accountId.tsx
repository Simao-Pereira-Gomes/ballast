import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { AccountLedgerPage } from "../components/transactions/account-ledger-page.tsx"
import { archiveAccount, changeAccount, unarchiveAccount } from "../server/functions/accounts.ts"
import { setCategory, setEssential } from "../server/functions/categories.ts"
import { acceptProposedRule } from "../server/functions/rules.ts"
import { addHolding, changeHolding, removeHolding } from "../server/functions/holdings.ts"
import { importStatement, undoImport } from "../server/functions/imports.ts"
import { linkTransfer, unlinkTransfer } from "../server/functions/transfers.ts"
import {
  addTransaction,
  deleteTransaction,
  editTransaction,
  getAccountLedger,
} from "../server/functions/transactions.ts"

export const Route = createFileRoute("/accounts/$accountId")({
  loader: ({ params }) => getAccountLedger({ data: { accountId: params.accountId } }),
  component: AccountLedgerRoute,
})

function AccountLedgerRoute() {
  const { account, transactions, categories, rules, holdings, imports, discrepancies, transfers } =
    Route.useLoaderData()
  const router = useRouter()
  const add = useServerFn(addTransaction)
  const edit = useServerFn(editTransaction)
  const remove = useServerFn(deleteTransaction)
  const categoriseFn = useServerFn(setCategory)
  const setEssentialFn = useServerFn(setEssential)
  const acceptRule = useServerFn(acceptProposedRule)
  const importFile = useServerFn(importStatement)
  const undo = useServerFn(undoImport)
  const change = useServerFn(changeAccount)
  const archive = useServerFn(archiveAccount)
  const unarchive = useServerFn(unarchiveAccount)
  const addHoldingFn = useServerFn(addHolding)
  const changeHoldingFn = useServerFn(changeHolding)
  const removeHoldingFn = useServerFn(removeHolding)
  const link = useServerFn(linkTransfer)
  const unlink = useServerFn(unlinkTransfer)

  const refreshAfter = async <R extends { readonly ok: boolean; readonly reason?: string }>(
    result: R,
  ): Promise<R> => {
    if (result.ok || result.reason === "gone") await router.invalidate()
    return result
  }

  return (
    <AccountLedgerPage
      account={account}
      transactions={transactions}
      categories={categories}
      rules={rules}
      holdings={holdings}
      imports={imports}
      discrepancies={discrepancies}
      transfers={transfers}
      onLinkTransfer={async (transaction, otherId) =>
        refreshAfter(await link({ data: { transactionId: transaction.id, otherId } }))
      }
      onUnlinkTransfer={async (transaction) =>
        refreshAfter(await unlink({ data: { transactionId: transaction.id } }))
      }
      onAdd={async (details) =>
        refreshAfter(await add({ data: { accountId: account.id, ...details } }))
      }
      onEdit={async (transaction, details) =>
        refreshAfter(await edit({ data: { transactionId: transaction.id, ...details } }))
      }
      onDelete={async (transaction) =>
        refreshAfter(await remove({ data: { transactionId: transaction.id } }))
      }
      onCategorise={async (transaction, categoryId) => {
        return refreshAfter(
          await categoriseFn({ data: { transactionId: transaction.id, categoryId } }),
        )
      }}
      onAcceptRule={async (details) => refreshAfter(await acceptRule({ data: details }))}
      onSetEssential={async (transaction, essential) =>
        refreshAfter(await setEssentialFn({ data: { transactionId: transaction.id, essential } }))
      }
      onImport={async (file) => {
        const data = new FormData()
        data.set("accountId", account.id)
        data.set("file", file)
        return refreshAfter(await importFile({ data }))
      }}
      onUndoImport={async (imported) =>
        refreshAfter(await undo({ data: { importId: imported.id } }))
      }
      onAddHolding={async (details) =>
        refreshAfter(await addHoldingFn({ data: { accountId: account.id, ...details } }))
      }
      onChangeHolding={async (holding, details) =>
        refreshAfter(await changeHoldingFn({ data: { holdingId: holding.id, ...details } }))
      }
      onRemoveHolding={async (holding) =>
        refreshAfter(await removeHoldingFn({ data: { holdingId: holding.id } }))
      }
      onChangeAccount={async ({ currency: _currency, ...changes }) =>
        refreshAfter(await change({ data: { accountId: account.id, ...changes } }))
      }
      onArchive={async () => {
        await archive({ data: { accountId: account.id } })
        await router.invalidate()
      }}
      onUnarchive={async () => {
        await unarchive({ data: { accountId: account.id } })
        await router.invalidate()
      }}
    />
  )
}
