// Provided by the content plugin in vite.config.ts: the item keys, exercises and versions of the
// content this Worker ships with.
declare module "virtual:skylearn/content-index" {
  const index: import("@shared/learning/upload").ContentIndex
  export default index
}
