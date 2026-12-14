# Drafts 0.3 for Windows x64

Drafts is an offline whiteboard, file organizer and PDF reader. This version builds on Drafts Workspace 0.2. It uses the same data directory. Close older instances first. The installer puts the new program in a separate folder and sets the Drafts Workspace desktop shortcut.

![Drafts Home](docs/home.png)

[Blueprint](docs/blueprint.pdf) · [Concept sketches](docs/concepts.pdf) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

## Get a Windows build

Open **Actions → Windows build and tests**, select a successful main branch run, then download **Drafts-Windows-x64** under Artifacts. Extract the archive and close Drafts before running setup. Artifacts expire after 14 days. Use **Run workflow** to build a fresh copy.

## Build from source

Use a clean directory on Windows x64 with Node.js 24, npm, and .NET Framework 4.8. Installing dependencies requires an internet connection. The app itself works offline.

```powershell
npm.cmd ci
npm.cmd run dev
```

To build the application, run the tests and compile the Windows installer, use a fresh release directory.

```powershell
npm.cmd run package:win
node qa-geometry.mjs
node qa-storage.mjs
.\scripts\build-setup.ps1
```

The installer is release\Drafts-0.3-Setup.exe. Its --verify option checks the embedded archive without installing the app. The unsigned installer creates a per-user installation under %LOCALAPPDATA%\Programs. It does not remove earlier app versions.

## Workspace

Drafts uses %APPDATA%\DraftsWorkspace. Back up this directory with the app closed. It contains library.json, settings.json, boards, pdfs and thumbs. Version 1 .draft files include board ink, title and camera. The legacy Workspace 0.2 file format remains readable. A board without explicit highlighter opacity uses 35 percent. Settings apply to new highlights. PDF import copies the file and accepts up to 256 MB. Automatic cover generation runs for visible PDFs up to 48 MB. Locked, damaged and larger PDFs use a document icon. The preview cache is local.

## Controls

- Press M, H or E for marker, highlighter or eraser. Hold Space and drag to pan. Scroll to zoom toward the cursor. Click the zoom percentage to reset the view.
- Ctrl+Z undoes a change. Ctrl+Y redoes it. A single erase gesture is a single history entry.
- In the reader use Ctrl+F to search, Esc to close search, Page Up and Page Down to navigate, and Ctrl+scroll to zoom.
- Files supports drag and drop, group management, and menu actions for export and organization. The Ideas button is intentionally inactive.

## Implementation

The Electron main process and typed preload live in electron. React components, Zustand stores, styles and the pressure-sensitive Canvas renderer live in src. The renderer retains the 0.2 drawing geometry and Framer Motion dependencies. PDF.js and its offline resources live in vendor and public. The Windows build includes third-party license notices.

