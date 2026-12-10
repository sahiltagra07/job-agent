# Daily digest on a schedule

`scripts/daily.sh` runs `claude -p "/jobagent:daily"` headless on your own Claude plan.
It searches, filters, scores, pre-drafts resumes for the best matches and writes
`~/.jobagent/inbox/<date>-digest.md`. It **never** applies or sends — it isn't given any
browser or messaging tools.

Quiet days are cheap: filtering and de-duplication happen before any heavy model work, and
if nothing new survives, the run ends after a one-line digest.

## Prerequisites

- Claude Code installed and logged in (`claude` works in a terminal).
- jobagent plugin installed and `/jobagent:setup` completed.
- Check the allowed-tools flag spelling for your version with `claude --help` and adjust
  `scripts/daily.sh` if needed.

**Schedule `~/.jobagent/bin/daily.sh`, not the copy in the repo.** `ja init` (run by
`/jobagent:setup`) copies the script there and refreshes it each time. On macOS, background
jobs can't read `~/Documents`, `~/Desktop` or `~/Downloads`; a repo cloned there fails with
"Operation not permitted". The copy in `~/.jobagent/bin` doesn't have that problem.

The script passes `--plugin-dir` to Claude Code, so the run finds jobagent even if you
installed the plugin for one project only. It uses the first readable of:
`$JOBAGENT_PLUGIN_DIR`, the repo recorded by `ja init`, or the newest installed plugin copy.

Try it once by hand first:

```sh
sh ~/.jobagent/bin/daily.sh && tail ~/.jobagent/logs/daily-$(date +%F).log
```

## macOS (launchd) — runs even if you log in late

Save as `~/Library/LaunchAgents/dev.jobagent.daily.plist` (replace the paths):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>dev.jobagent.daily</string>
  <key>ProgramArguments</key>
  <array><string>/bin/sh</string><string>/Users/YOU/.jobagent/bin/daily.sh</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>17</integer></dict>
  <key>StandardErrorPath</key><string>/Users/YOU/.jobagent/logs/launchd.err</string>
</dict>
</plist>
```

```sh
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.jobagent.daily.plist
launchctl kickstart gui/$(id -u)/dev.jobagent.daily     # run once now to test
```

If the Mac is asleep at the scheduled time, launchd runs the job when it wakes.

## Linux / macOS (cron)

```cron
17 8 * * 1-6  /bin/sh /home/YOU/.jobagent/bin/daily.sh
```

## Windows (Task Scheduler)

Create a daily task running `wsl sh ~/.jobagent/bin/daily.sh` (WSL), or port the
script to PowerShell — contributions welcome.

## Reading the result

Run `/jobagent:run` in Claude Code: it shows the digest, what's ready to apply, and
follow-ups, and walks you through approvals.

## Troubleshooting

| Log line | Fix |
|---|---|
| `Operation not permitted` (launchd.err) | You scheduled the repo copy inside `~/Documents`. Point the job at `~/.jobagent/bin/daily.sh`. |
| `jobagent plugin not readable` | Clone the repo outside `~/Documents`, install the plugin, or set `JOBAGENT_PLUGIN_DIR`. |
| `Unknown command: /jobagent:daily` | Re-run `ja init` so `daily.sh` gets `--plugin-dir`, or install the plugin at user scope. |
| `claude CLI not found on PATH` | Add the folder `which claude` prints to the `PATH` line in `daily.sh`. |
