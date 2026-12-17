// Vite's ?raw imports (a file of the repository as text), for tests; Vitest resolves them.
declare module "*?raw" {
  const text: string
  export default text
}
