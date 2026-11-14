# Corresponding third-party source

The application uses the unmodified official Electron 45.3.2 Windows x64 runtime. Its FFmpeg DLL remains a separate, replaceable dynamically linked library. The application MIT license does not restrict modification or reverse engineering for debugging modifications to LGPL components.

## FFmpeg

- Runtime: Electron 45.3.2, Chromium 156.0.8078.100.
- Official runtime DLL SHA256: `8d53e5f607e362b5420a165424a5b07d70ff8ab3e5af23be0e790158d8c79235`.
- Chromium DEPS: https://github.com/chromium/chromium/blob/156.0.8078.100/DEPS
- FFmpeg base revision: `9db86ce5b5b454dfc96c435f9f0723012980c37f`.
- Base source: https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/9db86ce5b5b454dfc96c435f9f0723012980c37f/
- Electron patch order: https://github.com/electron/electron/blob/v45.3.2/patches/ffmpeg/.patches
- Electron build configuration: https://github.com/electron/electron/blob/v45.3.2/build/args/release.gn and all.gn in the same directory. The release uses `is_component_ffmpeg = true`.
- Full component source with the four Electron patches applied, original patch files, DEPS, build arguments, licenses and build guidance is supplied as **ThirdParty-FFmpeg-Electron-45.3.2-Source.zip**, alongside the binary release assets on the same release page. It is separately licensed and is not part of the application's MIT grant.

The upstream configuration includes codec support; an open-source copyright license is not a patent clearance. This distribution makes no claim that all possible uses are free of third-party patent or trademark rights.

## Fonts and other resources

The four Liberation Sans fonts are unmodified Liberation Fonts 2.1.5 files under OFL-1.1. The original font files, notices, download URL and hashes are documented in ASSETS.json and ../vendor/pdfjs/LOCAL_CHANGES.md. Their original reserved font names are retained.

PDF.js, CMap, standard-font, ICC, decoder and toolbar-icon license texts accompany their respective files and are reproduced in this directory. Full runtime attribution is in LICENSES.chromium.html. Upstream Electron source is available at https://github.com/electron/electron/tree/v45.3.2; Mozilla PDF.js source is at https://github.com/mozilla/pdf.js/tree/v6.5.438.

Publishing requirement: upload the corresponding FFmpeg source archive with each release using this runtime. Do not advertise that the entire runtime or all bundled resources are MIT-licensed. Original application code and branding alone use the root MIT license.
