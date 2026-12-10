#!/bin/sh
# Unattended daily job scan. Schedule with launchd, cron or Task Scheduler (docs/scheduling.md).
# Runs Claude Code headless on your own plan; it searches, scores and drafts — never applies.
#
# `ja init` copies this script to $JOBAGENT_HOME/bin/daily.sh. Schedule THAT copy: on macOS,
# background jobs can't read ~/Documents, ~/Desktop or ~/Downloads ("Operation not permitted"),
# so a repo cloned there can't be run by launchd directly.
set -eu

JOBAGENT_HOME="${JOBAGENT_HOME:-$HOME/.jobagent}"
export JOBAGENT_HOME
LOG_DIR="$JOBAGENT_HOME/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/daily-$(date +%Y-%m-%d).log"

# cron/launchd run with a minimal PATH; add the usual places for node and claude.
PATH="$HOME/.local/bin:$HOME/.npm-global/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export PATH

if ! command -v claude >/dev/null 2>&1; then
  echo "$(date) claude CLI not found on PATH" >> "$LOG"; exit 1
fi
if [ ! -f "$JOBAGENT_HOME/profile/record.json" ]; then
  echo "$(date) no career record yet — run /jobagent:setup first" >> "$LOG"; exit 0
fi

# Load the plugin explicitly: a plugin installed for one project (local scope) is not
# available in $JOBAGENT_HOME, where this run starts. First readable candidate wins:
#   1. $JOBAGENT_PLUGIN_DIR   2. the repo recorded by `ja init`   3. the newest copy
#   Claude Code installed under ~/.claude/plugins/cache
readable() { [ -n "$1" ] && head -c1 "$1/scripts/ja.mjs" >/dev/null 2>&1; }
CONFIG_REPO=$(sed -n 's/.*"repo_root": *"\([^"]*\)".*/\1/p' "$JOBAGENT_HOME/config.json" 2>/dev/null || true)
CACHE_REPO=$(ls -d "$HOME"/.claude/plugins/cache/*/jobagent/*/ 2>/dev/null | sort -V | tail -1 | sed 's:/$::' || true)
PLUGIN_DIR=""
for c in "${JOBAGENT_PLUGIN_DIR:-}" "$CONFIG_REPO" "$CACHE_REPO"; do
  if readable "$c"; then PLUGIN_DIR="$c"; break; fi
done
if [ -z "$PLUGIN_DIR" ]; then
  echo "$(date) jobagent plugin not readable. On macOS, clone the repo outside ~/Documents or install the plugin (/plugin install)." >> "$LOG"; exit 1
fi

cd "$JOBAGENT_HOME"
# Only the tools the daily run needs. No browser tools and no general `node` (which could
# make requests), so nothing can be submitted or sent.
# "Task"/"Agent" is the subagent tool (name differs by Claude Code version).
claude -p "/jobagent:daily" --plugin-dir "$PLUGIN_DIR" \
  --allowedTools "Read" "Write" "Edit" "Glob" "Grep" "WebSearch" "WebFetch" "Skill" "Task" "Agent" \
                 "Bash($JOBAGENT_HOME/bin/ja:*)" \
  >> "$LOG" 2>&1

# Optional desktop notification (macOS / Linux) pointing at the digest.
DIGEST="$JOBAGENT_HOME/inbox/$(date +%Y-%m-%d)-digest.md"
if [ -f "$DIGEST" ]; then
  TITLE="jobagent: $(grep -m1 -o 'New matches: [0-9]*' "$DIGEST" || echo 'digest ready')"
  if command -v osascript >/dev/null 2>&1; then
    osascript -e "display notification \"Open $DIGEST\" with title \"$TITLE\"" || true
  elif command -v notify-send >/dev/null 2>&1; then
    notify-send "$TITLE" "$DIGEST" || true
  fi
fi
