import { maxTransferWindowDays, minTransferWindowDays } from "@ballast/core"
import { useId, useState } from "react"
import { m } from "@/paraglide/messages.js"

const choices = Array.from(
  { length: maxTransferWindowDays - minTransferWindowDays + 1 },
  (_, index) => minTransferWindowDays + index,
)

/** How many days apart the two sides of a suggested Transfer can be. */
export function TransferWindowSetting({
  days,
  onChoose,
}: Readonly<{ days: number; onChoose: (days: number) => Promise<void> }>) {
  const id = useId()
  const [saving, setSaving] = useState<number>()

  const choose = async (chosen: number) => {
    setSaving(chosen)
    try {
      await onChoose(chosen)
    } finally {
      setSaving(undefined)
    }
  }

  return (
    <div>
      <label htmlFor={id} className="text-lg font-semibold">
        {m.transfer_window()}
      </label>
      <p id={`${id}-description`} className="mt-1 text-sm text-muted-foreground">
        {m.transfer_window_description()}
      </p>
      <select
        id={id}
        aria-describedby={`${id}-description`}
        value={saving ?? days}
        disabled={saving !== undefined}
        onChange={(event) => void choose(Number(event.target.value))}
        className="mt-4 h-11 w-full rounded-2xl bg-secondary px-4 text-base outline-ring focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {choice === 1 ? m.transfer_window_one_day() : m.transfer_window_days({ days: choice })}
          </option>
        ))}
      </select>
    </div>
  )
}
