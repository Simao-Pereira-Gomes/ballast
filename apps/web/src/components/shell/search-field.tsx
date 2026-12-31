import { Search } from "lucide-react"
import { useEffect, useRef } from "react"
import { Input } from "@/components/ui/input.tsx"
import { cn } from "@/lib/utils.ts"

/** A box that narrows the list beside it as the Owner types. */
export function SearchField({
  label,
  value,
  onChange,
  className,
  focusOnMount = false,
  onEnter,
}: Readonly<{
  label: string
  value: string
  onChange: (value: string) => void
  /** For the input, to set its background against what surrounds it. */
  className?: string
  /** For a list the Owner has just opened in order to search it. */
  focusOnMount?: boolean
  onEnter?: () => void
}>) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focusOnMount) input.current?.focus()
  }, [focusOnMount])

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
        }}
        // Enter in a filter must not submit a form around it.
        onKeyDown={(event) => {
          if (event.key !== "Enter") return
          event.preventDefault()
          onEnter?.()
        }}
        autoComplete="off"
        ref={input}
        aria-label={label}
        placeholder={label}
        className={cn(
          "h-12 rounded-2xl bg-secondary pl-11 text-base md:text-base dark:bg-secondary",
          className,
        )}
      />
    </div>
  )
}
