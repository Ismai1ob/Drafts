# Contributing to Drafts

Create a short branch from main for each change. Use a focused commit and open a pull request describing how to verify it.

Run `npm ci`, `npm run build` and `npm test` on Windows. Test with disposable boards and PDFs. For storage changes, check that existing data survives a restart. For drawing changes, verify pressure, erasing and undo. For PDF changes, check search and page restoration.

Keep the repository private. Do not commit credentials, personal notes, installer binaries or real user profiles.
