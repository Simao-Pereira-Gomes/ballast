import { expect, test } from "@playwright/test"
import { portuguese, workbookOf } from "../test/integration/workbooks.ts"

/**
 * The fixture's statement moved to last month, so there is never three complete
 * months of history and the estimate is what advice rests on, whenever this runs.
 */
const lastMonthStatement = () => {
  const now = new Date()
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const monthYear = `-${String(last.getMonth() + 1).padStart(2, "0")}-${last.getFullYear()}`
  const moved = portuguese.rows.map((row) =>
    row.map((cell, column) =>
      column < 2 && typeof cell === "string"
        ? cell.replace(/^(\d\d)-09-2026$/, (_, day: string) =>
            // No month is shorter than 28 days.
            String(Math.min(Number(day), 28))
              .padStart(2, "0")
              .concat(monthYear),
          )
        : cell,
    ),
  )
  return workbookOf({ ...portuguese, rows: moved })
}

test("the Owner goes from an Import to the Allocation Status", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open your first Account" }).click()
  const open = page.getByRole("dialog", { name: "Open an Account" })
  await open.getByLabel("Name").fill("Santander Current")
  await open.getByRole("radio", { name: /Operating Cash/ }).check()
  await open.getByRole("button", { name: "Open Account" }).click()

  await page.getByRole("link", { name: /Santander Current/ }).click()
  await page.getByRole("button", { name: "Import" }).first().click()
  const bankExport = page.getByRole("dialog", { name: "Import a bank export" })
  await bankExport.getByLabel("Bank export").setInputFiles({
    name: "movimentos.xls",
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from(lastMonthStatement()),
  })
  await bankExport.getByRole("button", { name: "Import" }).click()
  await expect(page.getByRole("heading", { name: "Import complete" })).toBeVisible()
  await page.getByRole("button", { name: "Done" }).click()

  await page.getByRole("link", { name: "Allocation" }).click()
  await page.getByRole("link", { name: "Fill in your Financial Profile" }).click()
  await page.getByLabel("Birth date").fill("1990-05-20")
  await page.getByLabel("Employment type").selectOption("permanent")
  await page.getByLabel("Essential Expenses per month (€)").fill("600")
  await page.getByLabel("All Expenses per month, Essential included (€)").fill("800")
  await page.getByRole("button", { name: "Save" }).click()

  // The statement leaves 1 004 €: a month's Expenses, and the rest is Reserve.
  const operating = page.getByRole("region", { name: "Operating Cash" })
  await expect(operating).toContainText("Target€800.00")
  await expect(operating).toContainText("Current€1,004.00")
  await expect(operating).toContainText("Gap€0.00")
  const reserve = page.getByRole("region", { name: "Reserve", exact: true })
  await expect(reserve).toContainText("Target€4,200.00")
  await expect(reserve).toContainText("Current€204.00")
  await expect(reserve).toContainText("Gap€3,996.00")
  await expect(reserve).toContainText("Provisional")
  const surplus = page.getByRole("region", { name: "Investable Surplus" })
  await expect(surplus).toContainText("€0.00")
  await expect(surplus).toContainText("Provisional")

  await reserve.getByText("How this was worked out").click()
  await expect(reserve.getByText("7 months × €600.00 = €4,200.00")).toBeVisible()

  // Reopening the form shows what was just saved, not what it held before.
  const adjustment = "Manual adjustment, in months"
  await page.getByRole("link", { name: "Edit Financial Profile" }).click()
  await page.getByRole("button", { name: `Increase: ${adjustment}` }).click()
  await page.getByRole("button", { name: "Save" }).click()
  await expect(reserve).toContainText("Target€4,800.00")
  await page.getByRole("link", { name: "Edit Financial Profile" }).click()
  await expect(page.getByRole("group", { name: adjustment }).getByRole("status")).toHaveText("+1")
})
