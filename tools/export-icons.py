"""Export the square master image without changing its aspect ratio."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
master = Image.open(root / 'resources/chalkviewpdf.png').convert('RGBA')
if master.width != master.height:
    raise SystemExit('Icon master is not square; rerun render-icon.cjs instead of stretching it.')
sizes = [(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 256)]
for name in ('chalkviewpdf.ico', 'chalkviewpdf-document.ico'):
    target = root / 'resources' / name
    master.save(target, format='ICO', sizes=sizes)
    with Image.open(target) as icon:
        assert set(sizes) == icon.ico.sizes()
print('Exported application and PDF icons in 9 sizes without stretching.')
