import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import { categoriseForCurrentOwner } from "../categories.ts"
import { runAction } from "../runtime.ts"

export const setCategory = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ transactionId: Schema.String, categoryId: Schema.NullOr(Schema.String) }),
    ),
  )
  .handler(({ data }) => runAction(categoriseForCurrentOwner(data.transactionId, data.categoryId)))
