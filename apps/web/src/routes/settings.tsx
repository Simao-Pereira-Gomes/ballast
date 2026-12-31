import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { SettingsPage } from "../components/settings/settings-page.tsx"
import { getTransferWindow, setTransferWindow } from "../server/functions/transfers.ts"

export const Route = createFileRoute("/settings")({
  loader: () => getTransferWindow(),
  component: SettingsRoute,
})

function SettingsRoute() {
  const transferWindowDays = Route.useLoaderData()
  const router = useRouter()
  const save = useServerFn(setTransferWindow)
  return (
    <SettingsPage
      transferWindowDays={transferWindowDays}
      onChooseTransferWindow={async (days) => {
        await save({ data: { days } })
        await router.invalidate()
      }}
    />
  )
}
