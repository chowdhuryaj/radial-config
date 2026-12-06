# Third-party notices

RaDial uses the following third-party software and fonts. Each keeps its own licence. RaDial itself (firmware and
config page) is private, all rights reserved (LICENSE).


## Shipped with the configuration page (public site)

| Part | Where | Licence |
|---|---|---|
| esptool-js 0.7.1 (Espressif Systems) | `web/vendor/esptool-js.js`, firmware updates from the page | Apache License 2.0 |
| Inter (The Inter Project Authors), weights 400 / 500 / 600, latin subset | `web/fonts/inter-*.woff2` | SIL Open Font License 1.1 (`web/fonts/OFL-Inter.txt`) |
| Space Grotesk (The Space Grotesk Project Authors), weights 500 / 600 / 700, latin subset | `web/fonts/space-grotesk-*.woff2` | SIL Open Font License 1.1 (`web/fonts/OFL-SpaceGrotesk.txt`) |
| JetBrains Mono (The JetBrains Mono Project Authors), weight 500, latin subset | `web/fonts/jetbrains-mono-500.woff2` | SIL Open Font License 1.1 (`web/fonts/OFL-JetBrainsMono.txt`) |

The font files are the unmodified latin subsets packaged by Fontsource 5.3.0.

## Built into the firmware image

| Part | Use | Licence |
|---|---|---|
| ArduinoJson (Benoît Blanchon) | config and serial JSON; also vendored for host tests (`test/vendor/ArduinoJson.h`) | MIT |
| LovyanGFX (lovyan03) | display driver and drawing | FreeBSD (BSD 2-Clause) |
| NimBLE-Arduino (h2zero) | Bluetooth LE keyboard / mouse to a Mac | Apache License 2.0 |
| Adafruit NeoPixel (Adafruit Industries) | the five ring LEDs | GNU LGPL 3.0 |
| Arduino core for ESP32 (Espressif Systems) | runtime, USB (TinyUSB) | GNU LGPL 2.1 (core), MIT (TinyUSB) |
| ESP-IDF (Espressif Systems) | SDK under the Arduino core | Apache License 2.0 |

The two LGPL parts (Adafruit NeoPixel 1.12.x, the Arduino core) are linked statically into the firmware image, unmodified,
at the versions `platformio.ini` pins.

## Used only for development

| Part | Use | Licence |
|---|---|---|
| Unity (ThrowTheSwitch.org) | host test runner | MIT |
| playwright-core (Microsoft) | page robot and overlay tests (`test/page/`, `tools/ahk/`), installed by npm, not shipped | Apache License 2.0 |

## ST7701S panel register sequence (src/hw21.cpp)

The 2.1" dial's ST7701S register values are the "type 5" init sequence from Arduino_GFX
(https://github.com/moononournation/Arduino_GFX, `st7701_type5_init_operations`), which Elecrow's
CrowPanel 2.1" examples use. Arduino_GFX is released under the BSD license. Pin map, timings and the
expander bring-up order follow Elecrow's CrowPanel 2.1" wiki, schematic and RotaryScreen_2_1.ino.
