# Masti Video Profile Sync

## Goal
When a person changes their name, username, or profile photo in Masti Video, Masti Base should show those same details under the same permanent Masti Base user ID.

## Work
- Extend Masti Base's authenticated profile-update endpoint to accept and save the username alongside name and avatar.
- Keep identity tied to the authenticated account; reject profile changes that target a different user.
- Update Masti Base's Masti Video connection examples (Flutter, Android, and generated integration guidance) so Masti Video sends profile edits immediately after saving them and can read back the permanent Masti Base ID.
- Add focused tests for profile field updates and ownership protection; verify the API and test results.

## Limitation
The Masti Video app source is not available in this workspace, so its actual profile-save screen cannot be changed here. The connection code in Masti Base will show the exact call Masti Video must make; automatic syncing begins once that call is included in Masti Video.

## Technical details
Use the existing authenticated `/api/videos/social/profile/me` endpoint and existing profile storage. No database schema changes or new services are needed.
