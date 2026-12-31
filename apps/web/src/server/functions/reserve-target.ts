import { createServerFn } from "@tanstack/react-start"
import { reserveTargetOfCurrentOwner } from "../reserve-target.ts"
import { runQuery } from "../runtime.ts"

export const getReserveTarget = createServerFn({ method: "GET" }).handler(() =>
  runQuery(reserveTargetOfCurrentOwner),
)
