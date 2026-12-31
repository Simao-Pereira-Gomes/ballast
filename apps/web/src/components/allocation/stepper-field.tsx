import { Minus, Plus } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button.tsx"
import { cn } from "@/lib/utils.ts"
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
  problem,
  value: controlled,
  onValueChange,
  compact = false,
}: Readonly<{
  name: string
  label: string
  hint?: string
  initial: number
  min: number
  max: number
  /** Whether a positive value shows its "+", as an adjustment does. */
  signed?: boolean
  /** What is wrong with the value alongside the others, if anything. */
  problem?: string | undefined
  /** Given with `onValueChange` when the form holds the value itself. */
  value?: number
  onValueChange?: (value: number) => void
  /** Label and buttons on one row, for a list of short labels. */
  compact?: boolean
}>) {
  const id = useId()
  const [own, setOwn] = useState(initial)
  const value = controlled ?? own
  const setValue = onValueChange ?? setOwn

  return (
    <fieldset
      aria-describedby={cn(hint && `${id}-hint`, problem && `${id}-problem`) || undefined}
      className="space-y-2"
    >
      <legend className={compact ? "sr-only" : "text-sm font-medium"}>{label}</legend>
      <div className={cn("flex items-center", compact ? "gap-1" : "gap-3")}>
        {compact && (
          // The legend already names the group.
          <span aria-hidden className="mr-auto pr-2 text-sm">
            {label}
          </span>
        )}
        <Button
          type="button"
          variant="secondary"
          className={cn(buttonClassName, compact && "size-10 rounded-xl")}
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
          className={cn(
            "text-center font-semibold tabular-nums",
            compact ? "min-w-9 text-base" : "min-w-12 text-xl",
          )}
        >
          {signed && value > 0 ? `+${value}` : value}
        </output>
        <Button
          type="button"
          variant="secondary"
          className={cn(buttonClassName, compact && "size-10 rounded-xl")}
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
      {problem && (
        <p id={`${id}-problem`} className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </fieldset>
  )
}
