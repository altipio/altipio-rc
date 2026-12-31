# Changelog

## 0.6.2 · 2026-12-31

- Flèche and Sillage lose a false drag at high speed. The lag of their lifting line was too short, as already corrected for the other aircraft. In level flight at full throttle Flèche reaches 34.5 m/s instead of 30.2, and Sillage 26.0 instead of 25.0.
- Wheels and skids at rest hold the ground up to their grip. In a crosswind of 5 m/s a parked aircraft turned by 8 to 58 degrees in ten seconds. Aircraft on wheels now stay where they are.
- Roll inertia is exact for tapered wings and includes the air carried by the wing. The delay of the roll changes by −8 to +8 ms, the roll rates do not.
- Every section of the aircraft now resists its own pitching, and the downwash reaches the tail after the real distance. Pitch rates fall by up to 7 %, and Percheron overshoots less.
- A free tumble no longer gains energy. Normal flight does not change.
- The slope demonstrations land on the flat top in more gust patterns.
- The limits of the fast pass of Flèche rise as much as its speed, from 70, 90 and 108 to 80, 103 and 124 km/h. A record flown before stays the record until it is beaten, and its stars stay won.
- No record has to be flown again. Records, medals, radio settings, trims and workshop changes are kept. SOURCES.md gives the figures.

## 0.6.1 · 2026-12-30

Replaces version 0.6.0, online for a few minutes on the same day.

- Vertical gusts now have their published share near the ground, about half of the gusts along the wind. They were twice too strong. Every aircraft is shaken about 30 % less in a breeze.
- Étincelle no longer loops with the sticks released. Its motor points further down, its tailplane sits higher and the transmitter mix is replaced by a short launch phase. A swing remains beyond 80 % throttle, in a climb steeper than 40 degrees.
- Fast flight with a small propeller no longer shakes: the airflow behind the propeller was computed in steps too long above about 45 m/s for Étincelle and 55 to 60 m/s for Raie and Mésange. The top speed of Étincelle is 58.4 m/s instead of 59.8.
- The slope demonstration of Étincelle lands on the flat top instead of floating over it.
- Raie damps its own pitching, and its induced drag no longer beats the theoretical minimum: best glide 10.2 instead of 11.2.
- The demonstration pilot keeps tailwheel aircraft straight after a landing in a cross wind.
- Phones: larger lists on the welcome page, and the version line stays inside the menu. The request to lower the throttle disappears once the throttle is open.
- No record has to be flown again. Records, radio settings and workshop changes are kept. An elevator trim left on a transmitter for an earlier Étincelle would make it dive: before the first flight of this aircraft, the game takes it once as the new centre, for this aircraft and this transmitter only, and says so. The former value stays in the radio profile, which earlier versions still read. SOURCES.md gives the figures.

## 0.5.0 · 2026-12-29

- A new school aircraft, the Loriot: pusher propeller, steerable tailwheel and flaps.
- Motors and throttle now follow bench measurements. The simulated motors gave about 30 % more static thrust than the benches at full throttle, and too little at part throttle. The Rafales keep their settings. SOURCES.md gives the benches and the remaining differences.
- Percheron and Épervier have a smaller motor, 1.24 times their weight in thrust. Their fast pass has new limits and a new record to set. The former one stays displayed beside it.
- With the sticks released, most aircraft hold their height near half throttle. Étincelle, Raie and Sillage still climb there. Trims set on a transmitter for an earlier version should be centred again.
- Vinon-sur-Verdon: the usual departure is to the west, a single fence stands beside the runway, and the skyline, orchards and distant fields are redrawn. Challenges there run the other way and start new records. Results of 0.4.1 stay displayed.
- Flaps can be seen moving, in the hand too, and a gauge shows their angle.
- Workshop changes, radio settings and all other records are kept.

## 0.4.1 · 2026-12-28

- The challenges have a course of their own at Vinon-sur-Verdon, away from the public, the shelter and the roads. A green frame on the map shows the area. Leaving it, or landing beside the main runway, ends the attempt.
- Records at Vinon-sur-Verdon are now kept apart. Those made there with version 0.4.0 stay with the records of the original field: nothing told them apart. The original field and the slope keep their courses and their records.
- With a mouse, the back button of the hangar no longer covers the text or the card in a narrow or low window.

## 0.4.0 · 2026-12-28

- A second flying field, Vinon-sur-Verdon, chosen in the hangar next to the original one: two runways, shelter, orchards, neighbouring airfield and a skyline of 360 degrees. Relief, buildings and hedges come from open data of the French mapping agency, IGN. The scenery is redrawn and holds no photograph. This is a first version: the positions of the pilot and of the fences are estimates.
- "This field" in the hangar opens the sheet of a club field: club and its pages, runways, elevation, source and a plain link to OpenStreetMap. Nothing is requested before the player opens a link, and a television shows the addresses as text. The facts are in `fields.json`, so that the next club gets the same page.
- The skyline loads only when the field is chosen, then stays available offline. The original field and the slope fly exactly as before. Challenges keep their usual course on both fields.
- The credits and SOURCES.md name the data, their dates and their license.

## 0.3.0 · 2026-12-28

- A square after the last aircraft of the hangar explains how to suggest an aircraft or a club field: what to provide, rights on pictures, timing, how to send it and how to support it. Both pages also have an address, `?contribute=aircraft` and `?contribute=field`, and open without loading the game. Two forms on GitHub go with them. Nothing is sent from the game.
- Aircraft given by the community carry a neutral mark. The credits name the club of the designer of the Rafales, with two plain links.
- One file now adds a language. A missing text appears in English instead of French. The hangar follows languages written from right to left, and longer words fit.

## 0.2.2 · 2026-12-27

- A share button on the start screen, beside the support button, and a line in the menu. Phones and tablets open the sharing sheet of the system. Elsewhere a small list copies the link or opens WhatsApp, Facebook, X, Telegram, Reddit, LinkedIn, Bluesky, Mastodon or an email, shown as logos. Their names appear under the mouse and with the keyboard.
- The shared address is always the public one of the game. These are plain links in a new tab: no script, picture or request from these sites before the player opens one. The content security policy has not changed. A television shows the address as text.

## 0.2.1 · 2026-12-26

- Slow flight of Rafale 4S and Rafale 6S, from feedback from the builder. Their sharp swept edges now carry vortex lift, with its breakdown, and the elevons keep part of their effect at high incidence. With the throttle closed and the stick fully back they hold about 27 degrees of incidence at 6.5 and 8 m/s and come down flat with the wings level, without a stall. The ten other aircraft fly exactly as before.
- Expo can belong to an aircraft: 60 % on roll and pitch for both Rafales. The new setting "Aircraft expo" shows and changes it for each aircraft. The larger of this value and the expo of the transmitter, keyboard or touch sticks counts, they never add up.
- Flat wings are no longer drawn as thick slabs from far away.
- Rafale 6S: the current limit is gone. Resistances of a hot motor, of the controller and of a small battery under load give the propeller speed heard in flight at full throttle. The whole throttle travel is useful. Level top speed 72 m/s in the model.

## 0.2.0 · 2026-12-26

- Two hand-launched aircraft, Rafale 4S (666 g) and Rafale 6S (1 kg): flat-sheet deltas of 0.6 m with two pusher propellers, elevons and a fixed fin. The rudder stick has no effect on them.
- The flight model accepts a pair of motors: thrust, torque, slipstream, gyroscopic effect, ground strikes and sound for each propeller, one common battery, opposite or same rotation. A broken propeller leaves an asymmetric thrust. The ten earlier aircraft fly exactly as before.
- The designer of a real aircraft is named on its card in the hangar and in the credits.
- The start screen has a small support button that unfolds two addresses, GitHub Sponsors and Tipeee. They are plain links opened in a new tab, only text on a television. The menu and the credits list both. It never unfolds by itself and nothing is shown in flight.
- `npm run twin` compares one motor, two propellers turning the same way and two turning in opposite directions on the same airframe.

## 0.1.2 · 2026-12-26

- The credits have a place for the people who support the project, where an openly imaginary crew keeps the seats warm until names arrive, and name the free software used by the game. A quiet line there and in the menu beside them gives the address of the donation page. A browser opens it in a new tab, a television only shows the address. The game is free and stays free.
- Names come from `supporters.json`, supporters with a last day of display. The build stops on a mistake, a double or an empty name. Nothing is requested from another site.

## 0.1.1 · 2026-12-26

- The start screen and the bottom of the menu show the version and its release date in the player's language. They open release notes, with the build code for problem reports.
- A notice appears when a newer version is stored and ready. The game never reloads by itself, and offers no reload during a flight.
- The build stops when `package.json`, `package-lock.json`, this file and the players' notes disagree.

## 0.1.0 · 2026-12-26

- First public release candidate with direct hangar access from the start screen, aircraft nameplate and menu and a hangar with ten aircraft, skill filters and a demonstration flight for each model.
- Two flying sites and ten challenge types with personal bests, star ratings and thermal and slope soaring.
- Training preset with takeoff guidance, crash advice, flight rewind and a countdown before handing back control.
- Fixed-step flight simulation, local aircraft workshop, landing reports, transmitter calibration and television controls.
- English, French, German, Spanish and Italian. Independent distance and speed units, localized install manifests and offline use under a project subdirectory.
- Local backup and restore, static site packaging and automated checks.
