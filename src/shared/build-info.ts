// The app version and commit of this build, written in by vite.config.ts (define). Tests and other
// tools that do not run Vite see "dev" and no commit.

declare const __SKYLEARN_VERSION__: string | undefined
declare const __SKYLEARN_COMMIT__: string | null | undefined

export const APP_VERSION: string = typeof __SKYLEARN_VERSION__ === "string" ? __SKYLEARN_VERSION__ : "dev"
export const APP_COMMIT: string | null = typeof __SKYLEARN_COMMIT__ === "string" ? __SKYLEARN_COMMIT__ : null
