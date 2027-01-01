from PIL import Image,ImageOps,ImageDraw
from pathlib import Path
import os
out=Path(os.environ['AUDIT_OUT']); source=out/'screens/local'
slugs=['governance-lab','governance-lab-input-policy','governance-lab-approval-review']
sheet=Image.new('RGB',(960,760),'#10120d'); draw=ImageDraw.Draw(sheet)
for i,r in enumerate(slugs):
    p=source/f'{r}__default__320.png'; img=Image.open(p).convert('RGB'); draw.text((i*320+8,7),r,fill='white');sheet.paste(img.crop((0,0,320,min(738,img.height))),(i*320,22))
sheet.save(out/'screens'/'public-contact-sheet.png')

img=Image.open(source/'governance-lab-input-policy__default__320.png').convert('RGB').crop((0,0,320,1150))
d=ImageDraw.Draw(img); d.line((0,844,320,844),fill='#ffff00',width=3);d.rectangle((5,818,174,841), fill='#151817');d.text((8,823),'First viewport: 844px',fill='#ffff00');d.rectangle((0,1057,320,1110),outline='#ffff00',width=3)
img.save(out/'screens'/'governance-lab-input-policy__default__320__annotated.png')
