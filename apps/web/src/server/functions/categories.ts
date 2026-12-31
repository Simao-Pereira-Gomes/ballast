import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import { categoriseForCurrentOwner, categoriseManyForCurrentOwner } from "../categories.ts"
import { runAction } from "../runtime.ts"

export const setCategory = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ transactionId: Schema.String, categoryId: Schema.NullOr(Schema.String) }),
    ),
  )
  .handler(({ data }) => runAction(categoriseForCurrentOwner(data.transactionId, data.categoryId)))

export const setCategories = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({
        transactionIds: Schema.Array(Schema.String),
        categoryId: Schema.NullOr(Schema.String),
      }),
    ),
  )
  .handler(({ data }) =>
    runAction(categoriseManyForCurrentOwner(data.transactionIds, data.categoryId)),
  )
