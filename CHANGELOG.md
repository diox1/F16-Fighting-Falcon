# Release notes

## 0.1.1 · Alpha

- The campaign now has ten missions, with new briefings, strike objectives and cinematic sequences.
- Free Flight lets you choose target types and review your loadout before takeoff.
- Multiplayer teams can attack the opposing base or carrier. Hosts can queue [live updates](server/patching.md) that wait for matches to finish.
- Low passes kick up water spray. Distant clouds no longer hide nearby explosions or smoke.

## 0.1.0 · Alpha

The first source release of **F-16 Fighting Falcon** includes the browser game, multiplayer service, admin portal, flight and rendering tests, and tools for building terrain and filming the trailer.

### Fly

- Explore the North Coast in Free Flight or fly seven campaign missions, including Glacier Pursuit, Silent Shutter, and Black Tide.
- Launch from a carrier, catch an arresting wire, break Mach 1, and fly through cloud and rain.
- Choose weapons and external fuel tanks in the hangar. Stores change the aircraft's weight and drag.
- Fly solo or host up to ten pilots in a cooperative or red-versus-blue room.

### Host

- Run the game and multiplayer service on Node.js 24 with built-in SQLite support.
- Moderate rooms, review player feedback, and copy reports as Markdown tickets from the admin portal.
- Optionally connect Google Analytics 4 for flight, combat, mission, and multiplayer statistics.

### Alpha limitations

Performance depends on WebGL 2 support and the GPU. Phone tilt needs a compatible device, permission, and a secure origin. A single server process owns all live rooms. Restarting it clears room sessions. Set persistent database paths before collecting feedback.
