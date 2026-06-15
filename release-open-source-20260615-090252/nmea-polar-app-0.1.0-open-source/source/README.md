# NMEA Polar App

Desktop Electron app for sailing performance monitoring from NMEA 0183 and AIS streams.

It can read live NMEA data from serial, TCP, UDP, or replay files, associate a boat MMSI with a polar CSV, and display live target-speed performance.

## Features

- NMEA 0183 input from serial ports, TCP, UDP, or replay files.
- Minimal parsing for `MWV`, `RMC`, and `VTG`.
- AIS sentence detection and routing.
- Synthetic AIS replay support for UI testing.
- Boat/MMSI registry with polar CSV association.
- Bilinear polar interpolation for target speed and performance percentage.
- Fleet map with tracks, vectors, waypoint line, and color-coded performance.

## Development

```bash
npm install
npm start
```

Run a syntax check:

```bash
npm run check
```

## Build a Windows portable app

```bash
npm run dist
```

The generated app is written to `dist/`.

## Demo data

The repository includes sample replay and polar files under `data/`.

Local runtime files are intentionally ignored by Git:

- `data/config.json`
- `data/boats.json`

To start from the included demo settings, copy the example files locally:

```bash
cp data/config.example.json data/config.json
cp data/boats.example.json data/boats.json
```

On Windows PowerShell:

```powershell
Copy-Item data/config.example.json data/config.json
Copy-Item data/boats.example.json data/boats.json
```

## Supported sources

- Serial: configurable COM port and baud rate.
- TCP client: host/IP and port.
- UDP listener: local port.
- Replay: `.nmea`, `.txt`, or `.log` file.

## Polar CSV format

The first column must be `TWA`. The other columns are true wind speed (`TWS`) values in knots.

```csv
TWA,6,8,10,12,14,16,20
30,3.8,4.5,5.1,5.6,5.9,6.1,6.2
40,5.0,5.8,6.4,6.9,7.2,7.4,7.5
```

## AIS status

Full AIS payload decoding is not implemented yet. The current code detects and counts `!AIVDM` / `!AIVDO` sentences and accepts synthetic decoded fields in replay files for UI testing.

For real AIS support, the next step is to implement NMEA 0183 AIS 6-bit payload decoding in `src/nmea/parser.js`.

## License

MIT. See [LICENSE](LICENSE).
