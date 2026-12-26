# Falcon GA4 reporting

**How many people flew?** In **Explore → Free form**, choose the date range, import **Event name**, **Total users** and **Event count**, and put both metrics in **Values**. Filter **Event name → exactly matches → `flight_start`**. Total users estimates distinct pilots for the period. Event count gives flight starts. Read the period total directly because one pilot can appear on several days or in several modes. [Free-form explorations](https://support.google.com/analytics/answer/9327972?hl=en) · [User metrics](https://support.google.com/analytics/answer/12253918?hl=en)

## Set up the property

1. In the game's owner portal, open **Site tags → Google Analytics 4**, enter the web stream's measurement ID once and save. Leaving it blank disables the integration. Reload the game and check `game_open`, `flight_start` and `flight_progress` in Realtime or [DebugView with Tag Assistant](https://support.google.com/analytics/answer/7201382?hl=en).
2. As a GA4 Editor or Administrator, open **Admin → Data display → Custom definitions**. Under **Custom dimensions**, create one dimension for each breakdown you need below. Set **Scope** to **Event**, enter the exact parameter name and save. Use Event scope even for `item_type`. [Google's dimension setup](https://support.google.com/analytics/answer/14239696?hl=en)
3. Under **Custom metrics**, create each sum below with its event parameter and unit. Allow 24–48 hours after registration and collection for reporting. Add the metrics to **Values** and dimensions to **Rows**. Use a separate tab or change the event filter for each report. [Google's metric setup](https://support.google.com/analytics/answer/14239619?hl=en)

Optionally star `flight_start` under **Admin → Data display → Events** to make starting a flight a [GA4 key event](https://support.google.com/analytics/answer/13128484?hl=en).

## Custom metrics to sum

| Report name | Event parameter | GA4 unit | Event filter |
|---|---|---|---|
| Miles flown | `distance_miles` | Miles | `flight_progress` |
| Nautical miles flown | `nautical_miles` | Standard | `flight_progress` |
| Flight time | `flight_seconds` | Seconds | `flight_progress` |
| Airborne time | `airborne_seconds` | Seconds | `flight_progress` |
| Afterburner time | `afterburner_seconds` | Seconds | `flight_progress` |
| Supersonic time | `supersonic_seconds` | Seconds | `flight_progress` |
| Items destroyed | `items_destroyed` | Standard | `item_destroyed` |
| Flares released | `flare_count` | Standard | `flares_deployed` |
| Dogfight time | `duration_seconds` | Seconds | `dogfight_finish` |
| Reported round time | `round_seconds` | Seconds | `room_round_end` |
| Queue wait to ready | `queue_seconds` | Seconds | `room_queue` with `queue_stage = ready` |
| Respawns | `respawns` | Standard | `flight_end` |

Progress sends **increments** about every 30 simulation seconds, when hidden and at flight end. Both distance fields cover the same airborne path in different units. Choose one. Flight time includes ground operations and excludes pauses, replay and respawn waits. Other time metrics overlap. One destruction event can batch many objects of one type. One flare deployment releases two flares.

## Event and dimension lookup

Use **Event count** for occurrences. Each breakdown applies only to events carrying that parameter. The full allowlist is in [analytics.js](dist/analytics.js).

| Question | Event names | Event-scoped breakdowns |
|---|---|---|
| Where did flights start? | `flight_start` | `game_mode`, `mission_id`, `location_id` (Free Flight), `weather_id`, `camera_view`, `surface` |
| How did flights end? | `flight_end`, `flight_result` | `end_reason` on ends, `won` on results (1 or 0) |
| What happened in flight? | `takeoff`, `landing`, `player_crash`, `mach_crossing`, `resupply` | `game_mode`, `surface`, `runway` on landings, `resupply_type` |
| What was fired or hit? | `missile_fired`, `bomb_dropped`, `weapon_impact`, `weapon_miss` | `weapon_type`, `aim_mode`, `target_type` on resolutions |
| What was destroyed? | `item_destroyed` | `item_type`, `game_mode` |
| How did encounters resolve? | `dogfight_start`, `dogfight_finish` | `opponent_type`, `outcome` on finishes |
| How are rooms used? | `room_create`, `room_join`, `room_start`, `room_round_end`, `room_exit` | `room_mode`, `room_role`, `room_access`, `room_scenario`, `room_result` |
| Where do players leave the queue? | `room_queue` | `queue_stage`, `queue_reason` |
| What did players choose? | `menu_open`, `setting_change`, `loadout_preset`, `loadout_change` | `menu`, `setting`, `option`, `preset`, `rail`, `store` |
| Did feedback arrive? | `feedback_open`, `feedback_submit`, `github_open` | Filter submissions by `result` = `sent` or `failed` |

## Counting limits

- **Multiplayer.** Each participating client reports its own round start and end. For a host-side estimate of rounds, filter `room_start` to `room_role = host`. [Round and queue times](dist/room-events.js) are elapsed snapshots rounded to five seconds and capped at one hour. Respawns stay inside the same flight. Use `game_mode` to separate `multiplayer` and `free_flight`, which share mission ID 0. Only the shooting pilot reports confirmed online kills.
- **Dogfights.** Each pilot reports an encounter beginning with meaningful tracking or combat. Brief tracking gaps stay in the same encounter. Eight seconds without contact ends it. Both sides can report a duel. Filter finishes to `outcome = win` for victories. [Combat logic](dist/ga-combat.js)
- **Coverage and privacy.** The game excludes pilot names, invite codes, feedback text and raw URLs from custom events. It honors Global Privacy Control and Do Not Track. Blockers, failed loads and abrupt exits can leave gaps. GA4 [uses browser identifiers](https://support.google.com/analytics/answer/11397207?hl=en), so pilots can be counted across devices more than once. Review [Enhanced measurement](https://support.google.com/analytics/answer/9216061?hl=en) and any custom tags separately for automatic form, link and URL collection.
