# Builds the bottle label + neck band textures (colour + gold mask) used by bottle.py
import random, os
from PIL import Image, ImageDraw, ImageFont
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
F = lambda n: os.path.join(HERE, n)
G = (214, 172, 98)

# main body label 1000x820
W, H = 1000, 820
lab = Image.new('RGB', (W, H), (13, 10, 9)); mask = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(lab); m = ImageDraw.Draw(mask)
random.seed(3); px = lab.load()
for i in range(30000):  # paper fibre
    x = random.randrange(W); y = random.randrange(H); v = random.randint(-5, 7); r, g, b = px[x, y]
    px[x, y] = (max(0, r + v), max(0, g + v), max(0, b + v))
for (o, w) in ((22, 7), (42, 2)):
    d.rounded_rectangle((o, o, W - o, H - o), radius=36, outline=G, width=w); m.rounded_rectangle((o, o, W - o, H - o), radius=36, outline=255, width=w)
pf = ImageFont.truetype(F('PlayfairDisplay-900Italic.ttf'), 196); ms = ImageFont.truetype(F('Montserrat-600.ttf'), 40)
pf2 = ImageFont.truetype(F('PlayfairDisplay-900Italic.ttf'), 170)
def ctext(y, txt, font, sp=0):
    ws = [font.getlength(c) for c in txt]; tw = sum(ws) + sp * (len(txt) - 1); x = (W - tw) / 2
    for c, w in zip(txt, ws): d.text((x, y), c, font=font, fill=G); m.text((x, y), c, font=font, fill=255); x += w + sp
ctext(78, 'Liverpool', pf)
ctext(338, 'CONCERT · CUVÉE', ms, sp=10)
d.line((250, 412, 750, 412), fill=G, width=2); m.line((250, 412, 750, 412), fill=255, width=2)
ctext(440, '1+1', pf2)
ctext(690, 'BRUT  ·  SAMSUN', ms, sp=14)
lab.save(F('label.png')); mask.save(F('label_mask.png'))

# neck band 1800x200, wraps once around the neck, LIVERPOOL centred at u=.5 (faces the camera)
W, H = 1800, 200
nb = Image.new('RGB', (W, H), (13, 10, 9)); nm = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(nb); m = ImageDraw.Draw(nm)
for y0 in (14, 180):
    d.rectangle((0, y0, W, y0 + 6), fill=G); m.rectangle((0, y0, W, y0 + 6), fill=255)
f = ImageFont.truetype(F('Montserrat-600.ttf'), 86)
txt = 'LIVERPOOL  ·  CONCERT  ·  '
ws = [f.getlength(c) for c in txt]; sp = (W - sum(ws)) / len(txt); x = 0
for c, w in zip(txt, ws): d.text((x, 46), c, font=f, fill=G); m.text((x, 46), c, font=f, fill=255); x += w + sp
shift = int(W / 2 - (sum(ws[:9]) + sp * 8) / 2)
Image.fromarray(np.roll(np.array(nb), shift, axis=1)).save(F('neck.png'))
Image.fromarray(np.roll(np.array(nm), shift, axis=1)).save(F('neck_mask.png'))
print('labels ok')
