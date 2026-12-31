import { Minus, Plus } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"

const buttonClassName = "size-12 shrink-0 rounded-2xl"

/**
 * A small whole number the Owner steps up or down between two limits, submitted
 * with the form under `name`. It can't hold anything else, and needs no keyboard
 * with a minus sign.
 */
export function StepperField({
  name,
  label,
  hint,
  initial,
  min,
  max,
  signed = false,
}: Readonly<{
  name: string
  label: string
  hint?: string
  initial: number
  min: number
  max: number
  /** Whether a positive value shows its "+", as an adjustment does. */
  signed?: boolean
}>) {
  const id = useId()
  const [value, setValue] = useState(initial)

  return (
    <fieldset aria-describedby={hint && `${id}-hint`} className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          className={buttonClassName}
          aria-label={m.stepper_decrease({ field: label })}
          disabled={value <= min}
          onClick={() => {
            setValue(value - 1)
          }}
        >
          <Minus aria-hidden />
        </Button>
        <output
          aria-live="polite"
          className="min-w-12 text-center text-xl font-semibold tabular-nums"
        >
          {signed && value > 0 ? `+${value}` : value}
        </output>
        <Button
          type="button"
          variant="secondary"
          className={buttonClassName}
          aria-label={m.stepper_increase({ field: label })}
          disabled={value >= max}
          onClick={() => {
            setValue(value + 1)
          }}
        >
          <Plus aria-hidden />
        </Button>
      </div>
      <input type="hidden" name={name} value={value} />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </fieldset>
  )
}
