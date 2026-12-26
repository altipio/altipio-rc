# Contributing

Run the site from a loopback server with Node 22.19 or newer, `npm ci`, `npm run build` and `npm start`. Keep physics changes reproducible. Include a small scenario, the expected result and the measured result. Keep photos, local profiles, real flight logs, private links and device serials out of contributions.

## Add an aircraft

1. Copy the closest model under `avions/` into a new lower-case JSON file. Use a unique display name and stable category. Pick your own design and paint. Use original data or document permission and provenance.
2. In the drawing frame, X runs aft from the nose, Y right and Z up. The flight frame is forward, right, down from the centre of mass. Use SI except explicit fields such as degrees, percent chord, Ah, rpm/V and paint colours. Check mass elements, wing stations, profiles, hinge directions, contact geometry, propeller clearance and current limits.
3. The build discovers JSON files and prepares stock approaches. Add the category, handling notes and a short description to the French reference and every catalogue. Set the skill level, types, suggested wind and measured speeds in `src/hangar.js`. Run `npm run thumbnails` with Chrome, review the WebP files and update `docs/screens.json` with the SHA-256 digests of the approved images. Preserve existing model order and identifiers when updating the fleet. If a new control is needed, include keyboard, transmitter and touch paths. Keep older settings readable.
4. Add a flight test with a reset, input signs, a stable segment and landing or hand launch. Run `npm test` and inspect the aircraft in K, on the ground, at full deflection and on final. Record assumptions in SOURCES.md. Simulated values are estimates.

## Add a language

1. Register a BCP 47 code, endonym and writing direction in `src/i18n/languages.js`. Copy `en.json` into that directory under the new code. Set `ui.locale` to an appropriate locale and translate the whole file. French source modules in `fr/` define the key set.
2. Preserve placeholder names, spaces at joins, HTML structure and array positions. Use the terms pilots actually say for throttle, elevator, ailerons, flaps and rudder. Keep airframe names unchanged. The simulator formats values in `format.js`. Leave solver data, exported JSON and CSV in the original units. The installation description uses `page.description`.
3. Run `npm run languages`. Missing or extra leaves, empty strings and changed placeholders fail the check. The build fills missing leaves from French. The interface uses the document language and direction. Keep physical stick geometry left-to-right, try the actual font and review line breaks and plural forms with a speaker.
4. Build and run `node tests/displays.mjs CODE`. Review the TV, landscape phone and portrait selector, then switch languages, close the tab and reopen offline. Include the locale in the test report.

### Model flying terminology

Use the terms for transmitter controls when prompting the pilot. In particular, keep the rudder control separate from the fixed fin. Mode 1 puts throttle and ailerons on the right stick. Mode 2 puts throttle and rudder on the left stick. The last row is a language reference for future scenery work.

| English | Français | Deutsch | Español | Italiano |
| --- | --- | --- | --- | --- |
| Transmitter | Émetteur | Sender | Emisora | Trasmittente |
| Throttle | Gaz | Gas | Gas | Gas |
| Elevator | Profondeur | Höhenruder | Profundidad | Elevatore |
| Rudder | Dérive | Seitenruder | Timón de dirección | Direzionale |
| Ailerons | Ailerons | Querruder | Alerones | Alettoni |
| Flaps | Volets | Landeklappen | Flaps | Flap |
| Control throws | Débattements | Ruderausschläge | Recorridos | Escursioni |
| Glide ratio | Finesse | Gleitzahl | Fineza | Efficienza |
| Slope soaring | Vol de pente | Hangflug | Vuelo en ladera | Volo in pendio |

## Add a transmitter or gamepad

Start with T and move one stick through its full travel. The calibration wizard already supports arbitrary channel order and polarity. A new profile usually needs no code. For a device that needs a code change, add an anonymised synthetic fixture under `tests/data/`. Include axis order, ranges, idle values, spring behaviour, buttons and mapping. Keep receiver detection separate from steering.

Exercise the wizard in modes 1 and 2, neutral checks, low-throttle interlock, unplug, reconnect, conflicting bindings, remote navigation and a four-axis path without buttons. Extend `tests/radio.mjs`, `tests/axes-only.mjs` or `tests/remote-control.mjs`. Do not weaken arming checks to make a device pass.

## Release a version

Set the number in `package.json` and `package-lock.json` (`npm version 1.2.3 --no-git-tag-version`). Add `## 1.2.3 · YYYY-MM-DD` at the top of CHANGELOG.md with the date of the release, then a few short notes for players under the same number in `src/i18n/fr/news.js` and each catalogue. The build stops if they disagree. It never takes the date from the machine. Run `npm run release` to check the screens.

## Thank a supporter

Names in the credits come from `supporters.json`. Its `supporters` list holds `{ "name": "…", "until": "YYYY-MM-DD" }`. Add a person only with their agreement, on a single line and under the name they chose, with nothing else about them. The file and its history are public.

`until` is the last day the name is shown, on the player's own calendar. For somebody who still supports the project, write a date two months or more ahead and move it at the next release. After a last donation, set it two months after that donation. Remove past entries when you edit the file. An imaginary crew, `crew` in each catalogue, fills the page meanwhile, and one of them leaves for each real name. Its characters come from the aircraft and never go into `supporters.json`, nor does any invented name.

The `thanks` list is for help other than money, without an end date: `{ "name": "…", "kind": "project" }` for free software the game really uses, as named in NOTICE or SOURCES.md, `"kind": "tester"` for a person who tried the game and agreed to be named, and `"kind": "designer"` for a person who designed and built a real aircraft of the hangar and agreed to be named. The `designer` of the aircraft file holds the same name, shown on its card in the hangar.

The build stops on a wrong date, an empty name or the same name twice, ignoring case and spaces. The addresses of the donation pages are the `funding` list in `package.json`, the only place where they are written. A new site also needs its name in `src/support.js`.

## Before opening a pull request

Run `npm run check:public`, `npm test`, `npm run build` and `npm run pages`. Use `npm run displays` after layout changes. Browser checks use local Chrome with software WebGL. Add only reviewed in-game screenshots and update their hashes in `docs/screens.json`. Check the diff for unexpected files. For a confidential report, see [SECURITY.md](SECURITY.md).
