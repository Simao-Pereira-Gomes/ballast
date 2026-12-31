/** Reading what the Owner typed into a form, before the core checks it. */

/** The trimmed text submitted under `key`; empty when there is none. */
export const formText = (input: unknown, key: string): string => {
  if (typeof input !== "object" || input === null || !(key in input)) return ""
  const value: unknown = Reflect.get(input, key)
  return typeof value === "string" ? value.trim() : ""
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/

/** A real calendar date written as `YYYY-MM-DD`, else `undefined`. */
export const parseIsoDate = (value: string): Temporal.PlainDate | undefined => {
  if (!isoDate.test(value)) return undefined
  try {
    return Temporal.PlainDate.from(value, { overflow: "reject" })
  } catch {
    return undefined
  }
}
