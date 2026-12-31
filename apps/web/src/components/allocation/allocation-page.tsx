import { Link } from "@tanstack/react-router"
import { PieChart } from "lucide-react"
import { CompactEmpty } from "@/components/shell/compact-empty.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"
import type { ReserveTargetState } from "@/server/reserve-target.ts"
import { ReserveTargetCard } from "./reserve-target-card.tsx"

/** Where the Owner's money stands. For now, how much the Reserve should hold. */
export function AllocationPage({ state }: Readonly<{ state: ReserveTargetState }>) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <h1 className="text-title">{m.allocation_title()}</h1>
      <div className="mt-8 space-y-4">
        {state.status === "ready" ? (
          <ReserveTargetCard target={state.target} />
        ) : (
          <CompactEmpty
            icon={<PieChart className="size-5" aria-hidden />}
            title={
              state.status === "no_profile"
                ? m.allocation_empty_title()
                : m.allocation_estimate_title()
            }
            body={
              state.status === "no_profile"
                ? m.allocation_empty_body()
                : m.allocation_estimate_body()
            }
          />
        )}
        <Button asChild className="h-12 w-full rounded-2xl text-base font-semibold">
          <Link to="/allocation/profile">
            {state.status === "no_profile" ? m.profile_fill_in() : m.profile_edit()}
          </Link>
        </Button>
      </div>
    </main>
  )
}
