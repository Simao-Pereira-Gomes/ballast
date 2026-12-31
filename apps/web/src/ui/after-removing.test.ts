import { CategoryId, OwnerId } from "@ballast/core"
import type { Category } from "@ballast/core"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { afterRemoving } from "./after-removing.ts"

const idOf = (n: number) => Schema.decodeSync(CategoryId)(`00000000-0000-4000-8000-00000000000${n}`)

const category = (n: number, parent: number | null): Category => ({
  id: idOf(n),
  ownerId: Schema.decodeSync(OwnerId)("00000000-0000-4000-8000-000000000001"),
  parentId: parent === null ? null : idOf(parent),
  kind: "expense",
  starterKey: null,
  name: `Category ${n}`,
  essential: false,
})

describe("The Categories left after removing one", () => {
  it("moves its subcategories up to its parent, so none drops out of the list", () => {
    const all = [category(1, null), category(2, 1), category(3, 2), category(4, 1)]

    expect(afterRemoving(all, idOf(2)).map(({ id, parentId }) => [id, parentId])).toEqual([
      [idOf(1), null],
      [idOf(3), idOf(1)],
      [idOf(4), idOf(1)],
    ])
  })
})
