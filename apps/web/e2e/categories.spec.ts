import { expect, test } from "@playwright/test"

test("the Owner adds, moves and removes a Category", async ({ page }) => {
  await page.goto("/settings")
  await page.getByRole("link", { name: "Categories" }).click()
  await expect(page.getByRole("heading", { name: "Categories", level: 1 })).toBeVisible()

  await page.getByRole("button", { name: "New Category" }).click()
  const add = page.getByRole("dialog", { name: "New Category" })
  await add.getByRole("button", { name: "Save" }).click()
  await expect(add.getByText("Name is required")).toBeVisible()
  await add.getByLabel("Name").fill("Pets")
  await add.getByRole("button", { name: "Save" }).click()
  await expect(add).toBeHidden()

  await page.getByRole("button", { name: "Edit Pets" }).click()
  const edit = page.getByRole("dialog", { name: "Edit Category" })
  await edit.getByLabel("Name").fill("Animals")
  await edit.getByLabel("Inside").selectOption({ label: "Leisure" })
  await edit.getByRole("checkbox", { name: "Essential" }).check()
  await edit.getByRole("button", { name: "Save" }).click()
  await expect(edit).toBeHidden()

  await page.getByRole("button", { name: "Edit Leisure › Animals" }).click()
  await expect(edit.getByRole("checkbox", { name: "Essential" })).toBeChecked()
  await edit.getByRole("button", { name: "Remove Category" }).click()
  await edit.getByRole("button", { name: "Remove for good" }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByRole("button", { name: "Edit Leisure › Animals" })).toHaveCount(0)
})

test.describe("in a pt-PT browser", () => {
  test.use({ locale: "pt-PT" })

  test("the Owner is asked where a used Category's Transactions go", async ({ page }) => {
    // The specs share one database, so only a Category made here is removed.
    await page.goto("/settings/categories")
    await page.getByRole("button", { name: "Nova categoria" }).click()
    const add = page.getByRole("dialog", { name: "Nova categoria" })
    await add.getByLabel("Nome").fill("Mercearia")
    await add.getByLabel("Dentro de").selectOption({ label: "Alimentação" })
    await add.getByRole("button", { name: "Guardar" }).click()
    await expect(add).toBeHidden()

    await page.goto("/")
    await page
      .getByRole("button", { name: /Abrir (a primeira )?conta/ })
      .first()
      .click()
    const open = page.getByRole("dialog", { name: "Abrir uma conta" })
    await open.getByLabel("Nome").fill("Carteira de categorias")
    await open.getByRole("radio", { name: /Dinheiro corrente/ }).check()
    await open.getByRole("button", { name: "Abrir conta" }).click()
    await expect(open).toBeHidden()
    await page.getByRole("link", { name: /Carteira de categorias/ }).click()

    await page.getByRole("button", { name: "Adicionar movimento" }).first().click()
    const entry = page.getByRole("dialog")
    await entry.getByLabel("Montante").fill("12,34")
    await entry.getByLabel("Descrição").fill("Mercado")
    await entry.getByRole("button", { name: "Guardar" }).click()
    await expect(entry).toBeHidden()
    await page.getByRole("button", { name: "Escolher categoria" }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Mercearia" }).click()
    await expect(page.getByRole("dialog")).toBeHidden()

    await page.goto("/settings/categories")
    await expect(page.getByRole("heading", { name: "Categorias", level: 1 })).toBeVisible()
    await page.getByRole("button", { name: "Editar Alimentação › Mercearia" }).click()
    const edit = page.getByRole("dialog", { name: "Editar categoria" })
    await edit.getByRole("button", { name: "Remover categoria" }).click()
    await edit
      .getByLabel("Mover os movimentos (1) para")
      .selectOption({ label: "Alimentação › Restaurantes" })
    await edit.getByRole("button", { name: "Remover definitivamente" }).click()
    await expect(edit).toBeHidden()

    await page.goto("/")
    await page.getByRole("link", { name: /Carteira de categorias/ }).click()
    await expect(page.getByText("Alimentação › Restaurantes")).toBeVisible()
  })
})
