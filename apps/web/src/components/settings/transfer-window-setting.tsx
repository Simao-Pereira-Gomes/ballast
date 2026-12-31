import { maxTransferWindowDays, minTransferWindowDays } from "@ballast/core"
import { Minus, Plus } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"

/** How many days apart the two sides of a suggested Transfer can be. */
export function TransferWindowSetting({
  days,
  onChoose,
}: Readonly<{ days: number; onChoose: (days: number) => Promise<void> }>) {
  const id = useId()
  // Shown until `days` catches up: the save returns before the page has the new value.
  const [chosen, setChosen] = useState<number>()
  const saving = chosen !== undefined && chosen !== days
  if (chosen !== undefined && !saving) setChosen(undefined)
  const shown = chosen ?? days

  const choose = async (next: number) => {
    if (saving) return
    setChosen(next)
    try {
      await onChoose(next)
    } catch (error) {
      setChosen(undefined)
      throw error
    }
  }

  // `aria-disabled` rather than `disabled`, so a button keeps the focus at either end.
  const step = (label: string, by: -1 | 1, atEnd: boolean) => (
    <Button
      type="button"
      variant="secondary"
      className="size-11 rounded-full aria-disabled:opacity-40"
      aria-label={label}
      aria-disabled={atEnd}
      onClick={() => {
        if (!atEnd) void choose(shown + by)
      }}
    >
      {by < 0 ? <Minus aria-hidden /> : <Plus aria-hidden />}
    </Button>
  )

  return (
    <fieldset
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      aria-busy={saving}
      className="flex flex-wrap items-center justify-between gap-4"
    >
      <div className="min-w-0 basis-56 grow">
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {m.transfer_window()}
        </h2>
        <p id={`${id}-description`} className="mt-1 text-sm text-muted-foreground">
          {m.transfer_window_description()}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {step(m.transfer_window_fewer(), -1, shown <= minTransferWindowDays)}
        <output className="min-w-20 text-center text-lg font-semibold tabular-nums">
          {shown === 1 ? m.transfer_window_one_day() : m.transfer_window_days({ days: shown })}
        </output>
        {step(m.transfer_window_more(), 1, shown >= maxTransferWindowDays)}
      </div>
    </fieldset>
  )
}
