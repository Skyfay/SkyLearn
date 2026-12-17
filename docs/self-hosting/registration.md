# Registration

By default anyone can register on an instance: they enter their email address, confirm it with a code, choose a username and set up a passkey or password. The first account that finishes its setup becomes admin.

[Turnstile](/self-hosting/configuration#turnstile) keeps bots out of registration.

## Closed registration

::: info Coming soon
A setting will close registration for instances that are only meant for a known group: the first account can still register and becomes admin, after that the sign-in page offers sign-in only. This section will describe the setting once it is released.
:::

## Admins

Admins manage accounts in the admin dashboard (account menu → **Admin dashboard**): they hand out the admin role, ban and delete accounts, and see sign-in data and totals, never a user's answers. Every admin action is written to an audit log.

Admins who sign in with a password need an authenticator app as second factor before they can use the dashboard.

`ADMIN_USER_IDS` in the [configuration](/self-hosting/configuration#sign-in) makes accounts admins regardless of the role. It is only a fallback, for example to get back in when no admin can sign in any more.
