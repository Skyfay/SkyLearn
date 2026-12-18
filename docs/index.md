---
layout: home

hero:
  name: "SkyLearn"
  text: "Learn it. Keep it."
  tagline: A learning app for phone and desktop that shows how well you know something and plans your reviews with spaced repetition. Use it on skylearn.app or run your own instance.
  image:
    src: /logo.svg
    alt: SkyLearn
  actions:
    - theme: brand
      text: Introduction
      link: /guide/introduction
    - theme: alt
      text: Self-Hosting
      link: /self-hosting/
    - theme: alt
      text: Contributing
      link: /developer-guide/

features:
  - icon: 🧠
    title: Spaced repetition
    details: Every answer updates an FSRS schedule, so reviews come back just before you would forget them.
    link: /guide/introduction
    linkText: How it works
  - icon: ☁️
    title: Cloudflare or Docker
    details: One Cloudflare Worker with D1, or one Docker container with a SQLite file. Either way there is a single piece to look after.
    link: /self-hosting/
    linkText: Self-hosting
  - icon: ⚙️
    title: Your instance, your name
    details: Name, logo, accent colour, start page, legal pages and sign-in providers come from configuration, not code.
    link: /self-hosting/configuration
    linkText: Configuration reference
  - icon: 🔑
    title: Passkeys and OpenID Connect
    details: Sign in with a passkey, email and password, or your own identity provider such as Pocket ID, Authentik or Keycloak.
    link: /self-hosting/oidc
    linkText: OpenID Connect
---
