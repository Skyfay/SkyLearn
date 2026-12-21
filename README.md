<div align="center">
  <img src="docs/public/logo.svg" alt="SkyLearn Logo" width="120">
</div>

<h1 align="center">SkyLearn</h1>

<p align="center">
  <strong>A learning app for phone and desktop that shows how well you know something and plans your reviews with spaced repetition.</strong>
</p>

<p align="center">
  <a href="https://github.com/Skyfay/SkyLearn/actions/workflows/release.yml"><img src="https://github.com/Skyfay/SkyLearn/actions/workflows/release.yml/badge.svg" alt="Release"></a>
  <a href="https://hub.docker.com/r/skyfay/skylearn"><img src="https://img.shields.io/docker/pulls/skyfay/skylearn?logo=docker&logoColor=white" alt="Docker Pulls"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue.svg" alt="License"></a>
  <a href="https://discord.com/invite/YvgPyky"><img src="https://img.shields.io/discord/580801656707350529?label=Discord&color=%235865f2" alt="Discord"></a>
</p>

<p align="center">
  <a href="https://skylearn.app">Website</a> •
  <a href="https://skylearn.app/topics/flags-europe">Live Demo</a> •
  <a href="https://docs.skylearn.app">Documentation</a> •
  <a href="https://docs.skylearn.app/self-hosting/docker">Quick Start</a> •
  <a href="https://docs.skylearn.app/self-hosting/">Self-Hosting</a> •
  <a href="https://docs.skylearn.app/self-hosting/environment-variables">Configuration</a> •
  <a href="https://docs.skylearn.app/developer-guide/">Developer Guide</a> •
  <a href="https://docs.skylearn.app/changelog">Changelog</a>
</p>

<!-- Premium Sponsors ($500 a month): their logo at the very top, linking to their site. Kept by hand,
     uncomment and fill in, one link per sponsor:
<p align="center">
  <sub>🏆 Premium Sponsors · $500 a month</sub>
  <br>
  <a href="https://example.com"><img src="https://example.com/logo.svg" alt="Company" height="60"></a>
</p>
-->

<div align="center">
  <img src=".github/assets/banner.png" alt="The SkyLearn overview on a desktop and a flag question on a phone, with the topics to learn" width="800">
</div>

### What is SkyLearn?

SkyLearn is for facts you want to know by heart: countries on the map, flags, capitals, the periodic table, the planets, times tables, Roman numerals, general knowledge and more. It shows how well you know each topic and plans your reviews with spaced repetition, so you spend your time on what you are about to forget.

Use it on [skylearn.app](https://skylearn.app), the official instance, or run your own for a school, a family, a club or a company. It runs as one Cloudflare Worker with one D1 database, or as one Docker container with a SQLite file, under your name, your colours and your sign-in. The [documentation](https://docs.skylearn.app) covers both.

**Status:** early development. Features land on `dev` first and reach skylearn.app with each release.

## ✨ Highlights

- **Learn by heart, not by chance** - every answer updates a schedule based on [FSRS](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm), and "Learn today" collects what is due
- **Several ways to practise** - find a country on the map, type its name, pick its flag, match pairs, tap an element in the periodic table, put planets in order or estimate a number
- **Time trial and survival** - a time trial asks every item of a pack once against the clock; survival goes on with three or five lives until the last one is gone
- **Try it without an account** - guests learn right away with their progress kept in the browser, and take it along when they register (operators can turn this off)
- **See your progress** - items move from new to learning, consolidated and mastered, and packs earn gem badges from Topaz (50 %) to Diamond (100 %)
- **Made for the phone** - a web app with a tab bar, large touch targets, push reminders and a light and a dark theme
- **Secure sign-in** - passkeys, password with an authenticator app, email codes and recovery codes, or your own OpenID Connect providers
- **Your own instance** - name, logo, accent colour, start page, closed registration and an admin area, all from the configuration
- **Content is code** - every topic is plain JSON in the repository, checked on every build, so a new pack is a pull request

## 📚 Topics

| Topic | Packs |
| :--- | :--- |
| Geography | Countries, flags and capitals of the world and of every continent |
| Regions | Switzerland: cantons, cantonal capitals, coats of arms. Germany: states, state capitals, big cities, coats of arms. Austria: states, state capitals, coats of arms. United States: states, state capitals, flags |
| Chemistry | The periodic table: the first 20 elements, up to krypton, everyday metals, all 118 elements |
| Space | The order of the planets, planet profiles, the major moons. Constellations on a sky map and by their star figures: the zodiac, 20 well-known ones, all 88 |
| Mythology | The major Greek gods |
| Numbers | Times tables up to 10 × 10 and up to 20 × 20. Roman numerals: the seven symbols, 1 to 20, 1 to 100, hundreds, thousands and years |
| General knowledge | About 2,800 quiz questions in 20 categories, alone or all mixed, with multiple choice and estimates |

## 🚀 Quick Start

```yaml
# docker-compose.yml
services:
  skylearn:
    image: skyfay/skylearn:latest
    container_name: skylearn
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - APP_URL=http://localhost:3000  # The address you open. Behind a reverse proxy, its https:// address
      - BETTER_AUTH_SECRET=            # openssl rand -base64 32
      - MAIL_PROVIDER=none             # No mail. For sign-up codes use smtp, resend, postmark or brevo
      - CLIENT_IP_HEADER=              # Nothing in front. Behind a reverse proxy: x-forwarded-for
    volumes:
      - ./data:/data                   # The database, back up this folder
```

```bash
docker compose up -d
```

Open [http://localhost:3000](http://localhost:3000) and register: the first account becomes admin. For real use, put a reverse proxy with HTTPS in front, since passkeys and secure cookies need it. The [Docker guide](https://docs.skylearn.app/self-hosting/docker) covers reverse proxies, mail, Web Push and updates, [Environment variables](https://docs.skylearn.app/self-hosting/environment-variables) lists every setting, and [Deploy on Cloudflare](https://docs.skylearn.app/self-hosting/cloudflare) runs SkyLearn as a Cloudflare Worker instead. Images are built for AMD64 and ARM64.

## 💖 Sponsors

SkyLearn is free and open source. [Sponsoring it](https://github.com/sponsors/Skyfay) keeps it that way, and from $15 a month or $100 once your name shows up here by itself.

<!-- Company Sponsors ($150 a month): their logo shown large, linking to their site. Kept by hand,
     uncomment and fill in, one link per sponsor:
<p align="center">
  <strong>🏢 Company Sponsors</strong> · $150 a month
  <br><br>
  <a href="https://example.com"><img src="https://example.com/logo.svg" alt="Company" height="80"></a>
</p>
-->

<p align="center">
  <a href="https://github.com/sponsors/Skyfay">
    <img src="https://raw.githubusercontent.com/Skyfay/DBackup/sponsors/sponsors.svg" alt="The monthly sponsors of SkyLearn" width="800">
  </a>
</p>

### One-time Sponsors

<!-- Patrons ($500 once): the image below draws them with their avatar. Kay sponsored while this
     tier still came with a logo, so his stays here by hand and the image leaves him out. -->
<p align="center">
  <strong>🏆 Patrons</strong> · $500 once
  <br><br>
  <a href="https://www.ictwebsolution.nl"><img src="https://ictwebsolution.nl/wp-content/uploads/2021/05/Logo-ICTWebSolution.png" alt="ICT WebSolution" height="60"></a>
  <br>
  <a href="https://www.ictwebsolution.nl"><sub>Kay van Aarssen</sub></a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/Skyfay">
    <img src="https://raw.githubusercontent.com/Skyfay/DBackup/sponsors/sponsors-onetime.svg" alt="The one-time sponsors of SkyLearn" width="800">
  </a>
</p>

<!-- The two images are drawn every night by the Sponsors workflow of Skyfay/DBackup, which publishes
     the GitHub Sponsors of Skyfay to its sponsors branch for the READMEs of all Skyfay projects. -->

## 🛠️ Contributing

Pull requests go into the `dev` branch, never into `main`. To run the app locally you need Node 24 and pnpm 10:

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm dev               # http://localhost:5173
```

`pnpm validate` runs the content check, lint, typecheck and tests. The [developer guide](https://docs.skylearn.app/developer-guide/) covers the setup, [CONTRIBUTING.md](CONTRIBUTING.md) explains the workflow and the pull request titles, [CLAUDE.md](CLAUDE.md) the conventions for code, content and tests, and [content/README.md](content/README.md) the format of a pack.

## 💬 Community & Support

- 💬 **Discord**: [dc.skyfay.ch](https://dc.skyfay.ch)
- 🐛 **Issues**: bugs and feature requests on [GitHub Issues](https://github.com/Skyfay/SkyLearn/issues)
- 📧 **Support**: [support@skylearn.app](mailto:support@skylearn.app)
- 🔒 **Security**: report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), never in a public issue

## 🧪 Development, Testing & Security

The architecture, the technology stack and the feature specifications of SkyLearn are designed and directed by a human system engineer. The code is written by AI coding agents that follow those specifications and the guidelines of the project.

Every feature is tested by hand and backed by unit tests. Every account feature (sign-in, setup, recovery, settings) has an end-to-end test in Playwright against a production build, with passkeys through a virtual authenticator and OpenID Connect against a stand-in provider. The learning content is checked against its schemas on every build.

A formal security audit by an external firm has not been done yet. If you review code or work in security, your findings are very welcome.

## 📝 License

[GNU Affero General Public License v3.0](LICENSE). Any hosted instance that changes the code must offer its source code to its users.
