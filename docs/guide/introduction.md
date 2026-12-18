# Introduction

SkyLearn is a learning app for facts you want to know by heart: countries on the map, flags, capitals, Roman numerals, the periodic table and more. It shows how well you know each topic and plans your reviews with spaced repetition, so you spend your time on what you are about to forget.

## Where to use it

**skylearn.app** is the official instance. Create an account there and start learning: nothing to install, and it works on phones as a web app.

**Your own instance** is for people who want to run SkyLearn themselves, for a school, a family, a club or a company. It is the same code, under your name, with your own database and your own accounts. Accounts are not shared between instances: someone with an account on skylearn.app does not have one on yours.

If you only want to learn, use skylearn.app. If you want control over the data, the sign-in or who can register, read [Self-Hosting](/self-hosting/).

## How learning works

- **Topics and packs.** Content is organised in topics (geography, history, numbers, ...) and packs inside them (countries of Europe, flags of Africa, ...).
- **Exercises.** Each item can be practised in several ways, for example finding a country on the map, naming it, or picking its flag.
- **Spaced repetition.** Every answer updates a schedule based on [FSRS](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm). "Learn today" collects what is due.
- **Progress.** Items move from new to learning, consolidated and mastered. Packs earn gem badges from Topaz (50 %) to Diamond (100 %) in the time trial, which asks every item of a pack once against the clock.
- **Survival.** Almost every exercise can also be played as survival: one item at a time with a time limit, three or five lives, until the last life is gone (on the map the first tap counts). Its best is the points collected; the summary also shows the longest streak.
- **General knowledge.** Quiz questions by category or all categories mixed, each with four answers to pick from; questions with a number are estimated, and the nearer the estimate, the more points. The mixed pack's time trial asks 50 random questions.

## What it is built with

A React single-page app and a Hono API with Better Auth, served together by one Cloudflare Worker with D1 (SQLite at the edge) as its only database. The [Docker image](/self-hosting/docker) runs the same Worker on Node.js with a local SQLite file. The learning content is plain JSON in the repository, checked on every build. The [developer guide](/developer-guide/) has the details.

## Licence

SkyLearn is free software under the [GNU Affero General Public License v3.0](https://github.com/Skyfay/SkyLearn/blob/main/LICENSE). You may use, change and run it, also for others. If you run a changed version that other people use over the network, you have to offer them its source code; every instance links to the source in its footer.
