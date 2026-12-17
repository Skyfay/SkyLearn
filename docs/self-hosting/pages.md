# Start and legal pages

## Start page

With `LANDING_PAGE` set to `"true"`, `/` is a public start page that presents the instance, its features and its topics, with a way into the app for guests and signed-in users alike.

Without it, `/` leads straight into the app. That suits instances for a closed group, which have nobody to present themselves to.

The start page uses the instance's name, logo and accent colour, and its footer shows `SERVICES_NAME` with `SERVICES_LINKS`, `FOOTER_NOTE` and the links to the legal pages. See the [configuration reference](/self-hosting/configuration#instance).

## Privacy policy and imprint

Many countries require a privacy policy and an imprint for a public service. An instance can provide them in two ways:

- **Written in the admin dashboard.** Admins write both pages in Markdown, in every language the app offers. They are shown at `/privacy` and `/imprint`, and a language without its own text falls back to another one.
- **On another site.** Set `PRIVACY_URL` and `IMPRINT_URL`, for example when your organisation already has these pages. The links then point there and the pages in the dashboard are not used.

The start page, the sign-in and the account menu link to the pages that exist. While neither is set, no link is shown.

::: warning
The texts are yours to write. SkyLearn ships no template, because what a privacy policy must say depends on where you are and how you run the instance.
:::
