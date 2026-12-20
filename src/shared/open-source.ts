// Where SkyLearn's code, documentation and licence live. The landing page shows these links only
// once they are switched on: the repository is still private; the documentation is online.

/** The source code. Every instance links to it once the repository is public. */
export const SOURCE_CODE = { url: "https://github.com/Skyfay/SkyLearn", public: false } as const

/** Documentation, with the self-hosting guide. */
export const DOCS = { url: "https://docs.skylearn.app", selfHostingPath: "/self-hosting", available: true } as const

/** SPDX id of the licence (LICENSE in the repository). */
export const LICENSE: string | null = "AGPL-3.0-only"
