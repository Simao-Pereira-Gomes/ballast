import { createServerFn } from "@tanstack/react-start"
import { CategoryKind } from "@ballast/core"
import { Schema } from "effect"
import {
  addCategoryForCurrentOwner,
  categoriseForCurrentOwner,
  categoriseManyForCurrentOwner,
  categorySettingsOfCurrentOwner,
  changeCategoryForCurrentOwner,
  removeCategoryForCurrentOwner,
  setEssentialOverrideForCurrentOwner,
} from "../categories.ts"
import { runAction, runQuery } from "../runtime.ts"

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

export type { CategoryProblem } from "@ballast/core"

export const getCategorySettings = createServerFn({ method: "GET" }).handler(() =>
  runQuery(categorySettingsOfCurrentOwner),
)

export const createCategory = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({
        name: Schema.String,
        kind: CategoryKind,
        parentId: Schema.NullOr(Schema.String),
        essential: Schema.Boolean,
      }),
    ),
  )
  .handler(({ data }) => runAction(addCategoryForCurrentOwner(data)))

export const editCategory = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({
        categoryId: Schema.String,
        name: Schema.NullOr(Schema.String),
        parentId: Schema.NullOr(Schema.String),
        essential: Schema.Boolean,
      }),
    ),
  )
  .handler(({ data: { categoryId, ...changes } }) =>
    runAction(changeCategoryForCurrentOwner(categoryId, changes)),
  )

export const deleteCategory = createServerFn({ method: "POST" })
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ categoryId: Schema.String, moveTo: Schema.NullOr(Schema.String) }),
    ),
  )
  .handler(({ data }) => runAction(removeCategoryForCurrentOwner(data.categoryId, data.moveTo)))
