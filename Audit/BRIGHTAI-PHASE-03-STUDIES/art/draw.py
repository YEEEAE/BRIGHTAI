from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
size = (768, 512)
layers = []

def layer(name):
    image = Image.new("RGBA", size)
    layers.append((name, image))
    return ImageDraw.Draw(image)

shadow, side, sand, bright = "#392731", "#89503e", "#c48859", "#f0bd78"
brass, glass, light = "#a66d46", "#45736d", "#fadd91"

def paver(draw, x, y, width, depth):
    draw.polygon([(x,y),(x+width,y),(x+width+depth,y+depth),(x+depth,y+depth)],fill=sand)
    draw.line([(x+depth,y+depth),(x+width+depth,y+depth)],fill=shadow)

ground = layer("Wadi path stone and drainage")
for x,y,width in [(347,408,9),(358,400,8),(369,392,7),(379,384,6),(391,376,5)]:
    paver(ground,x,y,width,2)

props = layer("Five architectural equipment signatures")
# Observatory instrument fins and stepped pedestal
for x, y in [(211,145),(218,146),(225,147)]:
    props.polygon([(x-2,y+4),(x+4,y+4),(x+7,y+6),(x+1,y+6)],fill=shadow)
    props.rectangle((x,y-7,x+3,y+3),fill=side)
    props.line((x,y-7,x,y+2),fill=bright)
    props.point((x+2,y-5),fill=glass)
# Communication aerial array
for x,y,h in [(606,117,17),(612,121,13),(617,123,9)]:
    props.line((x,y-h,x,y),fill=shadow,width=2)
    props.line((x-3,y-h+3,x+2,y-h+3),fill=brass)
    props.point((x,y-h),fill=light)
# Majlis shade baffles
for x,y in [(341,209),(346,206),(351,203),(356,201),(361,199)]:
    props.polygon([(x,y),(x+4,y-2),(x+7,y),(x+3,y+2)],fill=bright)
    props.line((x+3,y+2,x+7,y),fill=shadow)
# Ledger register panels
for x,y in [(146,351),(156,353),(166,355)]:
    props.polygon([(x,y-6),(x+6,y-4),(x+6,y+3),(x,y+1)],fill=shadow)
    props.line((x+1,y-4,x+4,y-3),fill=brass)
    props.line((x+1,y-2,x+4,y-1),fill=light)
# Firewall inspection posts
for x,y in [(619,386),(651,386),(617,400),(657,400)]:
    props.rectangle((x,y-9,x+3,y),fill=shadow)
    props.line((x,y-8,x,y-1),fill=bright)
    props.rectangle((x+1,y-8,x+2,y-6),fill=glass)

utility = layer("Underground relays and copper junction")
for x in [313,336,430,453]:
    utility.line((x,449,x,458),fill=shadow,width=5)
    utility.line((x-1,451,x+2,451),fill=brass)
    utility.line((x,453,x,455),fill=light)
utility.rectangle((375,447,393,460),fill=shadow,outline=brass)
utility.line((378,450,390,450),fill=bright)
utility.rectangle((381,453,387,457),fill=glass)
utility.point((384,454),fill=light)

composite = Image.new("RGBA",size)
for name, image in layers:
    image.save(root / "art" / (name + ".png"))
    composite.alpha_composite(image)
composite.save(root / "assets/district-detail.png")

for i, color in enumerate((brass, glass, light, glass), start=1):
    image = Image.new("RGBA",(16,12))
    draw = ImageDraw.Draw(image)
    draw.rectangle((1,3,14,10),fill=shadow)
    draw.rectangle((2,2,13,9),fill=side)
    draw.line((2,2,13,2),fill=sand)
    draw.rectangle((5,4,10,7),fill=color)
    image.save(root / "art" / f"relay-{i}.png")
