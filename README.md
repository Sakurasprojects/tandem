# Tandem

Tandem is a portable Windows x64 code editor for two people. Run the same Tandem.exe on each computer.

## Download

**[Download Tandem.exe](https://github.com/Sakurasprojects/tandem/releases/latest/download/Tandem.exe)** (Windows x64, portable — just double-click it). If Windows shows *Windows protected your PC*, click **More info → Run anyway**. Both people need their own copy.

Both people must run the same version. Tandem shows its version in the bottom-right corner and tells you when a newer one is on GitHub.

- **update.bat**: put it next to Tandem.exe and double-click it. It checks GitHub, downloads the newest Tandem.exe into that folder, and offers to run the cleaner.
- **clean.bat**: finds other copies of Tandem in your user folders (old downloads, unpacked builds, temporary extractions) and moves them to the Recycle Bin after you confirm. It keeps the Tandem.exe next to it, and only touches files whose version info says Product and Company "Tandem".

Get both from the [latest release](https://github.com/Sakurasprojects/tandem/releases/latest).

## Code together

1. On the host computer, choose **Open folder** and open the project.
2. Choose **Collaborate → Host a session** and select the files to share. Create an invite and send it to your friend in a private message.
3. Your friend copies the invite and chooses **Collaborate** (or **Join a session** and pastes it). Tandem connects by itself; no reply code is needed.
4. Both people can edit different files or type in the same file. Each person has their own undo history.

The host saves project files with **Ctrl+S** or saves all edits with **Ctrl+Shift+S**. To keep a separate file on either computer, choose **File actions (…) → Save a copy**. If the connection drops, open buffers remain available for copying. End the old session and exchange a new invite and reply to reconnect.

## Connections

Tandem exchanges project data through an encrypted WebRTC data channel, directly between the two computers, across the internet or on the same network. To set up and re-establish that connection without swapping codes, both apps exchange small connection messages through the public [ntfy.sh](https://ntfy.sh) service on a random topic. Those messages are encrypted with AES-256-GCM using a key that only exists inside the invite, so send the invite privately.

If the connection drops, Tandem reconnects automatically and merges edits made in the meantime. The same invite works for the whole session, even if your friend restarts Tandem.

VPNs and strict networks (school, work, phone hotspots) often block direct connections. Then you need a relay, and only one of you needs it: sign up for free at metered.ca, open your TURN app, copy its credentials API link (it ends in `?apiKey=…`), and paste it under **Collaborate → Connection settings → Relay API link**. You can also enter any TURN server directly. Settings are saved on that computer. If a first connection keeps failing, Tandem stops after a few tries and shows **Couldn't connect** with these steps instead of retrying forever.

The free ntfy.sh service allows 250 messages per day per internet address. Tandem uses about one message per connection attempt, but VPN addresses are shared with other people; if the limit is used up, Tandem tells you.

As a session guest you, or your AI tools, can create and save files: the host's Tandem asks once per session whether to allow it, then creates or saves the file on the host computer.

## AI tools (MCP)

On first launch Tandem adds itself to OpenCode, Codex, Claude Code and Claude Desktop if they are installed; manage them under **Settings → MCP connections**. For any other AI app, CLI or desktop, open Settings, press **Copy setup line**, and paste it to that AI: it adds Tandem's MCP server to its own configuration. The line contains a private key for your Tandem, so only send it to your own AI apps; turning off **Any other AI app** revokes it.

AI apps can list, open, create, edit and save files. If Tandem is closed, they still start normally and get a "Tandem is closed" message until you open it.

## Editing

Use **Ctrl+P** to find a project file, **Ctrl+F** to search the current file, and **Ctrl+N** to create a file. The editor supports UTF-8 text files up to 2 MB and preserves an existing UTF-8 BOM and Windows line endings. The explorer skips hidden folders, common dependency and build folders, and binary files. Refresh the explorer after adding files outside Tandem. If another program changes a file before you save, Tandem lets you save a separate copy.

## Build from source

Extract this archive on a Windows x64 computer with Node.js and npm installed. This build used Node.js 26.13.1. From the extracted folder run:

```powershell
npm.cmd ci
node node_modules/electron/install.js
npm.cmd run package
```

The build produces `dist/Tandem.exe`. To launch a development copy, run `npm.cmd start`. To run the two-window collaboration check, run `npm.cmd run bundle`, then `node check.cjs`. It creates a temporary test project in a sibling folder.

Tandem uses Electron, CodeMirror, and Yjs. Third-party notices are in `ui/THIRD-PARTY-NOTICES.txt`.

