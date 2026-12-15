# War of Empires: rules for agents

## Shared accounts: touch only this project

The Cloudflare, Porkbun, Railway and other accounts in `.env.local` are shared
with other projects. **This project's domain is `warofempires.xyz`, and only that.**

- **Porkbun:** only call endpoints with `warofempires.xyz` in the path. Never
  list, read or change any other domain (`kinstory.xyz` is another project's).
  Do not call account-wide listing endpoints to "find" a domain.
- **Cloudflare:** look the zone up by exact name
  (`/zones?name=warofempires.xyz`) and refuse to act if the name does not
  match. Never loop over zones, never touch other zones, Workers, Pages or
  account-wide settings. Turnstile: only the widget made for this game.
- **Railway:** only the project `woe`. Never create, change or delete any
  other project.
- **Stripe / Google:** only the "WoE sandbox" Stripe account and the
  "War of Empires" Google Cloud project.
- **Ask first** before anything hard to undo: nameserver changes, deleting DNS
  records, services, volumes or environments, dropping tables, rotating keys.
- Secrets live in `.env.local` and Railway variables, never in git.

The working plan is in `todo.md` ("Launch plan — in order").
