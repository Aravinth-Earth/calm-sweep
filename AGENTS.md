# AGENTS.md — deployment and repo rules

## Deployment

- **Never deploy from a local checkout.** Do not run `wrangler deploy`, `npx wrangler deploy`, `cf deploy`, or any other CLI/API command that pushes code to production.
- Production is deployed only by merging a pull request into `main`; Cloudflare Workers Builds deploys `main` automatically.
- Local `wrangler dev` / a local static server is allowed for testing.
- Exception: only when the user explicitly asks for a CLI deploy in the current conversation.
