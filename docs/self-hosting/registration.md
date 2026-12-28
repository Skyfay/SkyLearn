# Registration

By default anyone can register on an instance: they enter their email address, confirm it with a code, choose a username and set up a passkey or password. Without mail (`MAIL_PROVIDER` `none`) the code step is skipped, see [Mail](/self-hosting/mail#no-mail).

The first account that finishes its setup becomes admin. [Turnstile](/self-hosting/configuration#turnstile) keeps bots out of registration.

## Closed registration

For an instance that is only meant for a known group, close registration:

```jsonc
"REGISTRATION_ENABLED": "false"
```

| Value | Effect |
| :--- | :--- |
| `"true"` (default) | Anyone can register. |
| `"false"` | Registration stays open only until the instance has its owner: an admin, or any account that finished its setup. After that, nobody can create an account and the sign-in page offers sign-in only. |

So a new instance can be deployed with registration closed: the first person to register becomes its admin, and the door closes behind them. Accounts that exist keep signing in as before, and so does [OpenID Connect](/self-hosting/oidc), which never creates accounts anyway.

To let someone in later, set the value to `"true"`, let them register, and set it back.

## Admins

Admins manage accounts in the admin dashboard (account menu → **Admin dashboard**): they hand out the admin role, end sessions, ban (for a while or for good) and delete accounts, export the user list as CSV, and see sign-in data and totals, never a user's answers. Every admin action is written to an audit log, which the **Log** page lists and searches.

The **Instance** page shows how the instance is configured: registration, the mail provider (with a button that sends a test mail to the admin's own address, at most five per hour), the OpenID Connect providers, Turnstile, Web Push, the version and the latest migration. It only reads these settings. They are changed in the [configuration](/self-hosting/configuration), and secrets show only as set or missing.

Admins who sign in with a password need an authenticator app as second factor before they can use the dashboard.

`ADMIN_USER_IDS` in the [configuration](/self-hosting/configuration#sign-in) makes accounts admins regardless of the role. It is only a fallback, for example to get back in when no admin can sign in any more.
