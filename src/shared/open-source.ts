// Where SkyLearn's code, documentation and licence live. The landing page shows these links only
// once they are switched on: the repository is still private and the documentation not written.

/** The source code. Every instance links to it once the repository is public. */
export const SOURCE_CODE = { url: "https://github.com/Skyfay/SkyLearn", public: false } as const

/** Documentation, with the self-hosting guide. */
export const DOCS = { url: "https://docs.skylearn.app", selfHostingPath: "/self-hosting", available: false } as const

/** SPDX id of the licence, null until one is chosen (it comes with the public repository). */
export const LICENSE: string | null = null
