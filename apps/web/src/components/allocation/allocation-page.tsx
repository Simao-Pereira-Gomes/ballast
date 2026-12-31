import { Link } from "@tanstack/react-router"
import { PieChart } from "lucide-react"
import { CompactEmpty } from "@/components/shell/compact-empty.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"
import type { AllocationState } from "@/server/allocation.ts"
import { AllocationSteps } from "./allocation-steps.tsx"

/** Where the Owner's money stands. Each waterfall step, live. */
export function AllocationPage({ state }: Readonly<{ state: AllocationState }>) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <h1 className="text-title">{m.allocation_title()}</h1>
      <div className="mt-8 space-y-4">
        {state.status === "ready" ? (
          <>
            <Link
              to="/settings/rule-set"
              className="block text-sm text-muted-foreground underline underline-offset-4"
            >
              {m.allocation_advised_under({ version: state.ruleSetVersion })}
            </Link>
            <AllocationSteps allocation={state.allocation} />
          </>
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
