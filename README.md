# TFT Companion for macOS

A Teamfight Tactics companion app for macOS, similar to the MetaTFT desktop app (which only runs on Windows/Overwolf). Built with Electron.

- **Overlay window**: floats over the game, even when the game is fullscreen. Toggle it with `Cmd+Shift+Y` or from the `TFT` menu bar icon. It opens automatically when a TFT game starts.
- **Lookup**: champions (ability, stats), traits and their breakpoints, item recipe table, emblems, artifacts, radiant items, and augments for each set. Data comes from [Community Dragon](https://communitydragon.org) in Vietnamese or English and refreshes every 12 hours.
- **Team builder**: pick champions to see active traits, then save your comps.
- **Live game**: detects the League Client, shows your rank (Ranked, Double Up, Hyper Roll), and when you enter a TFT game shows the 8 players and their ranks.
- **Match history**: your recent TFT games (placement, traits, units with stars and items, augments) plus stats (average placement, top 4 %, win %, most played traits and units). "Xếp lại" copies a past board into the builder.

All game data is read from the **League Client running on your Mac** (LCU API and Live Client Data API on `127.0.0.1`). You don't need a Riot API key, nothing is sent to third-party servers, and the app doesn't read or modify game memory.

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
| `src/main/lcu.js` | Finds the League Client (process args / lockfile), HTTPS requests to the LCU and the Live Client API |
| `src/main/game.js` | Polls game state, lobby ranks, parses match history |
| `src/main/data.js`, `format.js` | Downloads, compacts and caches Community Dragon data, formats descriptions |
| `src/main/mock.js` | Mock LCU/Live Client for development |
| `src/renderer/` | UI (vanilla JS, ES modules) |

TFT Companion isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.
