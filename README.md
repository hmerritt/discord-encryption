# Discord Encryption

[![Build](https://github.com/hmerritt/discord-encryption/actions/workflows/build.yml/badge.svg)](https://github.com/hmerritt/discord-encryption/actions/workflows/build.yml)

An experimental [BetterDiscord](https://betterdiscord.app/) plugin for encrypting **message text** with a passphrase shared by the people in a chat.

## Upgrading to 4.1

**From 4.0** · Existing version 4 messages still work. Enter each original chat passphrase once to save it on this device. Version 4.0 kept keys in memory and has no passwords to import. Previously protected chats start locked. Each Discord account inherits that protection list until it saves its own settings.

**From earlier versions**

**Everyone in the chat needs version 4 and the same passphrase.** Version 4 uses a new message format bound to the destination channel. It cannot read earlier messages. Before upgrading, keep a secure copy of any old settings and passwords you still need. Keep the earlier plugin available if you need to read that history.

Version 4 asks before replacing the old settings. **Remove passwords and upgrade** keeps the list of channels marked as protected, removes saved passwords from the plugin state, and locks those channels. Review the list of protected chats individually because earlier versions could share settings across chats. Cancelling leaves the previous record untouched and keeps sending paused.

## Installation and use

1. Install BetterDiscord. Copy the version 4.1 `encryption.plugin.js` into the BetterDiscord plugins folder and enable **Encryption**. Check the version in the header if using a [release download](https://github.com/hmerritt/discord-encryption/releases/latest).
2. Agree on a strong, unique passphrase with your chat partners over a separate trusted channel. Each person needs to keep their own copy.
3. Click the lock beside the message composer. For a new chat, enter a passphrase of at least 12 characters and press **Enter** or click the arrow. This enables protection and saves the password in the local vault.
4. Check the lock before sending a test message with no sensitive content. Ask the recipient to confirm that they can read it.

| Lock icon | What happens when you click |
| --- | --- |
| **Grey · Off** | Enable encryption for this chat. The plugin reuses the saved password when available. |
| **Green · On** | Turn encryption off. Ordinary messages can be sent and previously decrypted text is hidden. The chat stays off across restarts until you enable it again. The saved password stays in the vault. |
| **Amber · Locked** | Unlock this chat and keep protection on. Enter the master password or chat passphrase only if prompted. Sending stays blocked until the chat unlocks. |
| **Amber · Sending paused** | Check the selected chat or open the lock for recovery options if the plugin cannot confirm the destination or settings. |

**Right-click the lock** to open settings without toggling protection. With keyboard focus on the lock, use **Shift+F10**. In an unlocked chat the eye reveals or hides the saved password, the copy icon copies it, and **⋯** opens **Lock now**, **Change passphrase**, **Vault settings**, and **Forget password**. Click outside or press **Escape** to dismiss without saving a draft.

Only supported text sends and edits are encrypted. Hover over the lock for its current state and limitations. Green received text was successfully decrypted. Red means the plugin could not read the message.

Stopping the plugin hides decrypted text and removes all hooks. **Discord can send unencrypted messages while the plugin is disabled.**

## Saved passwords

The plugin saves one confirmed password per Discord account and chat in the local Discord profile. Keep a separate copy of passwords you need for old messages. Changing a passphrase replaces the saved copy. It does not change existing messages or check that other people entered the same password.

- **Automatic unlock** is the default for a trusted personal device. Protected chats reopen after a restart unless you locked them manually.
- **Vault settings → Set master password** requires a separate password of at least 12 characters once per session. Selecting **Unlock vault** opens all eligible chats for the current account. To return to automatic unlock, select **Use automatic unlock** and confirm the current master password.
- **Lock now** hides decrypted messages and blocks sending, revealing and copying until you explicitly unlock the chat, even after restarting Discord. In automatic mode anyone using your open Discord profile can click the amber lock to unlock the chat.
- **Reveal** and **Copy password** work in an unlocked chat. **Hide** clears the displayed password. [Clipboard history](https://support.microsoft.com/en-us/windows/apps/using-the-clipboard) can retain copied passwords after the chat locks.
- **Forget password** asks before deleting the current chat password. Protection stays as set. Protected chats block sending until you enter a passphrase again.

### Recovery

**Forgotten master password.** Select **Reset vault** and read the warning before confirming **Delete all saved passwords**. This deletes the current account’s saved passwords on this device and returns it to automatic unlock. Protection settings, manual locks, other accounts and Discord messages stay in place. Reading old messages requires their original chat passwords. There is no recovery key, and failed attempts never erase data.

**Unavailable storage.** Restore access and select **Retry**. Protected chats stay locked if the vault cannot be opened. Clearing Discord profile data can erase the vault. Enter the original passwords again if they are lost.

**Missing or unreadable settings.** Back up and restore the BetterDiscord settings file if possible. **Reset all settings** discards an unreadable protection list across accounts and leaves encrypted vaults in place. When a vault survives without its settings, **Protect saved chats** marks all chats with saved passwords as protected and manually locked. Review other chats individually, especially those without saved passwords.

## Privacy and limits

- BetterDiscord settings contain account and channel IDs, protection settings, manual locks and the release you chose to skip. Passwords are encrypted separately in IndexedDB with AES-256-GCM, a random 12-byte IV and authenticated account and channel IDs.
- In automatic mode the profile holds a non-exportable Web Crypto key. Code with access to that storage could still use the key. [Web Crypto](https://www.w3.org/TR/webcrypto/#key-storage) does not guarantee operating system protection on disk. Master password mode uses PBKDF2-HMAC-SHA-256 with a random 16-byte salt and 600,000 iterations. The plugin saves neither the master password nor its derived key. Switching modes replaces the saved records together in one [IndexedDB transaction](https://www.w3.org/TR/IndexedDB-3/#transaction-lifetime).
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
| Password persistence, mode changes, manual locks, account separation and reset | [Vault](tests/vault.test.ts), [store](tests/store.test.ts), [plugin](tests/plugin.test.ts), [packaged plugin](tests/bundle.test.ts) |
| M3, M6, M8, L2 · outgoing content, lifecycle, size and UI scope | [Plugin](tests/plugin.test.ts), [packaged plugin](tests/bundle.test.ts) |
| M4–M5, L1 · rendering, stale content and bounded work | [Reader](tests/messageReader.test.ts), [renderer](tests/decryptedMessageRenderer.test.ts) |
| M7 · release checks and dismissal | [Updates](tests/updatePanel.test.ts) |
| L3–L4 · deployment and CI safeguards | [Build](tests/build.test.ts) |

Before publishing, verify the supported Discord client with synthetic messages on a test profile. Check DMs, guild channels, threads, message links, edits, switching chats while sending, uploads, delayed history, and stopping and restarting the plugin. Confirm that blocked drafts stay editable in the host and that the release artifact matches the tested build.

For the vault, save passwords in two test chats and manually lock one. Fully quit and restart Discord in each mode. Confirm the other chat opens automatically or after entering the master password, the manual lock persists, and the original text decrypts. Check reveal, copy, disabling and re-enabling protection, changing accounts and a cancelled reset. Use a disposable profile for the confirmed reset check.
