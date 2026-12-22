# Discord Encryption

[![Build](https://github.com/hmerritt/discord-encryption/actions/workflows/build.yml/badge.svg)](https://github.com/hmerritt/discord-encryption/actions/workflows/build.yml)

> We're back baby :)

An experimental encryption solution for Discord using [BetterDiscord](https://github.com/rauenzi/BetterDiscordApp/releases).

Download the `encryption.plugin.js` from the releases [here](https://github.com/hmerritt/discord-encryption/releases/latest).

## Features ⚡

Adds ability to encrypt / decrypt messages on discord using a set password

- Utilizes `AES-GCM` (Advanced Encryption Standard in Galois/Counter Mode) via native [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API)
- Passwords are saved per-chat
- Messages are decrypted the moment they are receved with little to no delay
- Encrypted messages appear as green
- Messages that fail to be decrypted (most likely due to an incorrect password) will be highlighted red

![Context](./docs/main-example-full.gif)

## How to use

### Install

- Install Discord
- Install BetterDiscord
- Navigate to Discord Preferences -> BD/Plugins -> Open Plugin Folder
- Place 'encryption.plugin.js' in BetterDiscord's plugin folder
- Enable encryption in the BD/Plugins preference pane.

No additional library plugins are required.

### Usage

- To toggle the encryption simply click the lock icon. You will be prompted for a password, if none is found for the chat channel.
- Received messages are decrypted automatically
- To view or change the encryption password simply right-click the lock icon and an input box will appear - passwords are automatically saved as you type

![Context](./docs/encryption-button.gif)

### Encrypted Message

![Context](./docs/encrypted-text.png)

### Encrypted Message that failed to decrypt

![Context](./docs/decrypted-text-failure.png)

### Decrypted Message

![Context](./docs/decrypted-text-success.png)

## Development

This plugin uses [`rolldown`](https://rolldown.rs/) to bundle what's in `src` into the final `encryption.plugin.js` script.

Getting `rolldown` to work with `BetterDiscord` was a **gamechanger** as it allows the plugin to use multiple src files instead of just one. This makes development much nicer.

Use Node.js 26 LTS and the Yarn version pinned in this repository.

```sh
yarn install --immutable
yarn typecheck
yarn test
yarn build
```

The build runs Rolldown and adds the BetterDiscord metadata to `encryption.plugin.js`. On Windows, it also copies the file into your BetterDiscord plugins folder if that folder exists.
