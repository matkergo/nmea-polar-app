# Notes V1

This base is intentionally simple and ready to run the interface.

## What works

- Electron desktop app.
- Serial / TCP / UDP / replay input.
- Raw NMEA sentence display.
- Sentence counters by type.
- Minimal parsing for MWV, RMC, and VTG.
- AIS sentence detection.
- Manual MMSI selection.
- MMSI to polar CSV association.
- Bilinear TWA/TWS interpolation.
- Target speed, performance percentage, and delta calculation.
- Fleet map with tracks, vectors, waypoint display, and selected/rabbit targets.

## V2 AIS work

Standard `!AIVDM` payloads must be decoded from AIS 6-bit ASCII. The V1 code has the integration point in `src/nmea/parser.js`, function `parseAis`.

Priority AIS fields:

- Message type 1/2/3: MMSI, SOG, COG, position, heading.
- Message type 5: MMSI, vessel name, call sign, dimensions.

## Testing without hardware

Use the `Replay` source, choose `test-replay.nmea` or one of the demo files under `data/`, then connect.

The lightweight test replay may omit checksums to make offline testing easier.
