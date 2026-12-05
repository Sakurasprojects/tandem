# Tandem

Tandem is a portable Windows x64 code editor for two people. Run the same Tandem.exe on each computer.

## Download

**[Download Tandem.exe](https://github.com/Sakurasprojects/tandem/releases/latest/download/Tandem.exe)** (Windows x64, portable — just double-click it). If Windows shows *Windows protected your PC*, click **More info → Run anyway**. Both people need their own copy.

## Code together

1. On the host computer, choose **Open folder** and open the project.
2. Choose **Collaborate → Host a session** and select the files to share. Create an invite and send it to your friend in a private message.
3. On the other computer, choose **Join a session**, paste the invite, and choose **Create reply**. Send the reply back.
4. The host pastes the reply and chooses **Connect**. Both people can edit different files or type in the same file. Each person has their own undo history.

The host saves project files with **Ctrl+S** or saves all edits with **Ctrl+Shift+S**. To keep a separate file on either computer, choose **File actions (…) → Save a copy**. If the connection drops, open buffers remain available for copying. End the old session and exchange a new invite and reply to reconnect.

## Connections

Tandem exchanges project data through an encrypted WebRTC data channel. It contacts Google's public STUN service to discover network addresses. The invite and reply contain connection information. Send them privately and keep both apps open.

Direct connections can work on the same Wi-Fi or across the internet. Some networks require a relay. Enter your own TURN server and credentials under **Connection settings** on both computers before exchanging new codes. Relay credentials stay in memory for the current run.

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

