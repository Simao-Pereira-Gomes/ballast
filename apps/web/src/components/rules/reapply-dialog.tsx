import { X } from "lucide-react"
import { Toast } from "radix-ui"
import { useState } from "react"
import { sheetContentClassName, sheetHandleClassName } from "@/components/shell/sheet.ts"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog.tsx"
import { m } from "@/paraglide/messages.js"

export interface ReapplyCounts {
  readonly changed: number
  readonly cleared: number
}

type Step =
  | { readonly at: "checking" }
  | { readonly at: "preview"; readonly counts: ReapplyCounts }
  | { readonly at: "applying" }
  | { readonly at: "failed" }

/** How long the result stays up, unless the Owner is pointing at it. */
const toastMilliseconds = 5000

/**
 * Re-applying the Rules to past Transactions: how many would change, then
 * confirm. A toast says how many did.
 */
export function ReapplyDialog({
  onPreview,
  onApply,
}: Readonly<{
  onPreview: () => Promise<ReapplyCounts>
  onApply: () => Promise<ReapplyCounts>
}>) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ at: "checking" })

  // The count stays while the toast fades out.
  const [changed, setChanged] = useState(0)
  const [announced, setAnnounced] = useState(false)

  const preview = async () => {
    try {
      setStep({ at: "preview", counts: await onPreview() })
    } catch {
      setStep({ at: "failed" })
    }
  }
  const apply = async () => {
    setStep({ at: "applying" })
    try {
      const counts = await onApply()
      setOpen(false)
      setChanged(counts.changed)
      setAnnounced(true)
    } catch {
      setStep({ at: "failed" })
    }
  }

  const changeOpen = (next: boolean) => {
    setOpen(next)
    if (next) {
      setStep({ at: "checking" })
      setAnnounced(false)
      void preview()
    }
  }

  return (
    <Toast.Provider duration={toastMilliseconds} label={m.notification()}>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogTrigger asChild>
          <Button variant="secondary" className="h-12 rounded-2xl px-5">
            {m.reapply_open()}
          </Button>
        </DialogTrigger>
        <DialogContent closeLabel={m.close()} className={sheetContentClassName}>
          <div aria-hidden className={sheetHandleClassName} />
          <DialogHeader className="text-left">
            <DialogTitle className="text-2xl font-bold">{m.reapply_title()}</DialogTitle>
            <DialogDescription>{m.reapply_description()}</DialogDescription>
          </DialogHeader>
          <output className="block space-y-1">
            {step.at === "checking" && <p>{m.reapply_checking()}</p>}
            {step.at === "applying" && <p>{m.reapply_applying()}</p>}
            {step.at === "failed" && <p className="text-destructive">{m.reapply_failed()}</p>}
            {step.at === "preview" &&
              (step.counts.changed === 0 ? (
                <p>{m.reapply_nothing()}</p>
              ) : (
                <>
                  <p className="font-semibold">
                    {m.reapply_changes({ changed: step.counts.changed })}
                  </p>
                  {step.counts.cleared > 0 && (
                    <p className="text-sm text-muted-foreground">
                      {m.reapply_cleared({ cleared: step.counts.cleared })}
                    </p>
                  )}
                </>
              ))}
          </output>
          {step.at === "preview" && step.counts.changed > 0 && (
            <Button className="h-12 w-full rounded-2xl text-base" onClick={() => void apply()}>
              {m.reapply_confirm()}
            </Button>
          )}
        </DialogContent>
      </Dialog>
      <Toast.Root
        open={announced}
        onOpenChange={setAnnounced}
        className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-lg motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:slide-in-from-bottom-4 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0"
      >
        <Toast.Title className="min-w-0 flex-1 font-semibold">
          {m.reapply_done({ changed })}
        </Toast.Title>
        <Toast.Close
          aria-label={m.close()}
          className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground outline-ring hover:bg-secondary focus-visible:outline-2"
        >
          <X className="size-4" aria-hidden />
        </Toast.Close>
      </Toast.Root>
      <Toast.Viewport
        label={m.notifications({ hotkey: "{hotkey}" })}
        className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md md:bottom-4"
      />
    </Toast.Provider>
  )
}
