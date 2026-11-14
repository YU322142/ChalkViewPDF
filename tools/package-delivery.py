"""Collect verified runtime and clean public source; never export local profiles."""
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_DIRS = ['app', 'ui', 'vendor', 'resources', 'tests', 'tools', 'licenses']
PUBLIC_FILES = ['package.json', 'package-lock.json', 'README.md', 'README.txt',
                'BUILDING.txt', 'LICENSE', 'THIRD_PARTY_NOTICES.txt', 'CHANGELOG.md',
                'CONTRIBUTING.md', 'RELEASE_NOTES.md', '.gitignore', '.gitattributes']
FFMPEG_SOURCE = 'ThirdParty-FFmpeg-Electron-45.3.2-Source.zip'

def public_files():
    files = [ROOT / name for name in PUBLIC_FILES]
    for directory in PUBLIC_DIRS:
        for file in (ROOT / directory).rglob('*'):
            if file.is_file() and not file.is_symlink() and '__pycache__' not in file.parts:
                if file.name != 'reader.ico' and file.suffix != '.pyc':
                    files.append(file)
    return sorted(set(files))

def archive(target, base, files, prefix):
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for file in sorted(files):
            if file.is_file() and not file.is_symlink():
                z.write(file, str(Path(prefix) / file.relative_to(base)))
    with zipfile.ZipFile(target) as z:
        assert z.testzip() is None, target
    print(f'{target.name}: {target.stat().st_size:,} bytes; verified', flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--stage-only', type=Path)
    parser.add_argument('--output', type=Path, default=ROOT.parents[1] / 'outputs')
    args = parser.parse_args()
    if args.stage_only:
        destination = args.stage_only.resolve()
        destination.mkdir(parents=True, exist_ok=True)
        if any(destination.iterdir()):
            raise SystemExit('Source destination must be a new empty directory.')
        for file in public_files():
            target = destination / file.relative_to(ROOT)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(file, target)
        print(f'Staged {len(public_files())} public files at {destination}')
        return
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    version = json.loads((ROOT / 'package.json').read_text(encoding='utf8'))['version']
    prefix = f'ChalkViewPDF-{version}'
    runtime = ROOT / 'release' / 'win-unpacked'
    assert (out / FFMPEG_SOURCE).is_file(), 'Publish corresponding FFmpeg source with binaries.'
    with zipfile.ZipFile(out / FFMPEG_SOURCE) as z:
        assert z.testzip() is None
    portable = out / f'{prefix}-Portable-x64.zip'
    archive(portable, runtime, runtime.rglob('*'), prefix)
    with zipfile.ZipFile(portable) as z:
        for name in ['ChalkViewPDF.exe', 'resources/app.asar', 'icudtl.dat', 'README.txt',
                     'Demo.pdf', 'LICENSE', 'licenses/SOURCES.md', 'licenses/ffmpeg-LGPL-2.1.txt']:
            assert f'{prefix}/{name}' in z.namelist(), name
        assert all(name.isascii() for name in z.namelist()), 'Runtime filenames must be ASCII.'
    installer = out / f'{prefix}-Setup-x64.exe'
    shutil.copy2(ROOT / 'release' / installer.name, installer)
    source = out / f'{prefix}-Source.zip'
    archive(source, ROOT, public_files(), f'{prefix}-Source')
    shutil.copy2(ROOT / 'README.txt', out / f'{prefix}-README.txt')
    shutil.copy2(ROOT / 'resources/chalkviewpdf.png', out / f'{prefix}-Icon.png')
    for original, label in [('01-reading.png','Reading'), ('04-presentation.png','Presentation'),
                            ('04-presentation-menu.png','PresentationMenu'), ('06-double-page.png','DoublePage')]:
        shutil.copy2(ROOT / 'qa/packaged' / original, out / f'{prefix}-{label}.png')
    checksums = []
    for file in [portable, installer, source, out / FFMPEG_SOURCE]:
        with file.open('rb') as stream:
            checksums.append(f'{hashlib.file_digest(stream,"sha256").hexdigest()}  {file.name}')
    (out / f'{prefix}-SHA256.txt').write_text(chr(10).join(checksums)+chr(10), encoding='utf8')
    print('Delivery complete.', flush=True)

if __name__ == '__main__':
    main()
