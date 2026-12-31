# KIP dashboards for Mermug

Twelve dashboards for [KIP](https://github.com/mxtommy/Kip) 4.8 or later.

| Page | URL ends in | For |
|---|---|---|
| Helm | `#/dashboard/0` | Small tablet at the helm: Freeboard-SK, depth, wind rose, COG, time, waypoint |
| Start | `#/dashboard/1` | Dodger tablet: countdown, distance and time to line, wind rose, time. Needs signalk-racer with both ends of the line set |
| Race | `#/dashboard/2` | Dodger tablet, read from the helm at 12 ft: wind rose, % polar, TWA, time |
| Race data | `#/dashboard/3` | Polar, VMG, angles, heel, waypoint, time, for reading up close |
| Waypoint | `#/dashboard/4` | Wind rose with waypoint marker, bearing, distance, VMG, cross track, ETA, time |
| Wind | `#/dashboard/5` | TWD and TWS trends over 30 min, wind rose, 3 h of TWS |
| Cabin | `#/dashboard/6` | Pixel 4a in landscape above the nav station: tanks, battery, fridge |
| Power | `#/dashboard/7` | Battery, solar, 12 h of current and voltage |
| Anchor | `#/dashboard/8` | Anchor alarm, depth, tide, 12 h of wind |
| Info | `#/dashboard/9` | Time, tide, sun, moon, temperatures, log |
| Diagnostics | `#/dashboard/10` | Alarm zones, N2K and GPS rates, Pi health, sensor batteries |
| Phone | `#/dashboard/11` | Any phone, portrait |

The deck pages have no separate STW, SOG, TWD, TWS, AWA or AWS tiles, because the Garmin displays show those.

## Install

KIP's Upload **replaces the whole active configuration**, so download yours first.

1. KIP → Options → Configurations → Download. Keep `KipConfig.json`.
2. To keep your existing dashboards, `node config/kip/build.mjs --merge KipConfig.json` and use `config/kip/merged-kip.json`.
   Page numbers then shift; the script prints the new ones. Otherwise use `config/kip/mermug-kip.json`.
3. Upload it on the same screen. Devices signed in to the same Signal K login share it; open each at its own page URL.

Change layouts in `build.mjs` and rebuild. `--merge` replaces these pages in place and leaves others alone, so
edits made to these pages inside KIP are lost on the next merge.

## Behavior to know about

- Sailing numbers show `--` about 10 s after data stops. KIP's wind rose does not: it drops to zeros.
- Waypoint numbers need an active destination, set in Freeboard-SK, and Signal K's Course Provider plugin. With none
  set they show `--`, but the marker on the rose (Helm and Waypoint pages) sits on north. Ignore it then.
- The dashed lines on the rose are 30° either side of the apparent wind, about best upwind VMG on the polar in
  6 to 12 kn true. They run nearer 35 to 39° above 16 kn. Change `laylineAngle` in `build.mjs`.
- Tank, battery and temperature tiles hold their last value, because the Bluetooth sensors report slowly.
- `Fuel*`: the main sender reads near zero while the engine is running. Believe it with the key off.
- `Fuel cap (40)` on Diagnostics should read 40 gal. A number in the millions means `@signalk/calibration` is not
  being applied, so tank levels, the bilge and fuel alarms, and RPM are wrong.
