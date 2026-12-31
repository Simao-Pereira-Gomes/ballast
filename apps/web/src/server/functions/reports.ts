import { createServerFn } from "@tanstack/react-start"
import { monthlyReportOfCurrentOwner } from "../reports.ts"
import { runQuery } from "../runtime.ts"

export const getMonthlyReport = createServerFn({ method: "GET" }).handler(() =>
  runQuery(monthlyReportOfCurrentOwner),
)
