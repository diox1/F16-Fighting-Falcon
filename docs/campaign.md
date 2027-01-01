# The Winter Coast: the campaign on one page

**The coast.** Veyra: seven harbours, one old airfield (Lantern Field, runway 36), and a rule older than anybody on it: *a lamp stays lit for any ship in trouble.* Its sea passage is the only one in the north that stays open in winter.
**The other side.** The Concord, a big orderly power from over the sea. In autumn a storm took Veyra's power line; the Concord came "to help" and has not left. It wants the passage before the ice closes behind its fleet. Grey ships, ash-white jets with one rust-red fin.
**The clock.** 20 days until the ice. Every flight takes a day. While you choose, their pieces move on the chart. If Lantern Field reaches zero, the act is lost and begins again.
**What it is about.** Whether the rule about the lamp also holds for them.

| Who | Flies | Good at | Weak at |
|---|---|---|---|
| Tove Aspen, **Wick** (22, mechanic's daughter, talks too much when scared) | fast | quick lock, cool cannon | thin skin |
| Bram Okoro, **Ferry** (51, flew the mail for 26 years, dry) | steady | tough, earns more salvage | slow lock |
| Sunniva Rask, **Tinder** (36, blasted tunnels, says little) | heavy | two more bombs, wider blast | cannon runs hot |
| Cato Vey, **Moth** (29, was one of theirs; only if you bring him home) | night | sees in the dark, double flares | the others don't trust him at first |
| Maud Lind, **Lamp** (64, lighthouse keeper, now the radio) | nothing | tells you the truth | |

Who doesn't fly speaks on the radio or flies on your wing. Shot down and landed by parachute: two days in bed. **Bram can be lost for good** (flight 7), and then his chair, his lines and his jokes are gone.

| # | Act, flight | What you do that you do nowhere else | The choice |
|---|---|---|---|
| 1 | I **Mail Run** | learn by flying with Bram: gates, burner, cannon on drifting mines, then two scouts jump you | |
| 2 | I **Under the Door** | down the river gorge below the radar beam, pop up, bomb the dish | 2 or 3 first: the one left waiting gets worse |
| 3 | I **Slow Boats** | three ferries full of people crossing; hold off torpedo planes and fast boats at wave height | each ferry saved pays and comes back later |
| 4 | I **Night Mail** | northern lights, no marks on the glass: bombers only show as exhaust and under the parachute lights | |
| 5 | I **Grey Anna** | an armoured gunship inside the fjord: guns, then bridge, then magazine, between two cliffs | |
| 6 | II **White Road** | a truck column on a snowed-in road: bring the snow shelves down on it before the tunnel | |
| 7 | II **Open Water** | storm, no radar: find Bram's flare by eye, then guard the slow helicopter | 7 or 8 first: **8 first and Bram is gone**, 7 first and the fuel gets away |
| 8 | II **The Kettle** | the fuel harbour: three missile batteries that are blind under 90 m; break the ring, one good bomb and it all goes, get out of the bay | |
| 9 | II **Moth** | do not shoot: fly on a deserter's wing through cloud while his own people hunt him | bring him home, or leave him |
| 10 | II **The Cathedral** | a flying fortress above the clouds: turrets, engines, then inside its wake to the core | |
| 11 | III **Hold the Lamps** | they come for Lantern Field from two sides at night; the field's guns shoot what you light up | the field's strength is what you left it with |
| 12 | III **Cold Iron** | a submarine that comes up through the ice for 20 seconds at a time; bombs on the black water | 12 or 13 first |
| 13 | III **The Strait** | the whole convoy, no time for all of it: pick what you sink | what gets through stands in flight 14 |
| 14 | III **Last Light** | the flagship Meridian, beaten and caught in the ice. Then her captain calls for a lamp | sink her, or light her the way out |

**Endings.** *Lamps out:* she goes down with 900 people. Veyra has won and sits in the dark. *Lamps lit:* you drop flares along the lead in the ice, seven harbours light up one after the other, and she sails home under them. Moth, Bram and the ferries are in both, if they live.

**Money** is *crowns*, from targets, from what you protected, from an unhurt jet. It buys weapons and parts in the hangar, nothing else, and nothing costs real money.
**Hangar.** Rails: K-2, T-12, V-6, P-6 rockets, B-125, T-47, G-8, B-455, B-910. Parts: plates, cooled cannon, engine tune, flare rack, wide seeker, field guns and repairs for Lantern Field.
**Keys.** Space cannon (hold), X missile or bomb, Q swaps them, flares go by themselves when you break hard. Shown when needed in flight 1, all in the pause menu.
**Radio.** Every line is spoken: recordings in `dist/vo`, cast in `tools/vo/cast.json`, made small by `tools/vo/make.sh`.
**Winter.** Acts two and three lie in snow (`weather.winter`, set in `dist/game.js`); everything outside the campaign stays green.
**Rules for the builder.** Flights are data plus a few lines of script in `dist/war-flights.js`; the rules in `dist/war.js` know no graphics, so `tools/war-bot.mjs` plays all of them in seconds. Saved after every flight under its own name (`fjordlight-war-v1`); nothing of the older save is touched.
