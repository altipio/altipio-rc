# Altipio RC

**[Fly now](https://altipio.github.io/altipio-rc/#fly)** · [Watch a circuit](https://altipio.github.io/altipio-rc/#demo) · [Pick an aircraft](https://altipio.github.io/altipio-rc/#welcome) · [First flight](https://altipio.github.io/altipio-rc/?guide)

Stand at the edge of a model runway. Keep the wings level, turn onto final and try to touch down between the white bars. Missed the approach? Rewind and try the last few seconds again.

Altipio RC is a free, open-source model flying simulator for the browser. Fly thirteen aircraft at the field or take a glider to the ridge. No account or installation needed. Start with a keyboard or a phone.

[![Altipio RC start screen with Fly now, Choose an aircraft and Watch demo](docs/welcome.png)](https://altipio.github.io/altipio-rc/)

## First flight

Open the [start screen](https://altipio.github.io/altipio-rc/#welcome). Leave **Training** selected and choose **Fly now**. The Alouette trainer starts in calm air. Steering assist keeps it straight on the runway until you use the rudder. Hold W until the throttle reaches about 80%. At 11 m/s (25 mph), briefly press ↓ to lift the nose, then reduce power towards 50% with S. Use small corrections. When flying towards yourself, the model's right wing appears on your left.

After a crash you have two seconds to see what happened. Press Enter to open the report immediately. The cause and a tip stay visible while you scroll through the figures. **Reset to runway** is selected. To try the last few seconds again, move down to **Rewind flight** and press Enter. Watch the countdown and take over at zero. Rewinding ends a challenge. The resumed flight has its own log entry and is excluded from records and medians.

For landing practice, press **G**. The model starts on final with the motor off. Aim for the twin white bars, then ease the nose up just before touchdown. Open **J** to see how far off centre you were, how hard you landed and what to change next.

![Alouette climbing away from the runway, with pilot view, distance, airspeed and a close-up](docs/circuit.jpg)

| Control | Action |
| --- | --- |
| W or Z / S / Space | Increase power / decrease power / cut throttle |
| ← → / ↓ ↑ | Ailerons / elevator, pull up or push down |
| A or Q / D | Left / right rudder |
| Enter / V / B | Hand launch / flaps when fitted / rates |
| C / L / − + | Cycle view / magnifier / zoom |
| P / R / G / X | Pause / reset or exit demo / start final / toggle approach trim |
| H / Esc / T | Help / menu / radio setup |
| O / K / J / I / F | Hangar / workshop / report / instruments / performance |

**Touch.** Choose the throttle side. In mode 1 the right stick controls throttle and ailerons. In mode 2 the left stick controls throttle and rudder. Touch either half of the screen to place a stick. Throttle stays where you leave it. Rotate to landscape to fly.

**Radio or gamepad.** Connect a USB transmitter in joystick mode or use a gamepad. Move a stick fully to wake it. Use T to calibrate and follow the prompts. If asked, choose the transmitter’s actual stick mode. The simulator remembers a choice made with the remote or by touch. Change it in **Radio & controls** if you switch transmitters. Check all four channels before flying. Lower throttle fully to arm a transmitter. Release spring-centred sticks on a gamepad.

### What has been tested?

| Equipment | Evidence |
| --- | --- |
| RadioMaster TX12 running OpenTX, USB joystick mode | Tested on hardware in an Android TV WebView. Eight axes and 17 buttons were visible. This setup used axes 1, 2, 3 and 5 for ailerons, elevator, rudder and throttle. Calibrate your own radio. |
| Desktop USB radios, other transmitters, adapters and gamepads | To be confirmed on each combination of device and browser. Automated tests use simulated controller input. |
| Phones | Touch controls tested in browser emulation. On iPhone, open the link in Safari and use touch. USB RC transmitters are unsupported on iPhone. No physical iPhone verification. |

**TV.** Use a browser with WebGL 2 and controller support. Arrows, OK and Back operate the menus. Back closes the main menu. On the web, press Back again within two seconds to leave. On a calibrated radio, use elevator to select a row, ailerons to adjust and rudder right or left to confirm or return. To open the menu without buttons, hold closed throttle, down elevator, left rudder and right aileron together for two seconds. Channel availability depends on the device. This repository ships the web application.

## Which model first?

Enter the hangar from the welcome page, with **O**, from the aircraft card at the top left during a flight, or from the second line of the menu. Back returns to the page you came from. Filter by skill or type. Choose **Fly** to keep your conditions or **Suggested** to try the recommended wind. **Demo** flies the selected stock aircraft. **Workshop** lets you edit your own copy.

Choose **Challenges** for a scored flight. Try a spot landing with Alouette, circle in a thermal with Sillage, or race around the pylons with Étincelle. Each run uses the stock model and repeatable conditions. The stars and personal bests stay in this browser and travel with your backup. Changing units only changes how scores are displayed.

![The hangar with ten models and the handling notes for Sillage](docs/hangar.jpg)

| What to practise | Aircraft |
| --- | --- |
| The first circuit and repeated landings | Alouette, the trainer |
| Gentle hand launches and gliding | Mésange, a light foam motor glider, or Sillage, a motor glider |
| Rolls, knife-edge flight and hovering | Flèche for aerobatics, Tourbillon for 3D flight |
| Different wing layouts | Raie, a delta, and Ritournelle, a biplane |
| Two motors and no rudder | Rafale 4S, then the much faster Rafale 6S |
| Energy management | Épervier, a warbird, Étincelle, a pylon racer, or Percheron, a heavy tug |

## Try slope soaring

Press **O**, choose **Sillage** and press ↓ twice to reach **Site**. Press → to select **Slope**, then Enter to return to the actions. Choose **Demo** to watch the glider work the ridge without power. To fly it yourself, choose **Suggested** and press Enter to launch. Follow the ridge in front of you, turning into wind at each end. Watch the birds to find the lift.

![Sillage soaring along the ridge with zero throttle, a positive climb rate and the hilltop landing marker on the map](docs/ridge.jpg)

The pilot stands on a grassy ridge 62 m above the valley. Height is relative to the pilot, so it can go negative. The variometer replaces distance and reads in m/s or ft/s. A positive value means the model is climbing. Set ridge wind separately from field wind. Its reference height is 2 m above the crest. Try a ten-leg race, a height task or a spot landing on the hilltop. Mésange, Sillage, Raie and Étincelle can fly here. Models that need a runway always use the field.

Run `npm run slope` to check the airflow, five minutes of unpowered flight and the demo landings. `node tests/slope.mjs --map` prints the wind profile.

## Make it yours

- **Language, workshop, credits → Language & units** in the menu switches between English, Français, Deutsch, Español and Italiano. The first visit follows the browser. Choose metres or feet and m/s, km/h or mph independently. Applying restarts the flight. The solver and exported model files retain their original units.
- Change aircraft, wind, gusts, sound, pilot location and field of view in the menu. Training reduces control throws and turns off turbulence. It gives you calm air at the field and keeps your wind setting on the slope. Damage is a separate setting.
- The workshop changes span, centre of gravity, ballast, propeller, battery and current limits. Compare calculated stall speed, glide ratio and static thrust, then save locally or export JSON. These are engineering estimates for fictional models. See [measurements and limitations](SOURCES.md).
- Add the site to your home screen where supported. Wait for the offline indicator under Install & offline before disconnecting. A new language needs a connection the first time you use it in a build. Versions are cached as a set. The game has no analytics, accounts or third-party requests. The [GitHub Pages host](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) logs network addresses for security. Profiles and logs stay in this browser. Export them from Radio & controls before clearing site data.

## Help shape the next flight

**Add an aircraft.** Start from the closest JSON model in `avions/`. Give it a new category and an original shape and paint scheme. Define its geometry, mass distribution and controls, add handling notes in five languages, then generate the thumbnail. The [aircraft checklist](CONTRIBUTING.md#add-an-aircraft) covers test flights and the conventions used by the solver.

**Roadmap.** We want to confirm more transmitter and browser combinations, refine first-flight guidance from pilot feedback and extend handling tests with reproducible measurements. These are priorities for discussion.

[Report a problem or propose an aircraft](https://github.com/altipio/altipio-rc/issues/new/choose). Without a GitHub account, reply to the person who shared the link. Include your device, controls and what happened. Please keep profiles and backups private.

## Support

Altipio RC is free and stays free. If you would like to help it grow, you can [support the project on Tipeee](https://www.tipeee.com/altipio). Supporters who agree are thanked by name in the credits of the game.

## Run locally

Use Node.js 22.19 or newer. From a clean checkout run the following commands.

```sh
npm ci
npm run build
npm start
```

Open [the local server](http://localhost:4173/). WebGL 2 is required. Press a key or tap to enable sound if the browser blocks it. For hosting, serve the contents of `dist/` over HTTPS at any directory depth. The static ZIP has the site at its root. It includes the MIT license and renderer credits. Opening the HTML file directly bypasses browser features needed for flight.

## Checks and development

- `npm test` checks the language catalogues, radio, touch, audio, flight dynamics, reference forces, landing cases, circuits and reproducible flight recovery.
- `npm run after` checks the crash report, takeoff prompts, stick mode, recovery on a second thread and five TV languages.
- `npm run hangar` checks keyboard, transmitter, touch and TV navigation. `npm run challenges` flies all the challenges and checks the score screens.
- `npm run pages` exercises a project subdirectory, the demo, saved language and units, offline restart, workers and audio. `npm run displays` exercises all five languages. `npm run offline` simulates incomplete and complete updates. Set `CHROME` to a local Chrome executable if needed.
- `npm run credits` checks the support line and the names in the credits, with the keyboard, the mouse, touch and a TV remote. `npm run share` checks the share button, its links and the sharing sheet of phones.
- `npm run static` also tests HTTPS with Python 3 and OpenSSL. `npm run axes` tests four-axis navigation without buttons. `npm run mobile` includes the touch, TV, backup and controller suites.
- `npm run check:public` reviews paths, binary assets, common private data patterns and network calls. `npm run archive` builds a release ZIP with the system zip utility.
- `node banc.mjs --avion avions/alouette.json --scenario scenarios/depart.json` produces CSV. Input and column names stay in French for compatibility.

See [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and [Changelog](CHANGELOG.md). Code, models, scenery and sound synthesis are available under the [MIT License](LICENSE). The renderer includes Three.js. See [NOTICE](NOTICE) and its [license](notices/three.txt).
