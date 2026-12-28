# SkyLearn for iPhone and Android (prototype)

A native app built with Expo and React Native. It uses the content, the messages and the learning logic of the web app in `../src`, only the screens are its own.

It works without an account and without a connection: the content is part of the app, and the learning history stays in a SQLite database on the phone.

**What it can do:** the overview with the due cards, all topics, the search, "Learn now" in rounds of 20, multiple choice, typing, finding places on the map and finding elements in the periodic table, also in landscape.

**What is missing:** pairs, ordering, estimating, the time trial and survival, the statistics, the account and the sync with a server.

## Run it

It is a project of its own with its own lockfile. Install the root first, because the app reads its content and code from there.

```bash
pnpm install                      # in the root of the repository
cd mobile
pnpm install
pnpm content                      # copies the content and the messages into the app
```

`pnpm content` has to run again after a change to `content/` or `messages/`.

| Command | What it does |
| :--- | :--- |
| `pnpm ios:device` | Builds the app for a connected iPhone, needs a Mac with Xcode |
| `pnpm android` | Builds the app for an Android phone or emulator, needs the Android SDK |
| `pnpm start` | Starts the development server for an installed development build |
| `pnpm typecheck` | Checks the types, `pnpm lint` in the root covers the app too |

The folders `ios/` and `android/` are generated from `app.json` and are not committed.

For the first build on an iPhone, Xcode needs a signing team: open `ios/*.xcworkspace`, choose the target and select the team under Signing & Capabilities. The phone needs the developer mode.

## Layout

```
src/app/       Screens, file routes of Expo Router
src/session/   A round: the tasks and the summary
src/boards/    The map and the periodic table, drawn with Skia
src/ui/        Colours, texts, buttons and cards
src/lib/       History, settings and language on the phone
src/web/       Stand-ins for the parts of the web app that talk to a server
```

`metro.config.js` points `@/` and `@shared/` to the web app and swaps the files in `src/web/`.
