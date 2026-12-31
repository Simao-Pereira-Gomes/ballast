import { Link } from "@tanstack/react-router"
import { PieChart } from "lucide-react"
import { CompactEmpty } from "@/components/shell/compact-empty.tsx"
import { Button } from "@/components/ui/button.tsx"
import { m } from "@/paraglide/messages.js"

/** Where the Owner's money stands. For now it leads to the Financial Profile. */
export function AllocationPage({ hasProfile }: Readonly<{ hasProfile: boolean }>) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <h1 className="text-title">{m.allocation_title()}</h1>
      <div className="mt-8 space-y-4">
        <CompactEmpty
          icon={<PieChart className="size-5" aria-hidden />}
          title={hasProfile ? m.allocation_ready_title() : m.allocation_empty_title()}
          body={hasProfile ? m.allocation_ready_body() : m.allocation_empty_body()}
        />
        <Button asChild className="h-12 w-full rounded-2xl text-base font-semibold">
          <Link to="/allocation/profile">
            {hasProfile ? m.profile_edit() : m.profile_fill_in()}
          </Link>
        </Button>
      </div>
    </main>
  )
}
