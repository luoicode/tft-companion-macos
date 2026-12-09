# TFT Companion for macOS

A Teamfight Tactics companion app for macOS, similar to the MetaTFT desktop app (which only runs on Windows/Overwolf). Built with Electron.

- **Overlay window**: floats over the game, even when the game is fullscreen. Toggle it with `Cmd+Shift+Y` or from the `TFT` menu bar icon. It opens automatically when a TFT game starts.
- **Lookup**: champions (ability, stats), traits and their breakpoints, item recipe table, emblems, artifacts, radiant items, and augments for each set. Data comes from [Community Dragon](https://communitydragon.org) in Vietnamese or English and refreshes every 12 hours.
- **Team builder**: pick champions to see active traits, then save your comps.
- **Live game**: detects the standalone Teamfight Tactics app (via the Riot Client) or the League Client, shows your rank, and opens the overlay when a game starts. Through the League Client it also shows the 8 players in your game and their ranks.
- **Match history**: your recent TFT games (placement, traits, units with stars and items, augments) plus stats (average placement, top 4 %, win %, most played traits and units). "Xếp lại" copies a past board into the builder.

Account and game state are read locally from the **Riot Client / League Client on your Mac** (local APIs on `127.0.0.1`). The standalone TFT app keeps no local match history, so in that case history comes from MetaTFT's public profile API using your Riot ID. Lookup data comes from Community Dragon, plus MetaTFT's lookup files for sets Community Dragon doesn't have yet (Set 19). No Riot API key is needed, and the app doesn't read or modify game memory.

![Builder](docs/builder.png)

## Install

1. Download the `.dmg` matching your Mac (`arm64` for Apple Silicon M1–M4, `x64` for Intel).
2. Drag **TFT Companion** into Applications.
3. The app isn't signed by Apple. The first time you open it, right-click it and choose **Open**. You can also run:
   ```sh
   xattr -cr "/Applications/TFT Companion.app"
   ```

## Development

```sh
npm install
npm start          # run with the real League Client
npm run mock       # run with mock data (no League Client needed)
npm test           # unit tests
npm run dist       # build .dmg files into dist/
```

`TFT_COMPANION_MOCK_PHASE=Lobby npm run mock` simulates a client that isn't in a game.

### Structure

| Path | Role |
| --- | --- |
| `src/main/main.js` | Windows (main + overlay panel), tray, global shortcut, IPC |
| `src/main/lcu.js` | Finds the Riot Client and League Client (process args / lockfile), HTTPS requests to their local APIs and the Live Client API |
| `src/main/game.js` | Polls game state, lobby ranks, parses match history |
| `src/main/data.js`, `format.js` | Downloads, compacts and caches Community Dragon data, formats descriptions |
| `src/main/mock.js` | Mock LCU/Live Client for development |
| `src/renderer/` | UI (vanilla JS, ES modules) |

TFT Companion isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.

## Auto-update

The app checks GitHub Releases on launch and every 6 hours, downloads the `-mac.zip` for its architecture and offers to restart (Settings → Cập nhật, or the menu bar icon). Electron's built-in updater requires a signed app, so `src/main/updater.js` swaps the bundle itself with `ditto` after the app quits.

To publish an update: bump `version` in `package.json`, commit, then push a tag `vX.Y.Z`. The `Release` GitHub Actions workflow builds the DMGs and zips and publishes the release. The repository must be public for installed apps to download releases.

