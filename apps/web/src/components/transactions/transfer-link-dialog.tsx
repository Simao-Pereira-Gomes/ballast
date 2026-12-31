import type { Transaction } from "@ballast/core"
import { useState } from "react"
import { sheetContentClassName, sheetHandleClassName } from "@/components/shell/sheet.ts"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx"
import { cn } from "@/lib/utils.ts"
import { m } from "@/paraglide/messages.js"
import type { LineTransfer } from "@/server/functions/transfers.ts"
import { formatDay, formatMoney } from "@/ui/format.ts"

type Candidate = LineTransfer["candidates"][number]

/** Chooses the other side of a Transfer among the lines that balance one Transaction. */
export function TransferLinkDialog({
  transaction,
  candidates,
  open,
  onOpenChange,
  onChoose,
  onCloseAutoFocus,
}: Readonly<{
  /** Kept while the dialog closes, so its content doesn't change mid-animation. */
  transaction: Transaction | undefined
  candidates: readonly Candidate[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (transaction: Transaction, otherId: string) => Promise<unknown>
  onCloseAutoFocus: (event: Event) => void
}>) {
  const [saving, setSaving] = useState(false)
  if (transaction === undefined) return null

  const choose = async (otherId: string) => {
    setSaving(true)
    try {
      await onChoose(transaction, otherId)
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
        className={cn(sheetContentClassName, "flex max-h-[92dvh] flex-col gap-4 overflow-hidden")}
      >
        <div aria-hidden className={sheetHandleClassName} />
        <DialogHeader className="text-left">
          <DialogTitle className="text-2xl font-bold">{m.transfer_link_title()}</DialogTitle>
          <DialogDescription>
            {m.transfer_link_description({
              description: transaction.description,
              amount: formatMoney(transaction.amount),
            })}
          </DialogDescription>
        </DialogHeader>
        <ul className="min-h-0 space-y-2 overflow-y-auto">
          {candidates.map((candidate) => (
            <li key={candidate.id}>
              <button
                type="button"
                disabled={saving}
                onClick={() => void choose(candidate.id)}
                className="block w-full rounded-2xl bg-secondary px-4 py-3 text-left outline-ring hover:bg-primary/10 focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <span className="block truncate font-semibold">{candidate.description}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {formatDay(candidate.date)} · {candidate.accountName}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
