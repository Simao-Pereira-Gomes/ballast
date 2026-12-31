import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"

interface Words {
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
  toAccount: string
  newAccount: string
  confirm: string
  reject: string
  known: string
}

/** Opens an Account and leaves the page on it. */
const openAccount = async (page: Page, words: Words, account: string) => {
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
}

const addLine = async (page: Page, words: Words, description: string) => {
  await page.getByRole("button", { name: words.add }).first().click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel(words.description).fill(description)
  await dialog.getByLabel(words.amount).fill("75.00")
  await dialog.getByRole("button", { name: words.save }).click()
  await expect(dialog).toBeHidden()
}

/**
 * Marks one line as a Transfer to a new Account, then confirms the suggestion
 * for the next line like it and dismisses the one after.
 */
const markAndConfirm = async (page: Page, words: Words, name: string) => {
  const description = `${name} 0001`
  await openAccount(page, words, `${name} source`)
  await addLine(page, words, description)

  await page.goto("/review")
  const lines = page.getByRole("listitem").filter({ hasText: name })
  await lines.getByRole("button", { name: words.toAccount }).click()
  await page.getByRole("button", { name: words.newAccount }).click()
  const open = page.getByRole("dialog", { name: words.dialog })
  await open.getByLabel(words.name).fill(`${name} target`)
  await open.getByRole("radio", { name: words.role }).check()
  await open.getByRole("button", { name: words.submit }).click()
  const choose = page.getByRole("dialog", { name: words.toAccount })
  await choose.getByRole("button", { name: words.confirm }).click()
  await expect(choose).toBeHidden()
  await expect(lines).toHaveCount(0)

  const source = async () => {
    await page.goto("/")
    await page
      .getByRole("region", { name: words.accounts })
      .getByRole("link", { name: new RegExp(`${name} source`) })
      .click()
  }
  await source()
  await addLine(page, words, `${name} 0002`)
  await addLine(page, words, `${name} 0003`)

  await page.goto("/review")
  const known = page.getByRole("region", { name: words.known }).getByRole("listitem")
  await known
    .filter({ hasText: `${name} 0002` })
    .getByRole("button", { name: words.confirm })
    .click()
  await expect(lines.filter({ hasText: `${name} 0002` })).toHaveCount(0)
  await known
    .filter({ hasText: `${name} 0003` })
    .getByRole("button", { name: words.reject })
    .click()
  await expect(known.filter({ hasText: name })).toHaveCount(0)
  await expect(lines.getByRole("button", { name: words.toAccount })).toBeVisible()
}

test("the Owner marks a line as a Transfer to another Account", async ({ page }) => {
  await markAndConfirm(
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
      toAccount: "Transfer to another account",
      newAccount: "Open a new Account",
      confirm: "Confirm Transfer",
      reject: "Not a Transfer",
      known: "Transfers like ones you marked",
    },
    "Corretora Exemplo",
  )
})

test.describe("in a pt-PT browser", () => {
  test.use({ locale: "pt-PT" })

  test("the Owner marks a Transfer to another Account in Portuguese", async ({ page }) => {
    await markAndConfirm(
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
        toAccount: "Transferência interna para outra Conta",
        newAccount: "Abrir uma conta nova",
        confirm: "Confirmar transferência interna",
        reject: "Não é uma transferência interna",
        known: "Transferências internas como as que indicou",
      },
      "Poupança Exemplo",
    )
  })
})
