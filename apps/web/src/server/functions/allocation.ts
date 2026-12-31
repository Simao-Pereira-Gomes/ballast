import { createServerFn } from "@tanstack/react-start"
import { allocationStatusOfCurrentOwner } from "../allocation.ts"
import { runQuery } from "../runtime.ts"

export const getAllocationStatus = createServerFn({ method: "GET" }).handler(() =>
  runQuery(allocationStatusOfCurrentOwner),
)
