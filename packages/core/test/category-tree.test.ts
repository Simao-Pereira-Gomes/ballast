import { Result, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
  CategoryId,
  CategoryUnavailable,
  InvalidCategory,
  OwnerId,
  checkParent,
  decodeCategoryName,
  parentChoices,
  replacementChoices,
} from "../src/index.ts"
import type { Category, CategoryKind } from "../src/index.ts"

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const owner = Schema.decodeUnknownSync(OwnerId)(uuid(0))

// Each name stands for one id, so the tests can speak in names.
const made = new Map<string, CategoryId>()
const id = (name: string): CategoryId => {
  const known = made.get(name) ?? Schema.decodeUnknownSync(CategoryId)(uuid(made.size + 1))
  made.set(name, known)
  return known
}

const category = (
  name: string,
  parent: string | null = null,
  kind: CategoryKind = "expense",
): Category => ({
  id: id(name),
  ownerId: owner,
  parentId: parent === null ? null : id(parent),
  kind,
  starterKey: null,
  name,
  essential: kind === "expense" ? false : null,
})

// food › groceries › organic, transport, salary (Revenue)
const tree = [
  category("food"),
  category("groceries", "food"),
  category("organic", "groceries"),
  category("transport"),
  category("salary", null, "revenue"),
]
const names = (categories: readonly Category[]) => categories.map((c) => c.name)

describe("where a Category can sit", () => {
  it("offers its kind's Categories, but not itself or anything under it", () => {
    expect(names(parentChoices(tree, "expense", id("groceries")))).toEqual(["food", "transport"])
    expect(names(parentChoices(tree, "expense", id("food")))).toEqual(["transport"])
  })

  it("offers a new Category every Category of its kind", () => {
    expect(names(parentChoices(tree, "revenue", null))).toEqual(["salary"])
  })

  it("accepts the top level or a Category of the same kind", () => {
    expect(Result.isSuccess(checkParent(tree, "expense", id("food"), null))).toBe(true)
    expect(Result.isSuccess(checkParent(tree, "expense", id("food"), id("transport")))).toBe(true)
  })

  it.each(["food", "groceries", "organic"])("refuses to put Food under %s", (parent) => {
    const checked = checkParent(tree, "expense", id("food"), id(parent))

    expect(Result.getFailure(checked)).toMatchObject({
      value: new InvalidCategory({ problems: [{ field: "parent", problem: "own_descendant" }] }),
    })
  })

  it.each(["salary", "missing"])("refuses a parent that isn't available (%s)", (parent) => {
    const checked = checkParent(tree, "expense", id("food"), id(parent))

    expect(Result.getFailure(checked)).toMatchObject({
      value: new CategoryUnavailable({ categoryId: id(parent) }),
    })
  })
})

describe("where a removed Category's Transactions can go", () => {
  it("offers the other Categories of its kind, its subcategories included", () => {
    expect(names(replacementChoices(tree, id("food")))).toEqual([
      "groceries",
      "organic",
      "transport",
    ])
    expect(replacementChoices(tree, id("salary"))).toEqual([])
  })
})

describe("a Category's name", () => {
  it("is trimmed", () => {
    expect(decodeCategoryName("  Pets  ")).toEqual(Result.succeed("Pets"))
  })

  it.each([
    ["   ", "required"],
    ["x".repeat(101), "too_long"],
  ] as const)("refuses %j", (name, problem) => {
    expect(Result.getFailure(decodeCategoryName(name))).toMatchObject({
      value: new InvalidCategory({ problems: [{ field: "name", problem }] }),
    })
  })
})
