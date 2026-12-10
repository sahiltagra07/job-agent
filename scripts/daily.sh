#!/bin/sh
# Unattended daily job scan. Schedule with cron or launchd (see docs/scheduling.md).
# Runs Claude Code headless on your own plan; it searches, scores and drafts — never applies.
set -eu

JOBAGENT_HOME="${JOBAGENT_HOME:-$HOME/.jobagent}"
export JOBAGENT_HOME
LOG_DIR="$JOBAGENT_HOME/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/daily-$(date +%Y-%m-%d).log"

# cron runs with a minimal PATH; add the usual places for node and claude.
PATH="$HOME/.local/bin:$HOME/.npm-global/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export PATH

if ! command -v claude >/dev/null 2>&1; then
  echo "$(date) claude CLI not found on PATH" >> "$LOG"; exit 1
fi
if [ ! -f "$JOBAGENT_HOME/profile/record.json" ]; then
  echo "$(date) no career record yet — run /jobagent:setup first" >> "$LOG"; exit 0
fi

cd "$JOBAGENT_HOME"
# Only the tools the daily run needs. No browser tools, so nothing can be submitted or sent.
# "Task"/"Agent" is the subagent tool (name differs by Claude Code version).
claude -p "/jobagent:daily" \
  --allowedTools "Read" "Write" "Edit" "Glob" "Grep" "WebSearch" "WebFetch" "Skill" "Task" "Agent" \
                 "Bash($JOBAGENT_HOME/bin/ja:*)" "Bash(node:*)" \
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
