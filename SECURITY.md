# Security Policy

SkyLearn keeps accounts: email addresses, passkeys, password hashes, two-factor secrets and recovery codes, and the learning progress of every user. A security report gets priority over everything else.

## Supported Versions

| Version | Security fixes |
| :--- | :--- |
| The latest release | ✅ |
| Older releases | ❌ Update to the latest release |

Fixes ship as a new release. There are no backports to older versions. skylearn.app always runs the latest release.

## Reporting a Vulnerability

Please **do not** open a public issue, discussion or pull request for a vulnerability.

Report it privately, in one of two ways:

- **GitHub**: [Report a vulnerability](https://github.com/Skyfay/SkyLearn/security/advisories/new) on the Security tab of the repository. This is the preferred way, since the fix can be prepared in a private advisory.
- **Email**: [security@skylearn.app](mailto:security@skylearn.app)

A good report contains:

- the version of SkyLearn and where it runs (skylearn.app, Cloudflare Workers, the Docker image, or from source)
- what an attacker can do and what they need for it, like an account, the admin role or a stolen session
- the steps to reproduce it, ideally with a proof of concept
- the affected files, endpoints or settings, if you know them

Only test against an instance you own, or with accounts you created yourself on skylearn.app. Do not access, change or delete data that is not yours, and do not run load or denial-of-service tests against skylearn.app.

## What Happens Next

1. You get a first answer within a few days.
2. The report is confirmed or explained, and its severity agreed with you.
3. The fix is prepared privately and ships in a new release.
4. The advisory is published once the release is out, and you are credited in it and in the changelog if you want to be.

Please keep the details private until the advisory is published.

## Scope

In scope:

- the code in this repository
- the official Docker images `skyfay/skylearn` on Docker Hub and `ghcr.io/skyfay/skylearn`
- the official instance skylearn.app

Out of scope:

- a vulnerability in a dependency that cannot be reached through SkyLearn. Report it upstream, and tell us if SkyLearn is affected after all
- attacks that need an already compromised device or server, or an admin account
- the setup of your own instance, like running the Docker image without HTTPS or with a weak `BETTER_AUTH_SECRET`
- missing rate limits or Turnstile on an instance whose operator turned them off
