# Discord Encryption

[![Build](https://github.com/hmerritt/discord-encryption/actions/workflows/build.yml/badge.svg)](https://github.com/hmerritt/discord-encryption/actions/workflows/build.yml)

An experimental [BetterDiscord](https://betterdiscord.app/) plugin for encrypting **message text** with a passphrase shared by the people in a chat.

## Upgrading to 4.0

**Everyone in the chat needs version 4 and the same passphrase.** Version 4 uses a new message format bound to the destination channel. It cannot read earlier messages. Before upgrading, keep a secure copy of any old settings and passwords you still need. Keep the earlier plugin available if you need to read that history.

Version 4 asks before replacing the old settings. **Remove passwords and upgrade** keeps the list of channels marked as protected, removes saved passwords from the plugin state, and locks those channels. Review the list of protected chats individually because earlier versions could share settings across chats. Cancelling leaves the previous record untouched and keeps sending paused.

If settings are unreadable, the plugin pauses sending. Back up the record before choosing **Reset all settings**. A reset discards the record and turns protection off everywhere. If storage is temporarily unavailable, restore access and select **Retry**.

## Installation and use

1. Install BetterDiscord. Copy the version 4 `encryption.plugin.js` into the BetterDiscord plugins folder and enable **Encryption**. Check the version in the header if using a [release download](https://github.com/hmerritt/discord-encryption/releases/latest).
2. Agree on a strong, unique passphrase with your chat partners over a separate trusted channel. Each person needs to keep their own copy.
3. Select the lock beside the message composer. Enter a passphrase of at least 12 characters and select **Unlock**. A chat stays unprotected until you confirm the first passphrase. Cancelling an edit keeps the existing setting.
4. Check the lock before sending a test message with no sensitive content. Ask the recipient to confirm that they can read it.

| Lock label | What happens |
| --- | --- |
| **Off** | Text is sent normally. Select the lock to set up protection. |
| **Text only** | The plugin encrypts supported text sends and edits. Green received text was successfully decrypted. Red means the plugin could not read the message. |
| **Unlock** | Protection is required. Sending is blocked until you re-enter a passphrase or explicitly turn protection off. |
| **Sending paused** | The destination or settings could not be confirmed. Check the selected chat or open the lock for recovery options. |

Select the lock again to change the passphrase. **Lock now** forgets the current session key and hides decrypted text. **Turn protection off** also removes the saved lock requirement, allowing ordinary unencrypted sends. Stopping the plugin removes all hooks, so Discord can send unencrypted messages while the plugin is disabled.

## Privacy and limits

- The plugin persists protected channel IDs and the release you chose to skip. Keys stay in memory for the session. Restarting or disabling the plugin forgets them. A mistyped passphrase can still encrypt a message that your recipients cannot read.
- Only supported text actions are covered. Do not rely on the lock for files, voice, stickers, polls, forwarded messages, commands, previews, or Discord metadata. The plugin blocks recognized unsupported payloads and file actions. Discord may use other paths outside the plugin. Changes to Discord or BetterDiscord can disrupt interception. Check the destination and the actual received result.
- Encrypted output is longer than the draft. The plugin checks the encoded size against 2,000 characters, or 4,000 when the client reports full Nitro. Shorten the draft if prompted. The plugin never splits a message or converts it into an upload.
- The plugin uses native Web Crypto with AES-256-GCM, a fresh 16-byte salt and 12-byte IV per message, and PBKDF2-HMAC-SHA-256 with 600,000 iterations. The authenticated context includes the format marker and channel ID. A shared passphrase cannot identify an individual sender. Anyone with the passphrase can read messages in that chat protected with it.
- Assume the device, Discord client and other installed plugins are trusted. They can see text while you type or read it. The plugin checks GitHub for the latest stable release after settings load. Opening the link does not install anything. **Skip this version** only dismisses that release.

## Development

Use Node.js 26 and the pinned Yarn version. The build produces a deterministic CommonJS plugin with a BetterDiscord metadata header. The tests include the generated file, so rebuild after source changes.

```sh
yarn install --immutable
yarn typecheck
yarn build
yarn test
```

Commit `encryption.plugin.js` with the source changes. CI rebuilds the plugin and checks for differences. **Building does not install the plugin.** To replace an installed copy explicitly, run `yarn deploy` on Windows or `yarn deploy "/path/to/BetterDiscord/plugins"` with the destination directory.

### Regression coverage

| Audit findings | Tests |
| --- | --- |
| H1–H4, M1–M2 · chat isolation, destination, passphrase, storage and recovery | [Store](tests/store.test.ts), [plugin](tests/plugin.test.ts), [crypto](tests/crypto.test.ts) |
| M3, M6, M8, L2 · outgoing content, lifecycle, size and UI scope | [Plugin](tests/plugin.test.ts), [packaged plugin](tests/bundle.test.ts) |
| M4–M5, L1 · rendering, stale content and bounded work | [Reader](tests/messageReader.test.ts), [renderer](tests/decryptedMessageRenderer.test.ts) |
| M7 · release checks and dismissal | [Updates](tests/updatePanel.test.ts) |
| L3–L4 · deployment and CI safeguards | [Build](tests/build.test.ts) |

Before publishing, verify the supported Discord client with synthetic messages on a test profile. Check DMs, guild channels, threads, message links, edits, switching chats while sending, uploads, delayed history, and stopping and restarting the plugin. Confirm that blocked drafts stay editable in the host and that the release artifact matches the tested build.
