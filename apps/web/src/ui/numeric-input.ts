/** What a numeric field keeps of what is typed or pasted into it. */

export const keepDigits = (text: string, length: number): string =>
  text.replaceAll(/\D/g, "").slice(0, length)

/** Digits with at most one point or comma and two decimals after it. */
export const keepDecimal = (text: string, wholeLength: number): string => {
  const [whole = "", ...rest] = text.replaceAll(/[^\d.,]/g, "").split(/(?=[.,])/)
  const [fraction] = rest
  return fraction === undefined
    ? whole.slice(0, wholeLength)
    : whole.slice(0, wholeLength) + fraction.slice(0, 1) + keepDigits(rest.join(""), 2)
}
