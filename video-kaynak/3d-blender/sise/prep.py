# crop rendered bottle PNGs to their alpha bbox and save web versions next to the reels HTML
import sys
from PIL import Image
src_pat, dst_dir, H = sys.argv[1], sys.argv[2], int(sys.argv[3])
for sd in 'LR':
    im = Image.open(src_pat % sd).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 255 if v > 6 else 0)
    x0, y0, x1, y1 = a.getbbox()
    im = im.crop((x0, y0, x1, y1))
    w = round(im.size[0] * H / im.size[1])
    im = im.resize((w, H), Image.LANCZOS)
    im.save(f'{dst_dir}/bottle_{sd}.png', optimize=True)
    print(sd, (x0, y0, x1, y1), im.size, round(im.size[0] / im.size[1], 4))
