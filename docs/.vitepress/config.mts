import { defineConfig } from "vitepress"

const description =
  "A learning app for phone and desktop with spaced repetition. Learn countries, flags, the periodic table, general knowledge and more, on skylearn.app or on your own instance."

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "SkyLearn Docs",
  description,
  lang: "en-US",
  srcExclude: ["CLAUDE.md", "README.md"],
  cleanUrls: true,
  lastUpdated: true,
  sitemap: { hostname: "https://docs.skylearn.app" },
  ignoreDeadLinks: [/localhost/],
  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    ["meta", { name: "robots", content: "index, follow" }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:title", content: "SkyLearn Docs" }],
    ["meta", { property: "og:description", content: description }],
  ],
  themeConfig: {
    logo: "/logo.svg",
    siteTitle: "SkyLearn",

    nav: [
      { text: "Guide", link: "/guide/introduction" },
      { text: "Self-Hosting", link: "/self-hosting/" },
      { text: "Contributing", link: "/developer-guide/" },
      {
        text: "Links",
        items: [
          { text: "skylearn.app", link: "https://skylearn.app" },
          { text: "Changelog", link: "/changelog" },
          { text: "GitHub", link: "https://github.com/Skyfay/SkyLearn" },
        ],
      },
    ],

    sidebar: {
      "/guide/": [
        {
          text: "Guide",
          items: [{ text: "Introduction", link: "/guide/introduction" }],
        },
      ],
      "/self-hosting/": [
        {
          text: "Self-Hosting",
          items: [
            { text: "Overview", link: "/self-hosting/" },
            { text: "Deploy on Cloudflare", link: "/self-hosting/cloudflare" },
            { text: "Run with Docker", link: "/self-hosting/docker" },
            { text: "Updates", link: "/self-hosting/updates" },
          ],
        },
        {
          text: "Configuration",
          items: [
            { text: "Environment variables", link: "/self-hosting/environment-variables" },
            { text: "Reference", link: "/self-hosting/configuration" },
            { text: "Mail", link: "/self-hosting/mail" },
            { text: "Registration", link: "/self-hosting/registration" },
            { text: "OpenID Connect", link: "/self-hosting/oidc" },
            { text: "Start and legal pages", link: "/self-hosting/pages" },
          ],
        },
      ],
      "/developer-guide/": [
        {
          text: "Contributing",
          items: [
            { text: "Overview", link: "/developer-guide/" },
            { text: "Local setup", link: "/developer-guide/setup" },
            { text: "Documentation", link: "/developer-guide/docs" },
            { text: "Pull request previews", link: "/developer-guide/previews" },
          ],
        },
      ],
    },

    socialLinks: [{ icon: "github", link: "https://github.com/Skyfay/SkyLearn" }],

    search: { provider: "local" },

    editLink: {
      pattern: "https://github.com/Skyfay/SkyLearn/edit/dev/docs/:path",
      text: "Edit this page on GitHub",
    },

    lastUpdated: {
      text: "Last updated",
      formatOptions: { dateStyle: "medium" },
    },

    footer: {
      message: 'Released under the <a href="https://github.com/Skyfay/SkyLearn/blob/main/LICENSE">GNU Affero General Public License v3.0</a>.',
    },
  },
})
