from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

reference = Image.open(sys.argv[1]).convert('RGB').crop((0, 0, 2560, 1362))
implementation = Image.open(sys.argv[2]).convert('RGB')
if implementation.size != (2560, 1362):
    raise ValueError(f'Expected same viewport, got {implementation.size}')
out = Path(sys.argv[3])
out.parent.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 22)
canvas = Image.new('RGB', (2560, 721), '#ffffff')
draw = ImageDraw.Draw(canvas)
draw.text((14, 7), 'Reference (document content differs)', fill='#222222', font=font)
draw.text((1294, 7), 'ChalkViewPDF (actual packaged app)', fill='#222222', font=font)
canvas.paste(reference.resize((1280, 681), Image.Resampling.LANCZOS), (0, 40))
canvas.paste(implementation.resize((1280, 681), Image.Resampling.LANCZOS), (1280, 40))
canvas.save(out)
focused = Image.new('RGB', (2560, 288), 'white')
draw = ImageDraw.Draw(focused)
draw.text((14, 3), 'Reference toolbar', fill='#222222', font=font)
focused.paste(reference.crop((0, 20, 2560, 104)), (0, 32))
draw.text((14, 124), 'App toolbar: larger touch targets; annotations/save removed; selection/presentation added', fill='#222222', font=font)
focused.paste(implementation.crop((0, 0, 2560, 128)), (0, 160))
focused.save(out.with_name(out.stem + '-toolbar.png'))
