# Documentation

This site is built with [VitePress](https://vitepress.dev) from the Markdown files in `docs/`. It is a project of its own with its own `package.json` and lockfile, so the app's dependencies stay untouched.

```bash
cd docs
pnpm install
pnpm dev           # http://localhost:5173 (or the next free port)
pnpm build:local   # static site into docs/.vitepress/dist
```

## Writing pages

- Every page needs an entry in the sidebar in `docs/.vitepress/config.mts`, or nobody finds it.
- Write for people who run an instance or contribute to it: short, concrete, in English.
- Check every variable, default and command against the code. When a setting changes in code, change its page in the same pull request.
- Link to Cloudflare's and other products' documentation instead of explaining them.
- Nothing about a particular instance: examples use `example.com`.

Pull requests that only change the documentation get the label `changelog: docs`.

The [changelog](/changelog) page loads the GitHub releases in the browser when it is opened (`.vitepress/theme/Releases.vue`), so a release shows up there as soon as it is published, without building the site again. No file in the repository holds release notes; see [Releases](/developer-guide/releases).
