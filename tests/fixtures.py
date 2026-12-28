from PIL import Image, PngImagePlugin
from pathlib import Path
import struct
p=Path(__file__).parent/'fixtures';p.mkdir(exist_ok=True)
im=Image.new('RGB',(40,30),(230,48,75)); im.paste((28,190,105),(20,0,40,30))
meta=PngImagePlugin.PngInfo();meta.add_text('Author','SYNTHETIC_PRIVATE_CANARY');meta.add_itxt('Comment','local fixture only')
im.save(p/'with_metadata.png',pnginfo=meta)
im.save(p/'plain.png')
ex=Image.Exif();ex[271]='SyntheticCamera';ex[272]='Fixture';ex[315]='PRIVATE_AUTHOR';ex[274]=6;ex[306]='2026:01:01 10:00:00';ex[34853]={1:'N',2:(20,0,0),3:'E',4:(80,0,0)}
im.save(p/'with_metadata.jpg',exif=ex,quality=95)
im.save(p/'progressive.jpg',progressive=True)
im.save(p/'animated.png',save_all=True,append_images=[Image.new('RGB',(40,30),'blue')],duration=50,loop=0)
from PIL import ImageDraw
im=Image.new('RGB',(4000,3000),(233,238,235));d=ImageDraw.Draw(im);d.rectangle((0,0,1999,2999),fill=(230,48,75));d.rectangle((2000,0,3999,2999),fill=(28,190,105));d.text((100,100),'SYNTHETIC TEST IMAGE - NOT PERSONAL DATA',fill='black');meta=PngImagePlugin.PngInfo();meta.add_text('Author','SYNTHETIC_LARGE_PRIVATE_CANARY');im.save(p/'large.png',pnginfo=meta)
