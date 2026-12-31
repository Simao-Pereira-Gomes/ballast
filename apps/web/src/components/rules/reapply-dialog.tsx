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
  | { readonly at: "done"; readonly counts: ReapplyCounts }
  | { readonly at: "failed" }

/** Re-applying the Rules to past Transactions: how many would change, then confirm. */
export function ReapplyDialog({
  onPreview,
  onApply,
}: Readonly<{
  onPreview: () => Promise<ReapplyCounts>
  onApply: () => Promise<ReapplyCounts>
}>) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ at: "checking" })

  const run = async (request: () => Promise<ReapplyCounts>, at: "preview" | "done") => {
    try {
      setStep({ at, counts: await request() })
    } catch {
      setStep({ at: "failed" })
    }
  }

  const changeOpen = (next: boolean) => {
    setOpen(next)
    if (next) {
      setStep({ at: "checking" })
      void run(onPreview, "preview")
    }
  }

  return (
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
          {step.at === "done" && <p>{m.reapply_done({ changed: step.counts.changed })}</p>}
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
          <Button
            className="h-12 w-full rounded-2xl text-base"
            onClick={() => {
              setStep({ at: "applying" })
              void run(onApply, "done")
            }}
          >
            {m.reapply_confirm()}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}
