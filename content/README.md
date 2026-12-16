# Learning content

Learning content lives here as JSON and ships with the app as static files. Nothing is loaded from elsewhere at runtime.

- `datasets/<id>/` holds the items once: `dataset.json`, `items.json` (language-neutral) and `i18n/<locale>.json` (text only, `en` required).
- `packs/<id>.json` is a view on a dataset: a filter plus the exercises it offers.

The schemas and the content build come with the first packs; the architecture document describes the format.
