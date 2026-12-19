# Start and legal pages

## Start page

With `LANDING_PAGE` set to `"true"`, `/` is a public start page that presents the instance, its features and its topics, with a way into the app for guests. Signed-in users skip it: `/` takes them straight to their overview, in the language of the address.

Without it, which is the default, `/` leads straight into the app for everyone (to sign-in for visitors while `GUEST_MODE` is `"false"`). That suits instances for a closed group, which have nobody to present themselves to.

The start page uses the instance's name, logo and accent colour. See the [configuration reference](/self-hosting/configuration#instance).

### Footer

The footer of the start page shows the instance's name with `FOOTER_NOTE` under it, followed by its link columns. A column without links is left out.

| Column | Links |
| :--- | :--- |
| Product | The sections of the start page. |
| More | SkyLearn's source code and documentation, and "Sponsor" when `SPONSOR_URL` is set. |
| Your own | Up to three columns from `FOOTER_COLUMNS`. |
| Legal | The privacy policy and the imprint, once the instance has them (see below). |

The bottom row shows the copyright with the instance's name and, with `OPERATOR_NAME` set, "A project by" with the operator's name, linked to `OPERATOR_URL`.

```jsonc
"FOOTER_COLUMNS": [
  {
    "title": { "en": "Services", "de": "Dienste" },
    "links": [
      { "label": "Status", "url": "https://status.example.com" },
      { "label": { "en": "Blog", "de": "Blog" }, "url": "https://blog.example.com" }
    ]
  }
],
"SPONSOR_URL": "https://github.com/sponsors/example",
"OPERATOR_NAME": "Example Club",
"OPERATOR_URL": "https://example.com"
```

In Docker's `.env`, `FOOTER_COLUMNS` is the same JSON on one line.

## Guests

By default anyone can learn without an account. Their progress stays in the browser, and it comes along when they create an account later.

Set `GUEST_MODE` to `"false"` to require an account. Visitors who are not signed in are then sent to the sign-in page, the "Try without an account" links disappear, and the topic pages leave the sitemap and search engines. The start page (with `LANDING_PAGE` on) and its sample quiz stay public. The learning content itself is still served as static files, so this is about the app, not about keeping the content secret.

## Privacy policy and imprint

Many countries require a privacy policy and an imprint for a public service. An instance can provide them in two ways:

- **Written in the admin dashboard.** Admins write each page in Markdown, either once for all languages or per language. They are shown at `/privacy` and `/imprint`. A language without its own text gets the text for all languages, else another language.
- **On another site, set in the admin dashboard.** Under *Legal pages* admins can switch a page to *Link* and enter an address, for example the imprint on the operator's own website. The page's texts stay saved but are not shown while the link is set.
- **On another site, set in the configuration.** `PRIVACY_URL` and `IMPRINT_URL` do the same and go before everything set in the dashboard.

The start page, the sign-in and the account menu link to the pages that exist. A page with neither a link nor a text is not linked anywhere.

::: warning
The texts are yours to write. SkyLearn ships no template, because what a privacy policy must say depends on where you are and how you run the instance.
:::

## Search engines

Every page reaches the browser with its own title, description and language, so search engines and link previews see more than an empty app shell:

- **Indexed:** the start page (only with `LANDING_PAGE` on), `/topics`, each collection and each topic (only with `GUEST_MODE` on), and the privacy policy and imprint written in the admin dashboard. Each in English and German, with `hreflang` links between them and a canonical address on `APP_URL`.
- **Not indexed** (`noindex`): sign-in, setup, recovery, the overview, learning sessions, statistics, settings and the admin dashboard. Unknown addresses answer with status 404.
- `/sitemap.xml` lists the indexed pages in every language, built on `APP_URL`. `/robots.txt` points to it and keeps crawlers out of `/api/`.
- **Public profiles** (`/user/<username>`) are private until their owner switches them on in the settings, and indexed only when the owner also allows search engines; otherwise they are `noindex` and stay out of the sitemap. A private and an unknown profile both answer 404. Each public profile gets its own link preview image (1200 × 630 PNG at `/api/users/<username>/og.png`), drawn by the Worker in the instance's accent colour.
- Link previews (Open Graph and Twitter cards) of the other pages use `OG_IMAGE_URL`, or the SkyLearn card while the instance keeps the default name and logo, otherwise the instance's logo.

An instance for a closed group should set `SEARCH_INDEXING` to `"false"`: `robots.txt` then disallows everything, every page carries `noindex` and `/sitemap.xml` answers 404.

Set `APP_URL` to the address users actually open (with `https://`), because the canonical addresses and the sitemap are built on it.

