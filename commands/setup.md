---
description: First-time setup — create the local data folder, build your career record and set preferences
---
Set up jobagent for the user.

1. Find the repo root (the folder containing `.claude-plugin/plugin.json` and `scripts/init.mjs`)
   and run `node <repo>/scripts/init.mjs`. Show the user where their data folder is and that it
   stays on this machine.
2. Run the `persona` skill. If a record already exists, ask whether to update it or review it.
3. When the record and preferences are saved, suggest next steps: `/jobagent:find` to search now,
   and `docs/scheduling.md` to get a daily digest.

Extra context from the user (may be empty): $ARGUMENTS
