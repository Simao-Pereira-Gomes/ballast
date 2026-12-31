import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { portuguese, workbookOf } from "../test/integration/workbooks.ts"

test("the Owner opens their first Account from the empty state", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Start with your current account" })).toBeVisible()

  await page.getByRole("button", { name: "Open your first Account" }).click()
  const dialog = page.getByRole("dialog", { name: "Open an Account" })
  await dialog.getByLabel("Name").fill("Santander Current")
  await dialog.getByRole("radio", { name: /Operating Cash/ }).check()
  await dialog.getByRole("button", { name: "Open Account" }).click()

  await expect(dialog).toBeHidden()
  const accounts = page.getByRole("region", { name: "Your Accounts" })
  await expect(accounts.getByText("Santander Current")).toBeVisible()
  await expect(accounts.getByText("Operating Cash · EUR")).toBeVisible()
})

test("the Owner filters Accounts by role", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const dialog = page.getByRole("dialog", { name: "Open an Account" })
  await dialog.getByLabel("Name").fill("Santander Savings")
  await dialog.getByRole("radio", { name: /Reserve/ }).check()
  await dialog.getByRole("button", { name: "Open Account" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("button", { name: "Open Account" })).toBeFocused()

  const accounts = page.getByRole("region", { name: "Your Accounts" })
  const filters = accounts.getByRole("group", { name: "Filter by Account Role" })
  await expect(filters.getByRole("button", { name: "All · 2" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await filters.getByRole("button", { name: "Reserve · 1" }).click()
  await expect(accounts.getByText("Santander Savings")).toBeVisible()
  await expect(accounts.getByText("Santander Current")).toBeHidden()
})

test("the Owner is told what to fix when the details are incomplete", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const dialog = page.getByRole("dialog", { name: "Open an Account" })
  await dialog.getByRole("button", { name: "Open Account" }).click()

  await expect(dialog.getByText("Name is required")).toBeVisible()
  await expect(dialog.getByText("Choose an Account Role")).toBeVisible()
  await expect(dialog.getByLabel("Name")).toBeFocused()
  await expect(dialog.getByLabel("Name")).toHaveAttribute("aria-invalid", "true")
})

test("the rail links only the sections that are built", async ({ page }) => {
  await page.goto("/")
  const sections = page.getByRole("navigation", { name: "Sections" })
  await expect(sections.getByRole("link", { name: "Accounts" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await expect(sections.getByRole("link", { name: "Review Queue" })).toBeVisible()
  await expect(sections.getByRole("link", { name: "Reports" })).toBeVisible()
  await expect(sections.getByText("Forecast")).toBeVisible()
  await expect(sections.getByRole("link")).toHaveCount(3)
})

test("the Owner adds, edits and deletes manual Transactions and sees the balance follow", async ({
  page,
}) => {
  await page.goto("/")
  const accounts = page.getByRole("region", { name: "Your Accounts" })
  await expect(accounts.getByRole("link", { name: /Santander Current/ })).toContainText("€0.00")
  await accounts.getByRole("link", { name: /Santander Current/ }).click()

  await expect(page.getByRole("heading", { name: "Santander Current", level: 1 })).toBeVisible()
  const balance = page.getByRole("region", { name: "Balance" })
  await expect(balance).toContainText("€0.00")
  await expect(page.getByText("No Transactions yet")).toBeVisible()

  const addButton = page.getByRole("button", { name: "Add Transaction" })
  const dialog = page.getByRole("dialog", { name: "Add a Transaction" })

  await addButton.click()
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog.getByText("Enter an amount")).toBeVisible()
  await expect(dialog.getByText("Description is required")).toBeVisible()
  await expect(dialog.getByLabel("Amount")).toBeFocused()

  await dialog.getByLabel("Amount").fill("12.34")
  await dialog.getByLabel("Date").fill("2026-10-30")
  await dialog.getByLabel("Description").fill("Market, paid in cash")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(addButton).toBeFocused()
  await expect(balance).toContainText("-€12.34")

  await addButton.click()
  await dialog.getByRole("radio", { name: "Money in" }).check()
  await dialog.getByLabel("Amount").fill("100")
  await dialog.getByLabel("Date").fill("2026-10-31")
  await dialog.getByLabel("Description").fill("Birthday gift")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(balance).toContainText("€87.66")

  const ledger = page.getByRole("region", { name: "Transactions on this Account" })
  const market = ledger.getByRole("button", { name: /Market, paid in cash/ })
  await expect(market).toContainText("30 Oct 2026")
  await expect(market).toContainText("Manual")
  await expect(ledger.getByRole("listitem").first()).toContainText("Birthday gift")

  await market.click()
  const editDialog = page.getByRole("dialog", { name: "Edit Transaction" })
  await expect(editDialog.getByLabel("Amount")).toHaveValue("12.34")
  await editDialog.getByLabel("Amount").fill("2.50")
  await editDialog.getByRole("button", { name: "Save" }).click()
  await expect(editDialog).toBeHidden()
  await expect(balance).toContainText("€97.50")

  // The list narrows as the Owner types, ignoring case.
  const filter = ledger.getByRole("searchbox", { name: "Filter Transactions" })
  await filter.fill("MARKET")
  await expect(ledger.getByRole("listitem")).toHaveCount(1)
  await expect(market).toBeVisible()
  await filter.fill("nothing like this")
  await expect(ledger.getByText("No Transaction matches.")).toBeVisible()
  await filter.fill("")
  await expect(ledger.getByRole("listitem")).toHaveCount(2)

  await ledger.getByRole("button", { name: /Birthday gift/ }).click()
  await editDialog.getByRole("button", { name: "Delete" }).click()
  await editDialog.getByRole("button", { name: "Delete for good" }).click()
  await expect(editDialog).toBeHidden()
  await expect(balance).toContainText("-€2.50")
  await expect(ledger.getByText("Birthday gift")).toBeHidden()

  await page.getByRole("link", { name: "Accounts", exact: true }).first().click()
  await expect(accounts.getByRole("link", { name: /Santander Current/ })).toContainText("-€2.50")
})

test("the Owner is told when a Transaction was already deleted in another tab", async ({
  page,
  context,
}) => {
  await page.goto("/")
  await page
    .getByRole("region", { name: "Your Accounts" })
    .getByRole("link", { name: /Santander Current/ })
    .click()
  const ledger = page.getByRole("region", { name: "Transactions on this Account" })
  const market = ledger.getByRole("button", { name: /Market, paid in cash/ })

  const otherTab = await context.newPage()
  await otherTab.goto(page.url())
  await otherTab.getByRole("button", { name: /Market, paid in cash/ }).click()
  await otherTab.getByRole("button", { name: "Delete" }).click()
  await otherTab.getByRole("button", { name: "Delete for good" }).click()
  await expect(otherTab.getByRole("button", { name: /Market, paid in cash/ })).toBeHidden()

  await market.click()
  const dialog = page.getByRole("dialog", { name: "Edit Transaction" })
  await dialog.getByLabel("Amount").fill("4")
  await dialog.getByRole("button", { name: "Save" }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByRole("status")).toHaveText(
    "This Transaction had already been deleted, so there was nothing to change.",
  )
  await expect(market).toBeHidden()
  await expect(page.getByRole("region", { name: "Balance" })).toContainText("€0.00")
})

test("the Owner changes an Account's Role and terms, then archives and unarchives it", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const openDialog = page.getByRole("dialog", { name: "Open an Account" })
  await openDialog.getByLabel("Name").fill("Old card")
  await openDialog.getByRole("radio", { name: /Liability/ }).check()
  await openDialog.getByLabel("Interest rate (APR)").fill("18.5")
  await openDialog.getByRole("button", { name: "Open Account" }).click()
  await expect(openDialog).toBeHidden()

  const accounts = page.getByRole("region", { name: "Your Accounts" })
  const card = accounts.getByRole("link", { name: /Old card/ })
  await expect(card).toContainText("Liability · EUR · 18.5% APR")
  await card.click()

  await page.getByRole("button", { name: "Add Transaction" }).first().click()
  const charge = page.getByRole("dialog", { name: "Add a Transaction" })
  await expect(charge.getByRole("group", { name: "Charge or payment?" })).toBeVisible()
  await charge.getByRole("radio", { name: "Charge" }).check()
  await charge.getByLabel("Amount").fill("42")
  await charge.getByLabel("Description").fill("Groceries on the card")
  await charge.getByRole("button", { name: "Save" }).click()
  await expect(charge).toBeHidden()
  await expect(page.getByRole("region", { name: "Owed" })).toContainText("€42.00")

  await page.getByRole("button", { name: "Edit Account" }).click()
  const editDialog = page.getByRole("dialog", { name: "Edit Account" })
  await expect(editDialog.getByLabel("Interest rate (APR)")).toHaveValue("18.5")
  await editDialog.getByRole("radio", { name: /Investment/ }).check()
  await expect(editDialog.getByLabel("Interest rate (APR)")).toBeHidden()
  await expect(
    editDialog.getByText("You record its Holdings on the Account's page.", { exact: false }),
  ).toBeVisible()
  await editDialog.getByRole("button", { name: "Save" }).click()
  await expect(editDialog).toBeHidden()
  await expect(page.getByText("Investment · EUR", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Edit Account" }).click()
  await editDialog.getByRole("button", { name: "Archive Account" }).click()
  await expect(editDialog).toBeHidden()
  await expect(page.getByText("This Account is archived.", { exact: false })).toBeVisible()

  await page.getByRole("link", { name: "Accounts", exact: true }).first().click()
  await expect(accounts.getByRole("link", { name: /Old card/ })).toBeHidden()
  const archived = page.getByRole("region", { name: "Archived Accounts" })
  await archived.getByRole("button", { name: "Archived Accounts · 1" }).click()
  await archived.getByRole("link", { name: /Old card/ }).click()

  await page.getByRole("button", { name: "Unarchive" }).click()
  await expect(page.getByText("This Account is archived.", { exact: false })).toBeHidden()
  await page.getByRole("link", { name: "Accounts", exact: true }).first().click()
  await expect(accounts.getByRole("link", { name: /Old card/ })).toBeVisible()
  await expect(page.getByRole("region", { name: "Archived Accounts" })).toBeHidden()
})

test("the Owner records Holdings and sees the Asset Mix and concentration they add up to", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const openDialog = page.getByRole("dialog", { name: "Open an Account" })
  await openDialog.getByLabel("Name").fill("Broker")
  await openDialog.getByRole("radio", { name: /Investment/ }).check()
  await openDialog.getByRole("button", { name: "Open Account" }).click()
  await expect(openDialog).toBeHidden()
  await page
    .getByRole("region", { name: "Your Accounts" })
    .getByRole("link", { name: /Broker/ })
    .click()

  const holdings = page.getByRole("region", { name: "Holdings" })
  await expect(holdings.getByText("No Holdings yet")).toBeVisible()

  await holdings.getByRole("button", { name: "Add Holding" }).click()
  const dialog = page.getByRole("dialog", { name: "Add a Holding" })
  // A new Holding starts as an equity index fund.
  await expect(dialog.getByRole("radio", { name: /Index fund or ETF/ })).toBeChecked()
  await expect(dialog.getByRole("radio", { name: /^Equity/ })).toBeChecked()
  await dialog.getByLabel("Name").fill("Vanguard FTSE All-World")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog.getByText("Enter the Index it tracks")).toBeVisible()
  await expect(dialog.getByLabel("Index tracked")).toBeFocused()
  await dialog.getByLabel("Index tracked").fill("FTSE All-World")
  await dialog.getByLabel("Current value").fill("800")
  await dialog.getByLabel("Units").fill("6.5")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await holdings.getByRole("button", { name: "Add Holding" }).click()
  await dialog.getByRole("radio", { name: /Stock/ }).check()
  await expect(dialog.getByText("A stock always counts as Equity.")).toBeVisible()
  await dialog.getByLabel("Name").fill("Galp")
  await dialog.getByLabel("Ticker").fill("galp")
  await dialog.getByLabel("Current value").fill("200")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByRole("region", { name: "Market value" })).toContainText("€1,000.00")
  await expect(page.getByRole("region", { name: "Net contributions" })).toContainText("€0.00")
  await expect(page.getByRole("region", { name: "Market gain" })).toContainText("€1,000.00")
  await expect(holdings.getByRole("region", { name: "By Index" })).toContainText("FTSE All-World")
  await expect(holdings.getByRole("region", { name: "By stock" })).toContainText("GALP")
  await expect(holdings.getByRole("button", { name: /Vanguard/ })).toContainText("6.5 units")

  await page.getByRole("button", { name: "Edit Account" }).click()
  const editDialog = page.getByRole("dialog", { name: "Edit Account" })
  await editDialog.getByRole("radio", { name: /Reserve/ }).check()
  await editDialog.getByRole("button", { name: "Save" }).click()
  await expect(
    editDialog.getByText("Remove its Holdings before it stops being an Investment"),
  ).toBeVisible()
  await editDialog.getByRole("button", { name: "Cancel" }).click()

  await page.getByRole("link", { name: "Accounts", exact: true }).first().click()
  await page.getByRole("link", { name: /Investment overview/ }).click()
  await expect(page.getByRole("heading", { name: "Investment", level: 1 })).toBeVisible()
  await expect(page.getByRole("region", { name: "Total market value" })).toContainText("€1,000.00")
  await expect(page.getByRole("region", { name: "Asset-class mix" })).toContainText("100%")
  await expect(page.getByRole("region", { name: "Concentrated in single stocks" })).toContainText(
    "Galp is 20% of your Investment, above the 10% Concentration Limit.",
  )

  await page.getByRole("link", { name: /Broker/ }).click()
  await holdings.getByRole("button", { name: /Galp/ }).click()
  const edit = page.getByRole("dialog", { name: "Edit Holding" })
  await edit.getByRole("button", { name: "Remove Holding" }).click()
  await edit.getByRole("button", { name: "Remove for good" }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByRole("region", { name: "Market value" })).toContainText("€800.00")
})

test("the Owner finds the Import history and undoes an Import", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const accountDialog = page.getByRole("dialog", { name: "Open an Account" })
  await accountDialog.getByLabel("Name").fill("Santander Joint")
  await accountDialog.getByRole("radio", { name: /Operating Cash/ }).check()
  await accountDialog.getByRole("button", { name: "Open Account" }).click()
  await page.getByRole("link", { name: /Santander Joint/ }).click()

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

  const history = page.locator("details", { hasText: "Import history (1)" })
  await expect(history).toBeVisible()
  await expect(history.getByText("movimentos-setembro.xls")).toBeHidden()
  await history.getByText("Import history (1)").click()
  await expect(history.getByText("movimentos-setembro.xls")).toBeVisible()
  await expect(history).toContainText("19 new / 0 skipped")

  await history.getByRole("button", { name: "Undo the Import of movimentos-setembro.xls" }).click()
  await history.getByRole("button", { name: "Remove Transactions (19)" }).click()

  await expect(page.getByText("Import history")).toBeHidden()
  await expect(page.getByText("No Transactions yet")).toBeVisible()
})

test("the Owner categorises a Transaction from its row, in either language", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const accountDialog = page.getByRole("dialog", { name: "Open an Account" })
  await accountDialog.getByLabel("Name").fill("Wallet cash")
  await accountDialog.getByRole("radio", { name: /Operating Cash/ }).check()
  await accountDialog.getByRole("button", { name: "Open Account" }).click()
  await page.getByRole("link", { name: /Wallet cash/ }).click()

  await page.getByRole("button", { name: "Add Transaction" }).first().click()
  const add = page.getByRole("dialog", { name: "Add a Transaction" })
  await add.getByLabel("Amount").fill("18")
  await add.getByLabel("Description").fill("Dinner out")
  await add.getByRole("button", { name: "Save" }).click()
  await expect(add).toBeHidden()

  const ledger = page.getByRole("region", { name: "Transactions on this Account" })
  const chip = ledger.getByRole("button", { name: "Add Category" })
  await chip.click()
  const picker = page.getByRole("dialog", { name: "Choose a Category" })
  // Money out can only be an Expense.
  await expect(picker.getByRole("button", { name: "Salary" })).toBeHidden()
  await picker.getByRole("button", { name: "Restaurants" }).click()
  await expect(picker).toBeHidden()

  const category = ledger.getByRole("button", { name: /Restaurants/ })
  await expect(category).toHaveText("Food › Restaurants · Non-essential")
  await expect(category).toBeFocused()

  await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: page.url() }])
  await page.reload()
  await expect(page.getByText("Alimentação › Restaurantes · Não essencial")).toBeVisible()

  await page.getByText("Alimentação › Restaurantes").click()
  await page.getByRole("button", { name: "Retirar a Categoria" }).click()
  await expect(page.getByRole("button", { name: "Escolher Categoria" })).toBeVisible()
})

test("the Owner is told when a Category could not be saved", async ({ page, context }) => {
  await page.goto("/")
  await page.getByRole("link", { name: /Wallet cash/ }).click()
  await page.getByRole("button", { name: "Add Category" }).click()
  const picker = page.getByRole("dialog", { name: "Choose a Category" })

  const otherTab = await context.newPage()
  await otherTab.goto(page.url())
  await otherTab.getByRole("button", { name: /^Dinner out/ }).click()
  await otherTab.getByRole("button", { name: "Delete" }).click()
  await otherTab.getByRole("button", { name: "Delete for good" }).click()
  await expect(otherTab.getByRole("button", { name: /^Dinner out/ })).toBeHidden()

  await picker.getByRole("button", { name: "Restaurants" }).click()

  await expect(picker).toBeHidden()
  await expect(page.getByRole("status")).toHaveText(
    "The Transaction had changed or been deleted, so the Category was not saved.",
  )
})

test("the Owner filters the Categories by name, ignoring case and accents", async ({ page }) => {
  await page
    .context()
    .addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: "http://127.0.0.1:3200" }])
  await page.goto("/")
  await page.getByRole("link", { name: /Wallet cash/ }).click()
  await page.getByRole("button", { name: "Adicionar movimento" }).first().click()
  const add = page.getByRole("dialog")
  await add.getByLabel("Montante").fill("9")
  await add.getByLabel("Descrição").fill("Comprimidos")
  await add.getByRole("button", { name: "Guardar" }).click()
  await expect(add).toBeHidden()

  await page.getByRole("button", { name: "Escolher Categoria" }).click()
  const picker = page.getByRole("dialog", { name: "Escolher uma Categoria" })
  const filter = picker.getByRole("searchbox", { name: "Filtrar Categorias" })
  const options = picker.getByRole("group", { name: "Categorias" }).getByRole("button")

  // A match keeps the Category it sits under.
  await filter.fill("FARMACIA")
  await expect(options).toHaveText(["Saúde", "Farmácia"])
  // Matching a parent shows everything under it.
  await filter.fill("saude")
  await expect(options).toHaveText(["Saúde", "Farmácia", "Consultas"])

  await filter.fill("xyz")
  await expect(options).toHaveCount(0)
  await expect(picker.getByText("Nenhuma Categoria corresponde.")).toBeVisible()

  await filter.fill("farm")
  await picker.getByRole("button", { name: "Farmácia" }).click()
  await expect(page.getByText("Saúde › Farmácia · Essencial")).toBeVisible()

  // Each opening starts unfiltered. Reopened mid-closing, it would be the same one.
  await expect(picker).toBeHidden()
  await page.getByText("Saúde › Farmácia · Essencial").click()
  await expect(filter).toHaveValue("")
})

test("money in under an Expense Category is labelled a Refund, in either language", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const accountDialog = page.getByRole("dialog", { name: "Open an Account" })
  await accountDialog.getByLabel("Name").fill("Refunds cash")
  await accountDialog.getByRole("radio", { name: /Operating Cash/ }).check()
  await accountDialog.getByRole("button", { name: "Open Account" }).click()
  await page.getByRole("link", { name: /Refunds cash/ }).click()

  await page.getByRole("button", { name: "Add Transaction" }).first().click()
  const add = page.getByRole("dialog", { name: "Add a Transaction" })
  await add.getByRole("radio", { name: "Money in" }).check()
  await add.getByLabel("Amount").fill("25")
  await add.getByLabel("Description").fill("Returned shoes")
  await add.getByRole("button", { name: "Save" }).click()
  await expect(add).toBeHidden()

  const ledger = page.getByRole("region", { name: "Transactions on this Account" })
  const line = ledger.getByRole("button", { name: /^Returned shoes/ })
  await expect(line).not.toContainText("Refund")

  await ledger.getByRole("button", { name: "Add Category" }).click()
  const picker = page.getByRole("dialog", { name: "Choose a Category" })
  await picker.getByRole("button", { name: "Clothing" }).click()
  await expect(picker).toBeHidden()
  await expect(line).toContainText("Refund")

  await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: page.url() }])
  await page.reload()
  await expect(page.getByRole("button", { name: /^Returned shoes/ })).toContainText("Reembolso")
})

test("the Owner categorises similar lines together from the Review Queue, in either language", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const accountDialog = page.getByRole("dialog", { name: "Open an Account" })
  await accountDialog.getByLabel("Name").fill("Groceries card")
  await accountDialog.getByRole("radio", { name: /Operating Cash/ }).check()
  await accountDialog.getByRole("button", { name: "Open Account" }).click()
  await page.getByRole("link", { name: /Groceries card/ }).click()

  const add = page.getByRole("dialog", { name: "Add a Transaction" })
  const spend = async (description: string, amount: string) => {
    await page.getByRole("button", { name: "Add Transaction" }).first().click()
    await add.getByLabel("Amount").fill(amount)
    await add.getByLabel("Description").fill(description)
    await add.getByRole("button", { name: "Save" }).click()
    await expect(add).toBeHidden()
  }
  await spend("MERCADO AZUL", "10")
  await spend("Mercado  Azul", "20")
  await spend("Quiosque Azul", "3")

  await page
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: /Review Queue \d+ waiting/ })
    .click()
  const queue = page.getByRole("region", { name: "Uncategorised" })
  await queue.getByLabel("Filter by description").fill("azul")
  await expect(queue.getByRole("listitem")).toHaveCount(3)

  // Once a line is ticked, the selection bar offers the others like it.
  const similar = queue.getByRole("button", { name: /^Select similar/ })
  await expect(similar).toHaveCount(0)
  await queue.getByRole("checkbox", { name: /MERCADO AZUL/ }).check()
  await expect(similar).toHaveText("Select similar (+1)")
  await similar.click()
  await expect(similar).toHaveCount(0)
  await expect(queue.getByText("Selected: 2")).toBeVisible()
  await queue.getByRole("button", { name: "Categorise" }).click()
  const picker = page.getByRole("dialog", { name: "Choose a Category" })
  await picker.getByRole("button", { name: "Groceries" }).click()
  await expect(picker).toBeHidden()

  await expect(queue.getByRole("listitem")).toHaveCount(1)
  await expect(queue.getByRole("listitem")).toContainText("Quiosque Azul")

  await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: page.url() }])
  await page.reload()
  const fila = page.getByRole("region", { name: "Sem Categoria" })
  await fila.getByRole("checkbox", { name: /Quiosque Azul/ }).check()
  await fila.getByRole("button", { name: "Categorizar" }).click()
  await page
    .getByRole("dialog", { name: "Escolher uma Categoria" })
    .getByRole("button", { name: "Restaurantes" })
    .click()
  await expect(page.getByText("Quiosque Azul")).toBeHidden()
})

test("the Owner overrides the Essential flag of one Transaction, in either language", async ({
  page,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account" }).click()
  const accountDialog = page.getByRole("dialog", { name: "Open an Account" })
  await accountDialog.getByLabel("Name").fill("Dentist fund")
  await accountDialog.getByRole("radio", { name: /Operating Cash/ }).check()
  await accountDialog.getByRole("button", { name: "Open Account" }).click()
  await page.getByRole("link", { name: /Dentist fund/ }).click()

  await page.getByRole("button", { name: "Add Transaction" }).first().click()
  const add = page.getByRole("dialog", { name: "Add a Transaction" })
  await add.getByLabel("Amount").fill("240")
  await add.getByLabel("Description").fill("Emergency dentist")
  await add.getByRole("button", { name: "Save" }).click()
  await expect(add).toBeHidden()

  const ledger = page.getByRole("region", { name: "Transactions on this Account" })
  await ledger.getByRole("button", { name: "Add Category" }).click()
  const picker = page.getByRole("dialog", { name: "Choose a Category" })
  await picker.getByRole("button", { name: "Restaurants" }).click()
  await expect(picker).toBeHidden()

  const chip = ledger.getByRole("button", { name: /Restaurants/ })
  await chip.click()
  const essential = picker.getByRole("radio", { name: "Essential", exact: true })
  await essential.click()
  await expect(essential).toBeChecked()
  await page.keyboard.press("Escape")
  await expect(chip).toHaveText("Food › Restaurants · Essential (override)")

  // The override outlives the Category, and the line still says so.
  await chip.click()
  await picker.getByRole("button", { name: "Remove Category" }).click()
  await expect(picker).toBeHidden()
  const bare = ledger.getByRole("button", { name: /Add Category/ })
  await expect(bare).toHaveText("Add Category · Essential (override)")
  await bare.click()
  await picker.getByRole("button", { name: "Restaurants" }).click()
  await expect(picker).toBeHidden()

  await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: page.url() }])
  await page.reload()
  const chipPt = page.getByRole("button", { name: /Restaurantes/ })
  await expect(chipPt).toHaveText("Alimentação › Restaurantes · Essencial (alterado)")
  await chipPt.click()
  const byDefault = page.getByRole("radio", { name: "Por omissão" })
  await byDefault.click()
  await expect(byDefault).toBeChecked()
  await page.keyboard.press("Escape")
  await expect(chipPt).toHaveText("Alimentação › Restaurantes · Não essencial")
})

test("the Owner confirms, undoes and relinks a Transfer, and sets its day window, in either language", async ({
  page,
}) => {
  await page.goto("/")
  const openWith = async (account: string, direction: string) => {
    await page.goto("/")
    await page.getByRole("button", { name: "Open Account" }).click()
    const dialog = page.getByRole("dialog", { name: "Open an Account" })
    await dialog.getByLabel("Name").fill(account)
    await dialog.getByRole("radio", { name: /Operating Cash/ }).check()
    await dialog.getByRole("button", { name: "Open Account" }).click()
    await page.getByRole("link", { name: new RegExp(account) }).click()
    await page.getByRole("button", { name: "Add Transaction" }).first().click()
    const add = page.getByRole("dialog", { name: "Add a Transaction" })
    await add.getByRole("radio", { name: direction }).check()
    await add.getByLabel("Amount").fill("777.01")
    await add.getByLabel("Description").fill(`Moved ${account}`)
    await add.getByRole("button", { name: "Save" }).click()
    await expect(add).toBeHidden()
  }
  await openWith("Pocket out", "Money out")
  await openWith("Pocket in", "Money in")

  await page.goto("/review")
  const suggestions = page.getByRole("region", { name: "Suggested Transfers" })
  const suggestion = suggestions.getByRole("listitem").filter({ hasText: "Moved Pocket out" })
  await expect(suggestion).toContainText("From Pocket out")
  await expect(suggestion).toContainText("To Pocket in")
  await suggestion.getByRole("button", { name: "Confirm Transfer" }).click()
  await expect(suggestion).toBeHidden()

  await page.goto("/")
  await page.getByRole("link", { name: /Pocket in/ }).click()
  const ledger = page.getByRole("region", { name: "Transactions on this Account" })
  await expect(ledger.getByText("From Pocket out")).toBeVisible()
  await ledger.getByRole("button", { name: "Undo Transfer" }).click()
  await expect(ledger.getByText("From Pocket out")).toBeHidden()

  await ledger.getByRole("button", { name: "Link as Transfer" }).click()
  const link = page.getByRole("dialog", { name: "Link as a Transfer" })
  await link.getByRole("button", { name: /Moved Pocket out/ }).click()
  await expect(link).toBeHidden()
  await expect(ledger.getByText("From Pocket out")).toBeVisible()

  await page.goto("/settings")
  const window = page.getByRole("group", { name: "Transfer day window" })
  const value = window.getByRole("status")
  const fewer = window.getByRole("button", { name: "Fewer days" })
  await expect(value).toHaveText("3 days")
  await fewer.click()
  await expect(value).toHaveText("2 days")
  await fewer.click()
  await expect(value).toHaveText("1 day")
  await expect(fewer).toBeDisabled()
  // Every value the number takes, to catch it flicking back while a choice is saved.
  await value.evaluate((output) => {
    const seen: string[] = [output.textContent]
    Object.assign(output, { seen })
    new MutationObserver(() => {
      if (output.textContent !== seen.at(-1)) seen.push(output.textContent)
    }).observe(output, { subtree: true, childList: true, characterData: true })
  })
  const stepUpTo = async (last: number, days = 2): Promise<void> => {
    await window.getByRole("button", { name: "More days" }).click()
    await expect(value).toHaveText(`${days} days`)
    await expect(window).toHaveAttribute("aria-busy", "false")
    if (days < last) await stepUpTo(last, days + 1)
  }
  await stepUpTo(7)
  expect(await value.evaluate((output): unknown => Reflect.get(output, "seen"))).toEqual([
    "1 day",
    ...[2, 3, 4, 5, 6, 7].map((days) => `${days} days`),
  ])
  await page.reload()
  await expect(value).toHaveText("7 days")

  await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: page.url() }])
  await page.reload()
  await expect(
    page.getByRole("group", { name: "Intervalo para transferências internas" }).getByRole("status"),
  ).toHaveText("7 dias")
  await page.goto("/")
  await page.getByRole("link", { name: /Pocket out/ }).click()
  await expect(page.getByText("Para Pocket in")).toBeVisible()
  await expect(page.getByRole("button", { name: "Anular transferência interna" })).toBeVisible()
})

/** Adds money out, dated today, to a new Account, so the current month has something to report. */
const spend = async (page: Page, account: string) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Open Account", exact: true }).click()
  const open = page.getByRole("dialog", { name: "Open an Account" })
  await open.getByLabel("Name").fill(account)
  await open.getByRole("radio", { name: /Operating Cash/ }).check()
  await open.getByRole("button", { name: "Open Account" }).click()
  await expect(open).toBeHidden()
  await page.getByRole("link", { name: new RegExp(account) }).click()
  await page.getByRole("button", { name: "Add Transaction" }).first().click()
  const add = page.getByRole("dialog", { name: "Add a Transaction" })
  await add.getByLabel("Amount").fill("12.50")
  await add.getByRole("radio", { name: "Money out" }).check()
  await add.getByLabel("Description").fill("Synthetic report line")
  await add.getByRole("button", { name: "Save" }).click()
  await expect(add).toBeHidden()
}

test("the Owner reads the monthly figures in English and Portuguese", async ({ page }) => {
  await spend(page, "Reports Account")
  await page.getByRole("link", { name: "Reports", exact: true }).click()

  await expect(page.getByRole("heading", { name: "Reports", level: 1 })).toBeVisible()
  const tab = (name: string) => page.getByRole("tab", { name })
  // Other specs share the database, so only the current month's labels are certain.
  await tab("Month by month").click()
  const month = page.getByRole("region").filter({ hasText: "Savings rate" }).first()
  await expect(month).toContainText("In progress")
  await expect(month).toContainText("Revenue")
  await expect(month).toContainText("Expenses")
  await expect(month).toContainText("Net Savings")
  await expect(month).toContainText("Transactions still to review")

  // Both charts open on the twelve months ending now, with the current one selected.
  await tab("Revenue and Expenses").click()
  const trend = page.getByRole("region", { name: "Monthly Revenue and Expenses" })
  const savings = page.getByRole("region", { name: "Monthly Net Savings" })
  await expect(trend.getByRole("button")).toHaveCount(12)
  const selected = trend.getByRole("group", { name: "Selected month" })
  await expect(selected).toContainText("In progress")
  await expect(selected).toContainText(/Revenue\s*€/)
  await expect(selected).toContainText(/Expenses\s*€/)
  // Pointing at or tabbing to a month reads out its figures, empty months included.
  const oldest = trend.getByRole("button").first()
  await oldest.scrollIntoViewIfNeeded()
  await oldest.hover()
  await expect(selected).toContainText(/Revenue\s*€0\.00/)
  await expect(selected).not.toContainText("In progress")
  await trend.getByRole("button").last().focus()
  await expect(selected).toContainText("In progress")
  await expect(trend.getByRole("button").last()).toHaveAccessibleName(/Revenue €.*Expenses €/)

  // Clicking a month breaks it down by Category, under the chart.
  await trend.getByRole("button").last().click()
  const detail = page.getByRole("region", { name: /breakdown$/ })
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(detail).toBeInViewport()
  const spent = detail.getByRole("region", { name: "Expenses by Category" })
  await expect(spent.getByRole("listitem").filter({ hasText: "Uncategorised" })).toBeVisible()
  await expect(detail.getByRole("region", { name: "Revenue by Category" })).toBeVisible()
  await detail.getByRole("button", { name: "Close" }).click()
  await expect(detail).toBeHidden()
  await expect(trend.getByRole("button").last()).toBeFocused()
  await tab("Net Savings").click()
  await expect(savings.getByRole("button")).toHaveCount(12)
  await expect(savings.getByRole("button").last()).toHaveAccessibleName(/Net Savings -€/)
  await savings.getByRole("button").first().click()
  await expect(detail).toContainText("No Expenses in this month.")
  await expect(detail).toContainText("No Revenue in this month.")
  // Clicking the month again puts it away.
  await savings.getByRole("button").first().click()
  await expect(detail).toBeHidden()

  // The period starts on those twelve months and stays in the address.
  const period = page.getByRole("region", { name: "Period" })
  const breakdown = page.getByRole("region", { name: "Expenses by Category" })
  await tab("Categories").click()
  await expect(breakdown.getByRole("definition")).toHaveCount(4)
  await expect(breakdown.getByTestId("essential-split")).toBeVisible()
  await expect(breakdown.getByRole("listitem").filter({ hasText: "Uncategorised" })).toBeVisible()
  const thisMonth = await period.getByLabel("To").inputValue()
  await period.getByLabel("From").selectOption(thisMonth)
  await expect(period.getByLabel("To")).toHaveValue("")
  await tab("Revenue and Expenses").click()
  await expect(trend.getByRole("button")).toHaveCount(1)
  await page.goto("/reports?from=2020-01")
  // Month by month follows the period too: nothing happened in January 2020.
  await tab("Month by month").click()
  await expect(page.getByText("No Transactions in this period.")).toBeVisible()
  await tab("Categories").click()
  await expect(breakdown).toContainText("No Expenses in this period.")
  await period.getByLabel("To").selectOption(thisMonth)
  await expect(page).toHaveURL(new RegExp(`from=2020-01&to=${thisMonth}`))
  await expect(breakdown.getByRole("listitem").filter({ hasText: "Uncategorised" })).toBeVisible()

  // A long period scrolls inside its chart, never the page, on a phone too.
  await page.setViewportSize({ width: 375, height: 812 })
  await page.reload()
  await tab("Revenue and Expenses").click()
  await trend.getByRole("heading").scrollIntoViewIfNeeded()
  await trend.getByText("Faded columns").scrollIntoViewIfNeeded()
  await expect(trend.getByRole("button").last()).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.setViewportSize({ width: 1280, height: 720 })

  await page.context().addCookies([{ name: "PARAGLIDE_LOCALE", value: "pt-PT", url: page.url() }])
  await page.reload()
  await expect(page.getByRole("heading", { name: "Relatórios", level: 1 })).toBeVisible()
  await tab("Mês a mês").click()
  const mes = page.getByRole("region").filter({ hasText: "Taxa de poupança" }).first()
  await expect(mes).toContainText("Em curso")
  await expect(mes).toContainText("Poupança líquida")
  await expect(mes).toContainText("Movimentos por rever")
  await tab("Receita e Despesa").click()
  const tendencia = page.getByRole("region", { name: "Receita e Despesa por mês" })
  const escolhido = tendencia.getByRole("group", { name: "Mês selecionado" })
  await expect(escolhido).toContainText("Receita")
  await expect(escolhido).toContainText("Despesa")
  await expect(tendencia.getByRole("button").last()).toHaveAccessibleName(
    /Receita .*€.*Despesa .*€/,
  )
  await tab("Poupança líquida").click()
  await expect(
    page.getByRole("region", { name: "Poupança líquida por mês" }).getByRole("button").last(),
  ).toHaveAccessibleName(/Poupança líquida -\d.*€/)
  const periodo = page.getByRole("region", { name: "Período" })
  await expect(periodo.getByLabel("De", { exact: true })).toHaveValue("2020-01")
  await tab("Categorias").click()
  const despesa = page.getByRole("region", { name: "Despesa por Categoria" })
  await expect(despesa).toContainText("Não essencial")
  await expect(despesa.getByRole("listitem").filter({ hasText: "Sem Categoria" })).toBeVisible()
})
