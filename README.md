# F-16 Fighting Falcon

[**Play in your browser**](https://f16.martysullens.com/) · [Alpha 0.1.3](CHANGELOG.md) · [GitHub](https://github.com/sumohax0r/F16-Fighting-Falcon)

F-16 Fighting Falcon is a browser-based 3D flight game built with Three.js and WebGL 2. Chase drones through glacier canyons, fly low over the sea on strike missions, or dogfight with up to 10 players. Dynamic weather, customizable loadouts, and a detailed cockpit bring the jet to life on desktop and mobile.

[![An F-16 banking over a turquoise fjord between mountain peaks](dist/falcon-social.jpg)](https://f16.martysullens.com/)

## Pick your flight

- **Free Flight** lets you launch from a carrier, practice landings, or climb above a thunderstorm. Turn on AI interceptors and ground targets when you want a fight.
- **Missions** range from breaking the sound barrier to tracking a drone through Glacier Pass, photographing a target below radar, and striking ships offshore.
- **Multiplayer** supports cooperative flights against AI and red-versus-blue matches. Host a public room or invite friends to a private one.
- **Loadout** lets you trade agility for fuel and firepower. Choose a preset or fit individual stations with missiles, bombs, and external tanks.

Choose **Easy**, **Medium**, **Hard** or **Certain Death** in **Settings → Flight**, Free Flight, or the Visual Contact and Glacier Pursuit briefings. The choice carries over to your next solo flight. Co-op hosts set their own difficulty before launch. Medium is the default. In Free Flight and co-op, Easy gives you a wider lock window and slower enemy reactions. Higher levels give you less time to line up a shot or dodge a launch. PvP uses the same rules for both teams.

### Fuel and return flights

The fuel readout estimates remaining time at your current power. A clean jet has about 9 minutes 23 seconds at 60% throttle or 1 minute 40 seconds in continuous afterburner. Hard turns burn more. Press **J** to shed external tanks and the fuel still in them. **R** reloads weapons in Free Flight without refilling the tanks.

Press **N** or tap the fuel readout to mark a refueling stop. Follow the waypoint and stop on pavement or the carrier landing strip with gear down for five seconds. In team matches Blue uses the airport and Red uses the carrier. A diversion preserves your previous map waypoint. Enemy pilots also have to return for fuel and weapons, and can be intercepted on the way back.

Fly with a keyboard, mouse, gamepad, or touch controls. On supported phones, switch from the virtual stick to tilt steering.

Use the arrow keys for pitch and bank, **A/D** for rudder and **Q** to select a weapon. Hold **L** and move to either edge of the screen to look all the way around. Each visit starts in Fair weather. Pick a different forecast on the homepage to preview it before flying.

Hold **E** for 1.25 seconds in flight to eject. At altitude, steer in freefall with **←** and **→**, dive with **↑** and slow down with **↓** or **Shift**. The parachute opens automatically near the ground. Steer and brake for landing, or hold **X** for 1.25 seconds to skip recovery. In multiplayer, a safe landing gets you back in the air fastest.

**Escape** pauses a solo flight. In multiplayer it opens your menu while your aircraft keeps flying. Only the current server owner can pause or resume everyone. **Reconfigure match** returns everyone to the lobby after confirmation and resets the scores.

## Run locally

With Node.js 24 installed, run this command from the repository root.

```sh
node server/index.mjs --static
```

Open [localhost on port 8787](http://127.0.0.1:8787/) in a WebGL 2 browser. The local server uses in-memory SQLite databases by default. See the [server guide](server/README.md) for persistence, moderation, and hosting.

## Development

The browser loads ES modules directly from `dist/`. The folder contains the editable game source and its assets. No bundler or dependency installation is needed. Run `npm test` with Node.js 24 or newer to check the flight model, missions, multiplayer, feedback, and web assets.

Run `npm run build` before deployment. It automatically refreshes the three loading images from the live scene when the [title artwork](ARTWORK.md#updating-the-opening-frame) is stale. Recapturing the scene requires local Chrome or Chromium with WebGL 2.

- [Server guide](server/README.md) covers the multiplayer process, backups, accounts, and the admin portal.
- [Analytics guide](ANALYTICS.md) explains the optional GA4 events and how to report on flights and combat.
- [Trailer tools](tools/trailer/README.md) show how to render the game with dedicated cameras.
- [Artwork notes](ARTWORK.md) document how the menu, aircraft, and terrain assets were made.

## Feedback and contributions

Use **Feedback** in the game or the pause menu to send a title and description privately to the game's moderators. For a public bug report, include your browser, device, mission, and steps to reproduce it. Keep passwords, invitation links, and other personal information out of reports. Include a focused test or a before-and-after screenshot when proposing a change.

## License

The original source code is available under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for components, fonts, and asset credits.
