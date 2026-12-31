import { expect, test } from "@playwright/test"
import type { Locator, Page } from "@playwright/test"
import { portuguese, workbookOf } from "../test/integration/workbooks.ts"

/** Opens the Rule dialog's Category field and picks one by its full path. */
const chooseCategory = async (dialog: Locator, category: string) => {
  await dialog.getByRole("button", { name: /^Categor(y|ia) / }).click()
  await dialog.getByRole("button", { name: category, exact: true }).click()
}

const addRule = async (page: Page, pattern: string, category: string) => {
  await page.getByRole("button", { name: "Add Rule" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a Rule" })
  await dialog.getByLabel("Description contains").fill(pattern)
  await chooseCategory(dialog, category)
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
  // The dialog closes itself, and a toast says what happened, then leaves.
  await expect(reapply).toBeHidden()
  const toast = page.getByRole("listitem").filter({ hasText: /Transactions changed: [1-9]/ })
  await expect(toast).toBeVisible()
  await expect(toast).toBeHidden({ timeout: 10_000 })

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
    await chooseCategory(dialog, "Alimentação › Supermercado")
    await dialog.getByRole("button", { name: "Guardar" }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText("A descrição contém «padaria»")).toBeVisible()

    await page.getByRole("button", { name: "Aplicar a Movimentos anteriores" }).click()
    const reapply = page.getByRole("dialog", { name: "Aplicar Regras a Movimentos anteriores" })
    await expect(reapply).toContainText(/Nada iria mudar|Movimentos que vão mudar: [1-9]/)
  })
})

/** Opens an Account with one manual line and leaves the page on it. */
const openAccountWithLine = async (
  page: Page,
  words: {
    open: RegExp
    dialog: string
    name: string
    role: RegExp
    submit: string
    accounts: string
    add: string
    description: string
    amount: string
    save: string
  },
  account: string,
  description: string,
) => {
  await page.goto("/")
  await page.getByRole("button", { name: words.open }).first().click()
  const open = page.getByRole("dialog", { name: words.dialog })
  await open.getByLabel(words.name).fill(account)
  await open.getByRole("radio", { name: words.role }).check()
  await open.getByRole("button", { name: words.submit }).click()
  await page
    .getByRole("region", { name: words.accounts })
    .getByRole("link", { name: new RegExp(account) })
    .click()
  await page.getByRole("button", { name: words.add }).first().click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel(words.description).fill(description)
  await dialog.getByLabel(words.amount).fill("4.20")
  await dialog.getByRole("button", { name: words.save }).click()
  await expect(dialog).toBeHidden()
}

test("categorising by hand offers a Rule, which the Owner tweaks and creates", async ({ page }) => {
  await openAccountWithLine(
    page,
    {
      open: /Open (your first )?Account/,
      dialog: "Open an Account",
      name: "Name",
      role: /Operating Cash/,
      submit: "Open Account",
      accounts: "Your Accounts",
      add: "Add Transaction",
      description: "Description",
      amount: "Amount",
      save: "Save",
    },
    "Offer Account",
    "Trf. MB WAY para Livraria Exemplo 0042",
  )
  const row = page.getByRole("listitem").filter({ hasText: "Livraria Exemplo" })
  const offer = page.getByRole("form", { name: "Make a Rule?" })
  const categorise = async (current: string, category: string) => {
    await row.getByRole("button", { name: current }).click()
    const picker = page.getByRole("dialog", { name: "Choose a Category" })
    await picker.getByRole("button", { name: category, exact: true }).click()
    await expect(picker).toBeHidden()
  }

  await categorise("Add Category", "Shopping")
  await expect(offer.getByLabel("Description contains")).toHaveValue("livraria exemplo")
  await offer.getByRole("button", { name: "Not now" }).click()
  await expect(offer).toBeHidden()

  await categorise("Shopping", "Education")
  await offer.getByLabel("Description contains").fill("livraria")
  await offer.getByRole("button", { name: "Create Rule" }).click()
  await expect(offer).toBeHidden()

  await page.goto("/settings/rules")
  const rules = page.getByRole("list", { name: "Categorisation Rules" })
  await expect(rules.getByRole("listitem").first()).toContainText("livraria")
  await expect(rules.getByRole("listitem").filter({ hasText: "livraria exemplo" })).toHaveCount(0)
})

test.describe("a Rule offer in a pt-PT browser", () => {
  test.use({ locale: "pt-PT" })

  test("the Owner is offered a Rule in Portuguese", async ({ page }) => {
    await openAccountWithLine(
      page,
      {
        open: /Abrir (a primeira )?conta/i,
        dialog: "Abrir uma conta",
        name: "Nome",
        role: /Dinheiro corrente/,
        submit: "Abrir conta",
        accounts: "As suas contas",
        add: "Adicionar movimento",
        description: "Descrição",
        amount: "Montante",
        save: "Guardar",
      },
      "Conta da proposta",
      "Débito Direto Papelaria Exemplo",
    )
    const row = page.getByRole("listitem").filter({ hasText: "Papelaria Exemplo" })
    await row.getByRole("button", { name: "Escolher Categoria" }).click()
    const picker = page.getByRole("dialog", { name: "Escolher uma Categoria" })
    await picker.getByRole("button", { name: "Compras", exact: true }).click()

    const offer = page.getByRole("form", { name: "Criar uma Regra?" })
    await expect(offer.getByLabel("A descrição contém")).toHaveValue("papelaria exemplo")
    await offer.getByRole("button", { name: "Criar Regra" }).click()
    await expect(offer).toBeHidden()

    await page.goto("/settings/rules")
    await expect(page.getByText("A descrição contém «papelaria exemplo»")).toBeVisible()
  })
})

// In this file so that it runs after the test above, which counts the Rules.
test("the Owner filters the Rules, and the Categories a Rule can give", async ({ page }) => {
  await page.goto("/settings/rules")
  await addRule(page, "filtro senhorio", "Housing › Rent")
  await addRule(page, "filtro mercado", "Food › Groceries")
  const rules = page.getByRole("list", { name: "Categorisation Rules" })
  const filter = page.getByRole("searchbox", { name: "Filter Rules" })

  await filter.fill("housing")
  await expect(rules.getByRole("listitem")).toHaveCount(1)
  await expect(rules).toContainText("filtro senhorio")
  // Priority is relative to Rules that may be filtered out.
  await expect(
    page.getByRole("button", { name: "Raise the priority of “filtro senhorio”" }),
  ).toBeDisabled()
  await filter.fill("MERCADO")
  await expect(rules).toContainText("filtro mercado")
  await expect(rules.getByRole("listitem")).toHaveCount(1)
  await filter.fill("zzz")
  await expect(page.getByText("No Rule matches.")).toBeVisible()

  await page.getByRole("button", { name: "Add Rule" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a Rule" })
  await dialog.getByRole("button", { name: /^Category / }).click()
  await expect(dialog.getByRole("searchbox", { name: "Filter Categories" })).toBeFocused()
  // Parents collapse, to reach the top level quickly.
  const option = (path: string) => dialog.getByRole("button", { name: path, exact: true })
  await dialog.getByRole("button", { name: "Collapse Housing" }).click()
  await expect(option("Housing › Rent")).toBeHidden()
  await expect(option("Food › Groceries")).toBeVisible()
  await dialog.getByRole("button", { name: "Collapse all" }).click()
  await expect(option("Food › Groceries")).toBeHidden()
  await expect(option("Food")).toBeVisible()
  await dialog.getByRole("button", { name: "Expand Food" }).click()
  await expect(option("Food › Groceries")).toBeVisible()
  const filterCategories = dialog.getByRole("searchbox", { name: "Filter Categories" })
  await filterCategories.fill("rent")
  await expect(dialog.getByRole("button", { name: "Food › Groceries" })).toHaveCount(0)
  // Enter on an empty search picks nothing, and Escape closes the list, not the dialog.
  await filterCategories.fill("")
  await filterCategories.press("Enter")
  await expect(filterCategories).toBeVisible()
  await filterCategories.press("Escape")
  await expect(filterCategories).toBeHidden()
  await expect(dialog.getByRole("button", { name: "Category Choose a Category" })).toBeFocused()
  await dialog.getByRole("button", { name: /^Category / }).click()
  await filterCategories.fill("rent")
  // Enter picks the first match and doesn't save the Rule.
  await filterCategories.press("Enter")
  await expect(
    dialog.getByRole("button", { name: "Category Housing › Rent", exact: true }),
  ).toBeVisible()
  await expect(filterCategories).toBeHidden()
  await expect(dialog.getByText("Enter the text to look for")).toBeHidden()
})
