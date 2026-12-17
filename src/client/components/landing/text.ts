// Lists in the landing page messages are written as "a|b|c", and rows of a list as "x=y=z", so
// a translator sees each list as one sentence-like string.

/** "a|b|c" to ["a", "b", "c"]. */
export function split(list: string): string[] {
  return list.split("|").map((entry) => entry.trim())
}

/** "a=1|b=2" to [["a", "1"], ["b", "2"]]. */
export function rows(list: string): string[][] {
  return split(list).map((row) => row.split("=").map((cell) => cell.trim()))
}
