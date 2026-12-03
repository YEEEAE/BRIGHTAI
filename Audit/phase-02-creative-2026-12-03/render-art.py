"""Original concept raster masters. Run with Python and Pillow."""
from PIL import Image, ImageDraw
from pathlib import Path
from random import Random

OUT = Path(__file__).parent / "assets"
OUT.mkdir(exist_ok=True)
PALETTES = {
    "city": ("#17132a", "#342447", "#77505f", "#c28776", "#f0bc87", "#b683ec", "#65cfaa"),
    "campus": ("#102a29", "#204340", "#54736a", "#ad9a75", "#e1c595", "#edac65", "#a7d6ae"),
    "atlas": ("#181225", "#302143", "#655181", "#9e7eae", "#e2c2a9", "#ba91ff", "#78d5b6"),
}


def scene(kind, compact=False, state=0):
    w, h = (216, 184) if compact else (384, 224)
    im = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(im)
    bg, dark, shade, mid, light, spark, signal = PALETTES[kind]
    rng = Random(73)
    cx, cy = w // 2, h // 2 + 16
    d.rectangle((0, 0, w, h), fill=bg)
    for y in range(10, h, 12):
        for x in range(9, w, 12):
            if rng.random() > .24:
                d.point((x, y), fill=dark)

    def p(x, y, z):
        return cx + x - y, cy + (x + y) // 2 - z

    def box(x, y, z, a, b, t, colors=(light, mid, shade)):
        top, right, left = colors
        faces = [
            [(x,y,z+t),(x+a,y,z+t),(x+a,y+b,z+t),(x,y+b,z+t)],
            [(x+a,y,z+t),(x+a,y+b,z+t),(x+a,y+b,z),(x+a,y,z)],
            [(x,y+b,z+t),(x+a,y+b,z+t),(x+a,y+b,z),(x,y+b,z)]
        ]
        for vertices, color in zip(faces, (top,right,left)):
            d.polygon([p(*v) for v in vertices], fill=color)

    def path(coords, color, width=1):
        d.line([p(*v) for v in coords], fill=color, width=width)

    def building(x, y, a, b, t):
        box(x-2,y-2,0,a+4,b+4,4,(shade,dark,dark))
        box(x,y,4,a,b,t)
        for dx in range(4, a-3, 5):
            path([(x+dx,y+b,8),(x+dx,y+b,t)],dark,2)
            if dx % 3:
                path([(x+dx,y+b,t-2),(x+dx,y+b,t)],spark)
        box(x+2,y+2,t+4,a-4,b-4,2,(mid,shade,dark))

    if kind == "city":
        d.ellipse((cx-82,9,cx-18,73),fill=mid)
        for i in range(10,62,7):
            d.line((cx-80,i,cx-18,i), fill=shade)
        d.polygon([(0,100),(w//5,68),(w//3,83),(w//2,53),(w,90),(w,h),(0,h)],fill=dark)
        size = 77 if compact else 97
        box(-size//2,-size//2,-10,size,size,10,(shade,dark,dark))
        for x,y,a,b,t in [(-32,-34,23,20,21),(0,-36,22,20,59),(-33,-4,21,24,38),(2,-6,28,25,19),(-4,23,35,15,12)]:
            building(x,y,a,b,t)
        for x in range(-36,32,8):
            box(x,38,0,4,3,9,(spark,shade,dark))
        path([(-37,21,1),(-9,21,1),(-9,-15,1),(-2,-15,1)],signal,2)
        path([(31,23,1),(31,-23,1),(23,-23,1)],spark,2)
    elif kind == "campus":
        d.rectangle((0,cy-28,w,cy+75),fill=dark)
        box(-46,-45,-14,93,90,14,(mid,shade,dark))
        box(-34,-27,0,70,60,2,(shade,dark,bg))
        box(-25,-17,2,43,35,1,("#477973",shade,dark))
        for x,y,a,b,t in [(-40,-36,69,13,12),(-40,-19,12,47,19),(21,-19,18,36,17),(-22,24,55,12,11)]:
            building(x,y,a,b,t)
        for x,y in [(-20,-10),(12,-10),(-20,11),(12,11)]:
            box(x,y,3,4,4,6,(signal,shade,dark))
        for x in range(-42,42,4):
            path([(x,41,1),(x,44,1)],light)
        path([(-22,1,3),(16,1,3)],signal,2)
    else:
        offset=8 if state else 0
        for i in range(4):
            z=-21+i*10-(3-i)*offset
            box(-39,-39,z,78,78,4,(shade,dark,mid))
            path([(-35,37,z+4),(36,37,z+4)],spark if i==1 else mid)
            for k in range(-30,36,10):
                path([(k,39,z+2),(k+3,39,z+2)],signal)
        z=13
        for x,y in [(-29,-24),(1,-24),(-29,5),(1,5),(12,22)]:
            box(x,y,z,19,12,6,(light,mid,shade))
            box(x+3,y+2,z+6,12,7,2,(spark,shade,dark))
        for seq in [[(-20,-12,z),(17,-12,z),(17,5,z)], [(-20,17,z),(-20,25,z),(12,25,z)], [(0,-24,z),(0,17,z),(1,17,z)]]:
            path(seq,signal,2)
        for x in (-39,39):
            for y in (-39,39):
                path([(x,y,-19-3*offset),(x,y,z)],mid)
    for _ in range(58):
        x,y = rng.randrange(w),rng.randrange(h)
        if im.getpixel((x,y)) in [Image.new("RGB",(1,1),bg).getpixel((0,0))]:
            d.point((x,y),fill=shade)
    return im


for name in PALETTES:
    scene(name).save(OUT / f"{name}.png", optimize=True)
    scene(name, compact=True).save(OUT / f"{name}-mobile.png", optimize=True)
scene("atlas",state=1).save(OUT / "atlas-section.png", optimize=True)
scene("atlas", compact=True, state=1).save(OUT / "atlas-section-mobile.png", optimize=True)
