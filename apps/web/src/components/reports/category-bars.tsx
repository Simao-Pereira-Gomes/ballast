import type { Category, CategoryId, CategoryTotal, Money } from "@ballast/core"
import { CollapseToggle, useCategoryCollapse } from "@/components/categories/category-collapse.tsx"
import { m } from "@/paraglide/messages.js"
import { categoryName } from "@/ui/category-names.ts"
import { inTreeOrder } from "@/ui/category-tree.ts"
import { barScale } from "@/ui/chart-scale.ts"
import type { BarScale } from "@/ui/chart-scale.ts"
import { formatMoney } from "@/ui/format.ts"

interface Row {
  readonly key: string
  /** `null` for the uncategorised row. */
  readonly id: CategoryId | null
  readonly name: string
  readonly depth: number
  readonly total: Money.Money
}

/**
 * A bar for each Category's total, subcategories under their parent and
 * uncategorised last, all on one scale.
 */
export function CategoryBars({
  labelledBy,
  categories,
  totals,
  color,
  foldable = false,
}: Readonly<{
  labelledBy: string
  categories: readonly Category[]
  totals: readonly CategoryTotal[]
  /** The background class of the bars. */
  color: string
  /** Starts at the top-level Categories, each opening to its subcategories. */
  foldable?: boolean
}>) {
  const byId = new Map(totals.map((row) => [row.categoryId, row.total]))
  // Only Categories with a row here can have something to unfold.
  const listed = categories.filter((category) => byId.has(category.id))
  const collapse = useCategoryCollapse(listed, "", { startCollapsed: foldable })
  const rows = inTreeOrder(categories).flatMap<Row>(({ category, depth }) => {
    if (foldable && collapse.isHidden(category)) return []
    const total = byId.get(category.id)
    return total === undefined
      ? []
      : [{ key: String(category.id), id: category.id, name: categoryName(category), depth, total }]
  })
  const uncategorised = byId.get(null)
  if (uncategorised !== undefined) {
    rows.push({
      key: "uncategorised",
      id: null,
      name: m.reports_uncategorised(),
      depth: 0,
      total: uncategorised,
    })
  }
  const scale = barScale(rows.map((row) => row.total.cents))

  return (
    <ul aria-labelledby={labelledBy} className="mt-5 divide-y">
      {rows.map((row) => (
        <li key={row.key} className="flex items-center py-2">
          {foldable &&
            (row.id === null ? (
              <span aria-hidden className="size-11 shrink-0" />
            ) : (
              <CollapseToggle collapse={collapse} id={row.id} name={row.name} />
            ))}
          <div className="min-w-0 flex-1">
            <div
              className="flex items-baseline justify-between gap-3"
              style={{ paddingInlineStart: `${row.depth}rem` }}
            >
              <span className={row.depth === 0 ? "min-w-0 font-semibold" : "min-w-0"}>
                {row.name}
              </span>
              <span className="tabular-nums">{formatMoney(row.total)}</span>
            </div>
            <Bar scale={scale} cents={row.total.cents} color={color} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A total on the scale all rows share; Refunds can take it left of zero. */
function Bar({ scale, cents, color }: Readonly<{ scale: BarScale; cents: bigint; color: string }>) {
  const { start, size } = scale.bar(cents)
  return (
    <div aria-hidden className="relative mt-1 h-2">
      <span
        className={`absolute inset-y-0 ${color} ${cents < 0n ? "rounded-l" : "rounded-r"}`}
        style={{ left: `${start}%`, width: `${size}%` }}
      />
      {scale.zero > 0 && (
        <span
          className="absolute -inset-y-0.5 w-px bg-muted-foreground"
          style={{ left: `${scale.zero}%` }}
        />
      )}
    </div>
  )
}
