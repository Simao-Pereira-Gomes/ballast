import { createServerFn } from "@tanstack/react-start"
import { Schema } from "effect"
import {
  categoriseForCurrentOwner,
  categoriseManyForCurrentOwner,
  setEssentialOverrideForCurrentOwner,
} from "../categories.ts"
import { runAction } from "../runtime.ts"

export const setCategory = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ transactionId: Schema.String, categoryId: Schema.NullOr(Schema.String) }),
    ),
  )
  .handler(({ data }) => runAction(categoriseForCurrentOwner(data.transactionId, data.categoryId)))

export const setEssential = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ transactionId: Schema.String, essential: Schema.NullOr(Schema.Boolean) }),
    ),
  )
  .handler(({ data }) =>
    runAction(setEssentialOverrideForCurrentOwner(data.transactionId, data.essential)),
  )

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
