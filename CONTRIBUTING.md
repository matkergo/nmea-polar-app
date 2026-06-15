# Contributing

Thanks for helping improve NMEA Polar App.

## Development

```bash
npm install
npm start
```

Run the lightweight syntax check before opening a pull request:

```bash
npm run check
```

## Pull requests

- Keep changes focused and describe the user-visible behavior.
- Include replay data or a short test note when changing NMEA parsing, AIS handling, polar interpolation, or map rendering.
- Do not commit local runtime files such as `data/config.json` or `data/boats.json`.

## Data and privacy

Replay files can contain positions, MMSI values, timestamps, and vessel names. Only commit sample data that is synthetic, public, or explicitly cleared for redistribution.
