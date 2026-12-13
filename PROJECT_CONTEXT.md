# Ultra Live — Agent Context (Token-Optimized)

Read [README.md](./README.md) first — it is the single source of truth for architecture, completed phases (Phases 1–8 + Scale/Admin Redesign), remaining roadmap (Phases 9–10), compact file map, CLI, and verification commands.

## Mandatory Safety Rules
1. Open only the directly relevant files listed in `README.md` §4 before editing.
2. Never commit `.env`, secrets, credentials, `/opt/livekit/.keys`, or `.taste-skill/`.
3. Preserve multi-tenant isolation (`organizationId`) and plan quotas (`src/utils/orgPlan.js`) on all routes.
4. Keep legacy `User(role=teacher)` and RTMP/HLS code intact unless a dedicated migration is requested.
5. Before finishing any change, run:
   - `cd unlimited-stream-backend && npm test && node -e "require('./src/app.js')"`
   - `cd unlimited-stream-front && npm run lint && npm run build`
   - `git diff --check`
