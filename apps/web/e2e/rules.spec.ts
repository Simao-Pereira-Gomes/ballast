import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { portuguese, workbookOf } from "../test/integration/workbooks.ts"

const addRule = async (page: Page, pattern: string, category: string) => {
  await page.getByRole("button", { name: "Add Rule" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a Rule" })
  await dialog.getByLabel("Description contains").fill(pattern)
  await dialog.getByLabel("Category").selectOption({ label: category })
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
}

test("the Owner defines Rules that categorise an Import, then deletes one", async ({ page }) => {
  await page.goto("/settings")
  await page.getByRole("link", { name: "Categorisation Rules" }).click()
  await expect(page.getByRole("heading", { name: "Categorisation Rules", level: 1 })).toBeVisible()

  await page.getByRole("button", { name: "Add Rule" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a Rule" })
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog.getByText("Enter the text to look for")).toBeVisible()
  await expect(dialog.getByText("Choose a Category", { exact: true }).last()).toBeVisible()
  await dialog.getByRole("button", { name: "Close" }).click()

  await addRule(page, "compra", "Shopping")
  await addRule(page, "supermercado exemplo", "Food › Groceries")
  const rules = page.getByRole("list", { name: "Categorisation Rules" })
  await page.getByRole("button", { name: "Raise the priority of “supermercado exemplo”" }).click()
  await expect(rules.getByRole("listitem").first()).toContainText("supermercado exemplo")

  await page.goto("/")
  await page
    .getByRole("button", { name: /Open (your first )?Account/ })
    .first()
    .click()
  const open = page.getByRole("dialog", { name: "Open an Account" })
  await open.getByLabel("Name").fill("Rules Account")
  await open.getByRole("radio", { name: /Operating Cash/ }).check()
  await open.getByRole("button", { name: "Open Account" }).click()
  await page
    .getByRole("region", { name: "Your Accounts" })
    .getByRole("link", { name: /Rules Account/ })
    .click()
  await page.getByRole("button", { name: "Import" }).first().click()
  const importDialog = page.getByRole("dialog", { name: "Import a bank export" })
  await importDialog.getByLabel("Bank export").setInputFiles({
    name: "movimentos-setembro.xls",
    mimeType: "application/vnd.ms-excel",
    buffer: Buffer.from(workbookOf(portuguese)),
  })
  await importDialog.getByRole("button", { name: "Import" }).click()
  await expect(page.getByRole("heading", { name: "Import complete" })).toBeVisible()
  await page.getByRole("button", { name: "Done" }).click()

  const groceries = page.getByRole("listitem").filter({ hasText: "Compra Supermercado Exemplo" })
  await expect(groceries).toContainText("Food › Groceries")
  await expect(groceries).toContainText("Rule: contains “supermercado exemplo”")

  await page.goto("/settings/rules")
  await page.getByRole("button", { name: "Edit the Rule “supermercado exemplo”" }).click()
  const edit = page.getByRole("dialog", { name: "Edit Rule" })
  await edit.getByRole("button", { name: "Delete" }).click()
  await edit.getByRole("button", { name: "Delete for good" }).click()
  await expect(edit).toBeHidden()
  await expect(rules.getByRole("listitem")).toHaveCount(1)

  await page.goBack()
  await page.goto("/")
  await page
    .getByRole("region", { name: "Your Accounts" })
    .getByRole("link", { name: /Rules Account/ })
    .click()
  await expect(groceries).toContainText("Food › Groceries")
  await expect(groceries).toContainText("Deleted Rule")

  // Re-applying gives the deleted Rule's line to the Rule that matches it now.
  await page.goto("/settings/rules")
  await page.getByRole("button", { name: "Apply to past Transactions" }).click()
  const reapply = page.getByRole("dialog", { name: "Apply Rules to past Transactions" })
  await expect(reapply).toContainText(/Transactions that will change: [1-9]/)
  await reapply.getByRole("button", { name: "Apply" }).click()
  await expect(reapply).toContainText(/Transactions changed: [1-9]/)
  await reapply.getByRole("button", { name: "Close" }).click()

  await page.goto("/")
  await page
    .getByRole("region", { name: "Your Accounts" })
    .getByRole("link", { name: /Rules Account/ })
    .click()
  await expect(groceries).toContainText("Rule: contains “compra”")
})

test.describe("in a pt-PT browser", () => {
  test.use({ locale: "pt-PT" })

  test("the Owner adds a Rule in Portuguese", async ({ page }) => {
    await page.goto("/settings/rules")
    await expect(
      page.getByRole("heading", { name: "Regras de categorização", level: 1 }),
    ).toBeVisible()
    await page.getByRole("button", { name: "Adicionar Regra" }).click()
    const dialog = page.getByRole("dialog", { name: "Adicionar uma Regra" })
    await dialog.getByLabel("A descrição contém").fill("padaria")
    await dialog.getByLabel("Categoria").selectOption({ label: "Alimentação › Supermercado" })
    await dialog.getByRole("button", { name: "Guardar" }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText("A descrição contém «padaria»")).toBeVisible()

    await page.getByRole("button", { name: "Aplicar a Movimentos anteriores" }).click()
    const reapply = page.getByRole("dialog", { name: "Aplicar Regras a Movimentos anteriores" })
    await expect(reapply).toContainText(/Nada iria mudar|Movimentos que vão mudar: [1-9]/)
  })
})
