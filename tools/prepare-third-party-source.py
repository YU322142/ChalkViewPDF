"""Package the exact FFmpeg revision and Electron patches gathered during audit."""
from pathlib import Path
import hashlib
import shutil
import zipfile

root = Path(__file__).resolve().parents[1]
audit = root / '.cache' / 'license-audit'
out = root.parents[1] / 'outputs'
out.mkdir(exist_ok=True)
target = out / 'ThirdParty-FFmpeg-Electron-45.3.2-Source.zip'
source = audit / 'ffmpeg-source'
if not source.is_dir():
    raise SystemExit('Obtain the pinned source and apply the Electron patches described in licenses/SOURCES.md first.')
readme = '''FFmpeg corresponding source for Electron 45.3.2 / Windows x64

Chromium version: 156.0.8078.100
FFmpeg repository: https://chromium.googlesource.com/chromium/third_party/ffmpeg/
Base revision: 9db86ce5b5b454dfc96c435f9f0723012980c37f
Electron source/patches: https://github.com/electron/electron/tree/v45.3.2

The ffmpeg/ directory contains the full base snapshot with the four patches
listed in electron/ffmpeg-patches applied in their recorded order. Original
license and copyright files remain intact; this code is not under the app MIT
license. The original patch files and exact DEPS/build args are also included.

The application uses the unmodified official Electron prebuilt ffmpeg.dll.
We did not compile or add codecs. Its SHA256 is recorded in SOURCES.md.
The DLL remains dynamically linked and replaceable. No application license
term prohibits modification or reverse engineering for debugging changes.

Build environment: follow the Electron v45.3.2 source-build instructions at
https://github.com/electron/electron/blob/v45.3.2/docs/development/build-instructions-gn.md
Fetch that exact Electron tag and its DEPS with depot_tools/gclient, then use
the release.gn arguments included here (is_component_ffmpeg = true), generate
the GN build directory and build the //third_party/ffmpeg:ffmpeg target with
autoninja. The Chromium FFmpeg configuration and chromium/scripts build tools
are included in ffmpeg/. Building requires the upstream Windows toolchain,
SDK and Chromium build dependencies; those system tools are not bundled here.

This archive supplies component source and build provenance; it is not an
assertion of bit-for-bit reproduction of upstream signed/release artifacts.
'''
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    z.writestr('README.source.txt', readme)
    for file in sorted(source.rglob('*')):
        relative = file.relative_to(source)
        if file.is_file() and not file.is_symlink() and '.git' not in relative.parts:
            z.write(file, str(Path('ffmpeg') / relative))
    for name in ['electron-DEPS', 'chromium-DEPS', 'ffmpeg-patches']:
        z.write(audit / name, 'electron/' + name)
    for directory in ['ffmpeg-electron-patches', 'electron-build-args']:
        for file in sorted((audit / directory).glob('*')):
            z.write(file, str(Path('electron') / directory / file.name))
    for file in ['licenses/SOURCES.md', 'licenses/ffmpeg-LGPL-2.1.txt']:
        z.write(root / file, Path(file).name)
with zipfile.ZipFile(target) as z:
    assert z.testzip() is None
print(target.name, target.stat().st_size, hashlib.sha256(target.read_bytes()).hexdigest())
