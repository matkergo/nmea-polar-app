# Release package

This project can be distributed as a simple open-source bundle containing:

- the Windows portable `.exe`;
- the application source code;
- demo replay and polar data;
- the MIT license and contribution notes.

Do not include `node_modules/`, `dist/win-unpacked/`, `dist-portable-check/`, or local runtime files such as `data/config.json` and `data/boats.json` in a public source bundle.

Recommended public bundle layout:

```text
nmea-polar-app-0.1.0-open-source/
  NMEA Polar App 0.1.0.exe
  source/
    src/
    data/
    package.json
    package-lock.json
    README.md
    LICENSE
```

Users can run the `.exe` directly, or install dependencies from `source/` with:

```bash
npm install
npm start
```
