import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import { runAction, runQuery } from "../runtime.ts"
import {
  confirmTransferForCurrentOwner,
  linkTransferForCurrentOwner,
  rejectTransferForCurrentOwner,
  setTransferWindowDaysForCurrentOwner,
  transferWindowDaysOfCurrentOwner,
  unlinkTransferForCurrentOwner,
} from "../transfers.ts"

export type { LineTransfer } from "../transfers.ts"

const Pair = Schema.toStandardSchemaV1(
  Schema.Struct({ outflowId: Schema.String, inflowId: Schema.String }),
)

export const confirmTransfer = createServerFn({ method: "POST" })
  .validator(Pair)
  .handler(({ data }) => runAction(confirmTransferForCurrentOwner(data.outflowId, data.inflowId)))

export const rejectTransfer = createServerFn({ method: "POST" })
  .validator(Pair)
  .handler(({ data }) => runAction(rejectTransferForCurrentOwner(data.outflowId, data.inflowId)))

export const linkTransfer = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ transactionId: Schema.String, otherId: Schema.String }),
    ),
  )
  .handler(({ data }) => runAction(linkTransferForCurrentOwner(data.transactionId, data.otherId)))

export const unlinkTransfer = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ transactionId: Schema.String })))
  .handler(({ data }) => runAction(unlinkTransferForCurrentOwner(data.transactionId)))

export const getTransferWindow = createServerFn({ method: "GET" }).handler(() =>
  runQuery(transferWindowDaysOfCurrentOwner),
)

export const setTransferWindow = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ days: Schema.Number })))
  .handler(({ data }) => runAction(setTransferWindowDaysForCurrentOwner(data.days)))
