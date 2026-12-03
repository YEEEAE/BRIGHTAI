"""Register the five facility silhouettes and prepare source cels for Aseprite."""
from PIL import Image, ImageDraw, ImageChops
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "assets"
W, H = 768, 512
# Vertices traced against the original 1536 x 1024 painting.
facilities = {
    "risk": [(18,262),(76,244),(127,244),(139,211),(176,192),(254,183),(303,193),(346,209),(336,182),(316,141),(302,94),(310,73),(333,70),(380,85),(423,122),(459,173),(471,202),(459,218),(429,222),(442,246),(463,247),(468,225),(479,226),(482,244),(502,244),(514,209),(524,215),(524,243),(559,231),(572,235),(552,252),(583,255),(607,273),(615,307),(535,319),(413,330),(278,352),(144,341),(42,318)],
    "chat": [(965,260),(983,214),(1005,187),(1051,171),(1131,158),(1143,167),(1131,197),(1138,226),(1177,229),(1214,223),(1214,165),(1223,164),(1225,221),(1250,224),(1299,209),(1300,157),(1314,150),(1315,143),(1327,144),(1327,119),(1345,112),(1363,131),(1357,158),(1342,162),(1343,184),(1397,186),(1445,202),(1485,225),(1505,301),(1470,323),(1392,332),(1318,330),(1247,312),(1181,304),(1127,304),(1034,295),(973,281)],
    "human": [(375,387),(382,361),(447,337),(564,318),(643,311),(693,316),(697,338),(752,338),(775,317),(853,311),(963,324),(1047,347),(1087,377),(1096,450),(1075,465),(1034,463),(1012,491),(944,509),(883,531),(794,544),(681,547),(595,531),(516,512),(491,492),(438,486),(400,463)],
    "ledger": [(1,537),(31,519),(19,493),(185,485),(229,497),(251,508),(351,495),(417,523),(439,560),(510,585),(553,627),(570,708),(546,747),(562,784),(486,810),(374,798),(299,807),(195,787),(119,803),(22,780),(0,797)],
    "firewall": [(859,688),(879,650),(924,629),(951,568),(1035,558),(1070,532),(1155,528),(1175,507),(1449,500),(1476,522),(1492,575),(1535,585),(1535,778),(1476,820),(1371,829),(1302,822),(1202,837),(1118,824),(1038,811),(950,798),(883,779)],
}
def native(path):
    return Image.open(path).convert("RGB").resize((W,H),Image.Resampling.LANCZOS).quantize(colors=112,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).convert("RGBA")
world = native(ROOT / "originals/environment.png")
world.save(OUT / "world.webp",lossless=True)
layers = {}
taken = Image.new("L",(W,H))
for name, vertices in facilities.items():
    mask = Image.new("L",(W,H))
    ImageDraw.Draw(mask).polygon([(x//2,y//2) for x,y in vertices],fill=255)
    mask=ImageChops.subtract(mask,taken)
    taken=ImageChops.lighter(taken,mask)
    cel=world.copy()
    cel.putalpha(mask)
    layers[name]=cel
    bounds=mask.getbbox()
    x0,y0,x1,y1=bounds
    world.crop((max(0,x0-10),max(0,y0-10),min(W,x1+10),min(H,y1+10))).save(OUT / (name+"-study.webp"),lossless=True)
for name,top,bottom in [('horizon',0,110),('grounds',110,418),('utilities',418,H)]:
    mask=Image.new("L",(W,H))
    ImageDraw.Draw(mask).rectangle((0,top,W-1,bottom-1),fill=255)
    cel=world.copy()
    cel.putalpha(ImageChops.subtract(mask,taken))
    layers[name]=cel
order=['horizon','grounds','utilities',*facilities]
flat=Image.new("RGBA",(W,H))
for name in order:
    cel=layers[name]
    flat.alpha_composite(cel)
    clean=Image.new('RGBA',(W,H))
    clean.paste(cel,mask=cel.getchannel('A'))
    clean.save(OUT/(name+'.png'),optimize=True)
assert flat.tobytes()==world.tobytes()
section=native(ROOT/'originals/section.png')
for name,top,bottom in [('surface',0,185),('services',185,345),('bedrock',345,512)]:
    layer=section.crop((0,top,W,bottom))
    # Exterior plum is the key. Preserve enclosed dark details inside the plates.
    sample=layer.copy()
    mask=Image.new('L',layer.size)
    mask.putdata([255 if r<66 and g<44 and b<68 else 0 for r,g,b,_ in sample.getdata()])
    for edge in [(0,0),(W-1,0),(0,layer.height-1),(W-1,layer.height-1)]:
        if mask.getpixel(edge)==255: ImageDraw.floodfill(mask,edge,128)
    layer.putalpha(mask.point(lambda p:0 if p==128 else 255))
    layer.save(OUT/(name+'.png'),optimize=True)
(ROOT/'evidence/registration.json').write_text(json.dumps({'native':[W,H],'paletteLimit':112,'compositePixelMismatch':0,'worldLayers':order,'sourcePolygons':facilities},indent=2))
