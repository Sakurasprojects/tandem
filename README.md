# Tandem

Tandem is a portable Windows x64 code editor for two people. Run the same Tandem.exe on each computer.

## Download

**[Download Tandem.exe](https://github.com/Sakurasprojects/tandem/releases/latest/download/Tandem.exe)** (Windows x64, portable — just double-click it). If Windows shows *Windows protected your PC*, click **More info → Run anyway**. Both people need their own copy.

## Code together

1. On the host computer, choose **Open folder** and open the project.
2. Choose **Collaborate → Host a session** and select the files to share. Create an invite and send it to your friend in a private message.
3. Your friend copies the invite and chooses **Collaborate** (or **Join a session** and pastes it). Tandem connects by itself; no reply code is needed.
4. Both people can edit different files or type in the same file. Each person has their own undo history.

The host saves project files with **Ctrl+S** or saves all edits with **Ctrl+Shift+S**. To keep a separate file on either computer, choose **File actions (…) → Save a copy**. If the connection drops, open buffers remain available for copying. End the old session and exchange a new invite and reply to reconnect.

## Connections

Tandem exchanges project data through an encrypted WebRTC data channel, directly between the two computers, across the internet or on the same network. To set up and re-establish that connection without swapping codes, both apps exchange small connection messages through the public [ntfy.sh](https://ntfy.sh) service on a random topic. Those messages are encrypted with AES-256-GCM using a key that only exists inside the invite, so send the invite privately.

If the connection drops, Tandem reconnects automatically and merges edits made in the meantime. The same invite works for the whole session, even if your friend restarts Tandem.

VPNs and strict networks often block direct connections. Tandem then tries a public relay over ports 80/443 (the shared Open Relay login, which is best-effort and may be unavailable). For a dependable relay, create a free TURN account (for example at metered.ca) and enter it under **Connection settings** on both computers. It is saved on that computer.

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

