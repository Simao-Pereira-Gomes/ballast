import { Link } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"
import { m } from "@/paraglide/messages.js"
import { LanguageSetting } from "./language-setting.tsx"
import { ThemeSetting } from "./theme-setting.tsx"
import { TransferWindowSetting } from "./transfer-window-setting.tsx"

/** The Owner's preferences for how Ballast looks and speaks. */
export function SettingsPage({
  transferWindowDays,
  onChooseTransferWindow,
}: Readonly<{
  transferWindowDays: number
  onChooseTransferWindow: (days: number) => Promise<void>
}>) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-12">
      <h1 className="text-title">{m.settings()}</h1>
      <div className="mt-8 space-y-4">
        <section className="rounded-2xl bg-card p-5 text-card-foreground shadow-sm">
          <ThemeSetting />
        </section>
        <section className="rounded-2xl bg-card p-5 text-card-foreground shadow-sm">
          <LanguageSetting />
        </section>
        <section className="rounded-2xl bg-card p-5 text-card-foreground shadow-sm">
          <TransferWindowSetting days={transferWindowDays} onChoose={onChooseTransferWindow} />
        </section>
        <Link
          to="/settings/categories"
          className="flex items-center justify-between gap-3 rounded-2xl bg-card p-5 font-semibold text-card-foreground shadow-sm outline-ring hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {m.categories_title()}
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </Link>
        <Link
          to="/settings/rules"
          className="flex items-center justify-between gap-3 rounded-2xl bg-card p-5 font-semibold text-card-foreground shadow-sm outline-ring hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {m.rules_title()}
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </Link>
        <Link
          to="/settings/rule-set"
          className="flex items-center justify-between gap-3 rounded-2xl bg-card p-5 font-semibold text-card-foreground shadow-sm outline-ring hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {m.rule_set_title()}
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </Link>
      </div>
    </main>
  )
}
