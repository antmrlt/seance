# Third-party notices

SRT Merger is Copyright (C) 2026 antmrlt, licensed under the GNU General
Public License version 3 (GPL-3.0-only). See `LICENSE`.

The installers bundle the following third-party programs. They are separate
executables, run as external processes, and keep their own licenses.

## FFmpeg (ffmpeg)

- Shipped as `bin/ffmpeg` (`bin/ffmpeg.exe` on Windows), from the
  `ffmpeg-static` npm package (binary release b6.1.1, FFmpeg 6.1.1).
- License: GNU GPL version 3 (GPL build). The full text and the build
  details of the bundled binary are in `licenses/ffmpeg.LICENSE` and
  `licenses/ffmpeg.README`.
- Source code: https://ffmpeg.org/download.html and
  https://github.com/FFmpeg/FFmpeg (the exact commit for each build is
  listed in `licenses/ffmpeg.README`).
- Binary builds: https://github.com/eugeneware/ffmpeg-static/releases

## FFmpeg (ffprobe)

- Shipped as `bin/ffprobe` (`bin/ffprobe.exe` on Windows), from the
  `ffprobe-static` npm package (MIT wrapper).
- License: FFmpeg static builds, GNU GPL. Source code:
  https://ffmpeg.org/download.html and https://github.com/FFmpeg/FFmpeg

FFmpeg is a trademark of Fabrice Bellard, originator of the FFmpeg project.

## Electron and JavaScript dependencies

The app is built on Electron (MIT) and open-source npm packages (React and
others) under permissive licenses (MIT, ISC, BSD, Apache-2.0). Electron's
own notices are in the `LICENSE` and `LICENSES.chromium.html` files next to
the app executable.
