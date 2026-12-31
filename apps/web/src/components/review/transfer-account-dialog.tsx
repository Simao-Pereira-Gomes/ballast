import type { Transaction } from "@ballast/core"
import { useState } from "react"
import type { SubmitEvent } from "react"
import { sheetContentClassName, sheetHandleClassName } from "@/components/shell/sheet.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { Label } from "@/components/ui/label.tsx"
import { m } from "@/paraglide/messages.js"
import { formatMoney } from "@/ui/format.ts"

/**
 * Chooses the Account on the other side of a line that has no line there, or
 * asks to open a new one.
 */
export function TransferAccountDialog({
  line,
  accounts,
  chosen,
  open,
  onOpenChange,
  onChoose,
  onSubmit,
  onNewAccount,
  onCloseAutoFocus,
}: Readonly<{
  /** Kept while the dialog closes, so its content doesn't change mid-animation. */
  line: Transaction | undefined
  accounts: readonly { id: string; name: string }[]
  chosen: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (accountId: string) => void
  onSubmit: (line: Transaction, accountId: string) => Promise<unknown>
  onNewAccount: () => void
  onCloseAutoFocus: (event: Event) => void
}>) {
  const [saving, setSaving] = useState(false)
  if (line === undefined) return null
  const others = accounts.filter((account) => account.id !== line.accountId)

  const submit = async (event: SubmitEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await onSubmit(line, chosen)
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        closeLabel={m.close()}
        className={sheetContentClassName}
      >
        <div aria-hidden className={sheetHandleClassName} />
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-bold">{m.transfer_account_title()}</DialogTitle>
          <DialogDescription>
            {m.transfer_account_description({
              description: line.description,
              amount: formatMoney(line.amount),
            })}
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={(event) => void submit(event)}>
          {others.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="transfer-account">{m.transfer_account_field()}</Label>
              <select
                id="transfer-account"
                value={chosen}
                onChange={(event) => {
                  onChoose(event.target.value)
                }}
                className="h-12 w-full rounded-2xl bg-secondary px-4 text-base"
              >
                <option value="">{m.transfer_account_choose()}</option>
                {others.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl"
            onClick={onNewAccount}
          >
            {m.transfer_account_new()}
          </Button>
          <Button
            type="submit"
            disabled={saving || !others.some((account) => account.id === chosen)}
            className="h-12 w-full rounded-2xl text-base font-semibold"
          >
            {m.review_transfer_confirm()}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
