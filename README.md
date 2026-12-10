# Downloads Organizer

A small Node.js tool that watches your Downloads folder and automatically moves new files into categorized subfolders (Images, Documents, Videos, and so on). It runs in the background, never overwrites existing files, and leaves a log of every move.

![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

## Features

- **Waits for downloads to finish.** Uses chokidar's `awaitWriteFinish`, so half-written files are never moved.
- **Ignores temporary and hidden files.** `.crdownload`, `.part`, `.tmp`, `.download`, `.partial`, dotfiles, Office lock files (`~$*`), and `desktop.ini`.
- **Top-level only.** Existing subfolders and their contents are never touched.
- **Never overwrites.** Name conflicts become `file (1).ext`, `file (2).ext`, and so on. The move is atomic, so concurrent same-name files are safe.
- **Fails safe.** On any error the file stays where it was and the error is logged.
- **Dry-run mode.** Preview exactly what would happen without moving anything.
- **Sweep mode.** Organize files already sitting in the folder.
- **Logging.** Every move is logged to the console and to a log file with timestamp, source, and destination.
- **Cross-platform.** Windows, macOS, and Linux.
- **One dependency.** Only [chokidar](https://github.com/paulmillr/chokidar).

## Requirements

- Node.js 18 or newer

## Installation

```bash
git clone https://github.com/<your-username>/downloads-organizer.git
cd downloads-organizer
npm install
```

## Usage

```bash
npm start                  # watch Downloads and organize new files
npm run dry-run            # watch and log only, move nothing
npm run sweep              # organize existing files once, then exit
npm start -- --sweep       # organize existing files, then keep watching
```

| Flag | Description |
| --- | --- |
| `--dry-run` | Log what would happen; move nothing |
| `--sweep` | Organize files already in the folder, then keep watching |
| `--once` | With `--sweep`: exit after the sweep instead of watching |
| `-h`, `--help` | Show usage |

Stop the watcher with `Ctrl+C`. It closes cleanly and flushes the log.

> **Tip:** run `npm run dry-run` first to see what it would do with your folder.

## Categories

Files are matched by extension (case-insensitive). Anything unmatched goes to `Other`.

| Category | Extensions |
| --- | --- |
| Images | jpg, jpeg, png, gif, webp, svg, bmp, tif, tiff, heic, heif, avif, ico |
| Documents | pdf, doc, docx, xls, xlsx, ppt, pptx, txt, rtf, odt, ods, odp, csv, epub |
| Videos | mp4, mkv, mov, avi, wmv, flv, webm, m4v, mpg, mpeg |
| Audio | mp3, wav, flac, aac, ogg, m4a, wma, opus, aiff |
| Archives | zip, rar, 7z, tar, gz, bz2, xz, tgz, iso |
| Installers | exe, msi, msix, dmg, pkg, deb, rpm, appimage, apk |
| Code | js, mjs, ts, jsx, tsx, json, py, java, c, cpp, h, cs, go, rs, rb, php, html, css, sh, ps1, sql, yml, yaml, xml, md |
| Other | everything else (including files with no extension) |

## Configuration

Edit [`src/config.js`](src/config.js) to change categories, extensions, ignore rules, or watcher timing. An extension mapped to two categories throws an error at startup instead of silently picking one.

Two optional environment variables override the defaults:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DOWNLOADS_ORGANIZER_PATH` | `~/Downloads` | Folder to watch |
| `DOWNLOADS_ORGANIZER_LOG` | `~/.downloads-organizer/organizer.log` | Log file location |

The log file lives outside the watched folder so logging never triggers the watcher.

Example log line:

```
2026-12-10T08:15:42.123Z [INFO] MOVE "C:\Users\me\Downloads\report.pdf" -> "C:\Users\me\Downloads\Documents\report.pdf"
```

## Run on startup

### Windows (Task Scheduler)

Select the Node version you want, then run in PowerShell. This pins the task to that exact `node.exe`, so switching versions in your terminal later won't affect it.

```powershell
$node = node -p "process.execPath"
$project = "C:\path\to\downloads-organizer"

$action = New-ScheduledTaskAction `
  -Execute $node `
  -Argument "`"$project\src\index.js`"" `
  -WorkingDirectory $project

$trigger = New-ScheduledTaskTrigger -AtLogOn

$settings = New-ScheduledTaskSettingsSet `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "DownloadsOrganizer" -Action $action -Trigger $trigger -Settings $settings -Force
```

Test and manage:

```powershell
Start-ScheduledTask -TaskName "DownloadsOrganizer"      # start now
Stop-ScheduledTask -TaskName "DownloadsOrganizer"       # stop now (restarts at next logon)
Disable-ScheduledTask -TaskName "DownloadsOrganizer"    # stop auto-start, keep the task
Enable-ScheduledTask -TaskName "DownloadsOrganizer"     # re-enable auto-start
Get-ScheduledTaskInfo -TaskName "DownloadsOrganizer" | Select LastRunTime, LastTaskResult
Unregister-ScheduledTask -TaskName "DownloadsOrganizer" -Confirm:$false   # remove completely
```

`LastTaskResult` of `267009` means the task is currently running. The task starts when you sign in, not at boot. If you uninstall the pinned Node version, re-run the registration with a new path.

### macOS (launchd)

Save as `~/Library/LaunchAgents/com.user.downloads-organizer.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.user.downloads-organizer</string>
  <key>ProgramArguments</key><array>
    <string>/usr/local/bin/node</string>
    <string>/path/to/downloads-organizer/src/index.js</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
```

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.user.downloads-organizer.plist
```

If moves fail with `EPERM`, grant the `node` binary access to the Downloads folder (or Full Disk Access) in System Settings.

### Linux (systemd user unit)

Save as `~/.config/systemd/user/downloads-organizer.service`:

```ini
[Unit]
Description=Downloads Organizer

[Service]
ExecStart=/usr/bin/node /path/to/downloads-organizer/src/index.js
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user enable --now downloads-organizer
```

## Project structure

```
src/
  index.js      Entry point: argument parsing, watcher setup, graceful shutdown
  config.js     Categories, ignore rules, watch path, watcher options
  organizer.js  Destination logic, conflict-safe move, sweep
  logger.js     Console and file logging
test/
  organizer.test.js
```

## How it works

1. chokidar watches the top level of the folder (`depth: 0`) and emits `add` only after the file size has been stable for 2 seconds.
2. `organizer.js` maps the extension to a category and creates the destination folder if needed.
3. The file is moved with a hard link followed by an unlink instead of `fs.rename`, because `rename` silently overwrites an existing destination on every OS. The link fails atomically with `EEXIST`, which triggers the next `(n)` name. On filesystems without hard links (FAT/exFAT, cross-device), it falls back to `copyFile` with `COPYFILE_EXCL`, and rolls back the copy if removing the source fails (for example, a locked file on Windows).
4. `organizeFile` never throws. Errors are logged and the file is left in place.

## Testing

Uses the built-in test runner, so there are no extra dependencies:

```bash
npm test
```

Tests run against a temporary directory and cover ignore rules, category lookup, moving, conflict renaming, dry-run, sweep (subfolders untouched), and failure handling.

## Limitations

- A writer that stays idle for more than 2 seconds mid-download can be mistaken for a finished file. Raise `stabilityThreshold` in `config.js` if this happens.
- Sweep skips files modified in the last 5 seconds, since it can't tell whether they are still downloading.
- `.tar.gz` is categorized by its last extension (`gz`). Name conflicts produce `archive.tar (1).gz`.
- The log file is not rotated.

## License

MIT. Add a `LICENSE` file to your repository.