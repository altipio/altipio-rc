# Contributing

Run the site from a loopback server with Node 22.19 or newer, `npm ci`, `npm run build` and `npm start`. Keep physics changes reproducible. Include a small scenario, the expected result and the measured result. Keep photos, local profiles, real flight logs, private links and device serials out of contributions.

## Add an aircraft

1. Copy the closest model under `avions/` into a new lower-case JSON file. Use a unique display name and stable category. Pick your own design and paint. Use original data or document permission and provenance.
2. In the drawing frame, X runs aft from the nose, Y right and Z up. The flight frame is forward, right, down from the centre of mass. Use SI except explicit fields such as degrees, percent chord, Ah, rpm/V and paint colours. Check mass elements, wing stations, profiles, hinge directions, contact geometry, propeller clearance and current limits.
3. The build discovers JSON files and prepares stock approaches. Add the category, handling notes and a short description to the French reference and every catalogue. Set the skill level, types, suggested wind and measured speeds in `src/hangar.js`. Run `npm run thumbnails` with Chrome, review the WebP files and update `docs/screens.json` with the SHA-256 digests of the approved images. Preserve existing model order and identifiers when updating the fleet. If a new control is needed, include keyboard, transmitter and touch paths. Keep older settings readable.
4. Add a flight test with a reset, input signs, a stable segment and landing or hand launch. Run `npm test` and inspect the aircraft in K, on the ground, at full deflection and on final. Record assumptions in SOURCES.md. Simulated values are estimates.

An aircraft given by somebody outside the project carries `"contributed": true` in its file. The hangar then shows a neutral mark, without a name. The optional `designer` field shows a name: fill it in only with the written consent of that person.

## Suggest an aircraft or a club field

The square after the last aircraft of the hangar opens the list of what to provide, also at `?contribute=aircraft` and `?contribute=field`. The forms are in `.github/ISSUE_TEMPLATE/`, and their address comes from `bugs` in `package.json`. To offer an email as well, add a `contact` field there with an address of the project, never of a person. Without it the line does not show. Support never buys a model, a date or a priority.

Pictures are references: nothing sent by a contributor goes into the repository. For a field, use only sources that allow it:

| Source | Use here |
| --- | --- |
| Photos and videos of the contributor, with the agreement of the club | Yes, as a reference |
| IGN BD ORTHO (France), Licence Ouverte 2.0 | Yes. Name IGN and the date of the data in SOURCES.md |
| Copernicus Sentinel-2 | Yes, with its notice. 10 m per pixel: landscape only, not a runway |
| OpenStreetMap, ODbL | To check a position. Do not copy its data: a derived database keeps its license |
| Google Maps, Google Earth, Street View | No, not even as a tracing reference |

## Add a language

One file adds a language. Nothing else has to be edited.

1. Copy `src/i18n/en.json` to `src/i18n/CODE.json`, with a BCP 47 code such as `pt` or `pt-BR`. Fill in `language` first: `label` is the name of the language in the language itself, `dir` is `ltr` or `rtl`. Set `ui.locale` to a full locale such as `pt-PT`: numbers and dates follow it.
2. Translate the values, never the keys. Keep the placeholders in braces, the spaces at the start and end of a text, the HTML tags and the order of the lists. Leave the names of the aircraft. Where a list holds two forms, the first is for one, the second for several: languages with more forms need a change in the code first, please say so.
3. Run `npm run languages`. A missing or extra key, an empty text or a changed placeholder fails. In a build, a missing text appears in English.
4. Run `npm run build` and `npm start`, then choose the language on the start screen. Texts may be a third longer than in English. `node tests/displays.mjs CODE` looks for words that do not fit. A speaker who flies models should read the result.

French is the reference for the keys, in `src/i18n/fr/`. `npm run pseudo` adds two invented languages, one longer and one written from right to left, and fails on a text written in the code instead of a catalogue. Sticks and gauges keep their real sides in every language. The home page is a separate project with the same rule: one entry in its `site/language.js`.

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

The `thanks` list is for help other than money, without an end date: `{ "name": "…", "kind": "project" }` for free software the game really uses, as named in NOTICE or SOURCES.md, `"kind": "tester"` for a person who tried the game and agreed to be named, and `"kind": "designer"` for a person who designed and built a real aircraft of the hangar and agreed in writing to be named. The `designer` of the aircraft file holds the same name, shown on its card in the hangar.

The optional `clubs` list names the club of a designer: `{ "name": "…", "links": ["https://…"] }`, the name as the club writes it, with its agreement. The credits say that Altipio is independent of it. No logo or picture of a club goes into the repository.

The sheet of a club field is one entry in `fields.json`: name, club as written in `supporters.json`, runways with length, width, heading and surface, elevation in metres, position of the middle of the main runway, provider and full source of the data. Write only what was measured or given by the club: no flying rules, opening hours or contact. The build checks the entry and writes the link to the map.

The build stops on a wrong date, an empty name or the same name twice, ignoring case and spaces. The addresses of the donation pages are the `funding` list in `package.json`, the only place where they are written. A new site also needs its name in `src/support.js`.

## Before opening a pull request

Run `npm run check:public`, `npm test`, `npm run build` and `npm run pages`. Use `npm run displays` after layout changes. Browser checks use local Chrome with software WebGL. Add only reviewed in-game screenshots and update their hashes in `docs/screens.json`. Check the diff for unexpected files. For a confidential report, see [SECURITY.md](SECURITY.md).
