"""Generate local test/demo PDFs without including proprietary font programs."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'resources'
OUT.mkdir(exist_ok=True)

im = Image.new('RGB', (1190, 1684), 'white')
d = ImageDraw.Draw(im)
font_path = 'C:/Windows/Fonts/msyh.ttc'
font = lambda size: ImageFont.truetype(font_path, size)
d.line((170, 200, 1020, 200), fill='#666666', width=1)
title = 'ChalkViewPDF 阅读示例'
box = d.textbbox((0, 0), title, font=font(48))
d.text(((1190 - (box[2] - box[0])) / 2, 650), title, fill='#111111', font=font(48))
subtitle = '阅读与逐页放映'
box = d.textbbox((0, 0), subtitle, font=font(32))
d.text(((1190 - (box[2] - box[0])) / 2, 760), subtitle, fill='#444444', font=font(32))
d.text((170, 1190), '连续阅读 · 文字选择开关 · 一键放映', fill='#666666', font=font(26))
cover = ROOT / '.cache' / 'sample-cover.pdf'
cover.parent.mkdir(exist_ok=True)
im.save(cover, 'PDF', resolution=144)

source = ROOT / 'tests' / 'fixtures' / 'text-test.pdf'
if not source.exists():
    source = Path(sys.argv[1])
writer = PdfWriter()
writer.append(PdfReader(cover))
writer.append(PdfReader(source))
writer.add_outline_item('封面：阅读与放映', 0)
writer.add_outline_item('文字、中文与矢量内容', 1)
writer.add_outline_item('横向页面', 2)
writer.add_outline_item('旋转页面', 3)
writer.add_metadata({'/Title': 'ChalkViewPDF 阅读示例', '/Author': 'ChalkViewPDF'})
with (OUT / 'demo.pdf').open('wb') as output:
    writer.write(output)
print(OUT / 'demo.pdf')
