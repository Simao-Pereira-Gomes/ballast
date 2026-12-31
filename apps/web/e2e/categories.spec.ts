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
  // The parent is picked from a list that can be searched.
  await edit.getByRole("button", { name: "Inside None (main Category)" }).click()
  await edit.getByRole("searchbox", { name: "Filter Categories" }).fill("leis")
  await expect(edit.getByRole("button", { name: "Food", exact: true })).toHaveCount(0)
  await edit.getByRole("button", { name: "Leisure", exact: true }).click()
  await expect(edit.getByRole("button", { name: "Inside Leisure" })).toBeFocused()
  await edit.getByRole("switch", { name: "Essential" }).click()
  await edit.getByRole("button", { name: "Save" }).click()
  await expect(edit).toBeHidden()

  await page.getByRole("button", { name: "Edit Leisure › Animals" }).click()
  await expect(edit.getByRole("switch", { name: "Essential" })).toBeChecked()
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
    await add.getByRole("button", { name: "Dentro de Nenhuma (Categoria principal)" }).click()
    await add.getByRole("button", { name: "Alimentação", exact: true }).click()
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
    await edit.getByRole("button", { name: /^Mover os movimentos \(1\) para / }).click()
    await edit.getByRole("searchbox", { name: "Filtrar Categorias" }).fill("restau")
    await edit.getByRole("button", { name: "Alimentação › Restaurantes", exact: true }).click()
    await edit.getByRole("button", { name: "Remover definitivamente" }).click()
    await expect(edit).toBeHidden()

    await page.goto("/")
    await page.getByRole("link", { name: /Carteira de categorias/ }).click()
    await expect(page.getByText("Alimentação › Restaurantes")).toBeVisible()
  })
})

test("the Owner collapses and filters the Categories", async ({ page }) => {
  await page.goto("/settings/categories")
  const category = (path: string) => page.getByRole("button", { name: `Edit ${path}`, exact: true })

  await page.getByRole("button", { name: "Collapse Housing" }).click()
  await expect(category("Housing › Rent")).toBeHidden()
  await expect(category("Housing")).toBeVisible()
  await expect(category("Food › Groceries")).toBeVisible()
  await page.getByRole("button", { name: "Expand Housing" }).click()
  await expect(category("Housing › Rent")).toBeVisible()

  await page.getByRole("button", { name: "Collapse all" }).click()
  await expect(category("Housing › Rent")).toBeHidden()
  await expect(category("Food › Groceries")).toBeHidden()

  // Filtering shows what matches, collapsed or not.
  const filter = page.getByRole("searchbox", { name: "Filter Categories" })
  await filter.fill("rent")
  await expect(category("Housing › Rent")).toBeVisible()
  await expect(category("Food")).toBeHidden()
  // The arrows work on the matches too, and a new search shows them all again.
  await page.getByRole("button", { name: "Collapse Housing" }).click()
  await expect(category("Housing › Rent")).toBeHidden()
  await filter.fill("ren")
  await expect(category("Housing › Rent")).toBeVisible()
  await filter.fill("zzz")
  await expect(page.getByText("No Category matches.")).toBeVisible()
  await filter.fill("")
  await expect(category("Housing › Rent")).toBeHidden()

  // A Category added under a collapsed parent is shown.
  await page.getByRole("button", { name: "New Category" }).click()
  const add = page.getByRole("dialog", { name: "New Category" })
  await add.getByLabel("Name").fill("Folded")
  await add.getByRole("button", { name: /^Inside / }).click()
  await add.getByRole("button", { name: "Food", exact: true }).click()
  await add.getByRole("button", { name: "Save" }).click()
  await expect(category("Food › Folded")).toBeVisible()
  await expect(category("Housing › Rent")).toBeHidden()

  await page.getByRole("button", { name: "Collapse all" }).click()
  await page.getByRole("button", { name: "Expand all" }).click()
  await expect(category("Food › Groceries")).toBeVisible()
})
