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

Try it once by hand first:

```sh
sh /path/to/jobagent/scripts/daily.sh && cat ~/.jobagent/logs/daily-$(date +%F).log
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
  <array><string>/bin/sh</string><string>/Users/YOU/code/jobagent/scripts/daily.sh</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>8</integer><key>Minute</key><integer>17</integer></dict>
  <key>StandardErrorPath</key><string>/Users/YOU/.jobagent/logs/launchd.err</string>
</dict>
</plist>
```

```sh
launchctl load ~/Library/LaunchAgents/dev.jobagent.daily.plist
```

## Linux / macOS (cron)

```cron
17 8 * * 1-6  /bin/sh /home/YOU/code/jobagent/scripts/daily.sh
```

## Windows (Task Scheduler)

Create a daily task running `wsl sh /path/to/jobagent/scripts/daily.sh` (WSL), or port the
script to PowerShell — contributions welcome.

## Reading the result

Run `/jobagent:run` in Claude Code: it shows the digest, what's ready to apply, and
follow-ups, and walks you through approvals.
