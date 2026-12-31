import { useRouter } from "@tanstack/react-router"

/** Reloads the page's data after an action that changed it, or found its subject gone. */
export const useRefreshAfter = () => {
  const router = useRouter()
  return async <R extends { readonly ok: boolean; readonly reason?: string }>(
    result: R,
  ): Promise<R> => {
    if (result.ok || result.reason === "gone") await router.invalidate()
    return result
  }
}
