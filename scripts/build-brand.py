"""Generate SpeechOS's LogoAnywhere assets from the existing JD master."""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'public'
source = Image.open(out / 'jdlogo-dark.png').convert('RGBA')
bounds = source.getchannel('A').getbbox()
assert bounds
mask = source.crop(bounds).getchannel('A')
canvas = '#0b0d11'

def mark(color, max_size):
    image = Image.new('RGBA', mask.size, color)
    image.putalpha(mask)
    image.thumbnail(max_size, Image.Resampling.LANCZOS)
    return image

def badge(size, inset, background=canvas):
    tile = Image.new('RGBA', (size, size), background)
    ink = mark('#f1f5f9', (round(size*inset),round(size*inset)))
    tile.alpha_composite(ink, ((size-ink.width)//2,(size-ink.height)//2))
    return tile

mark('#f1f5f9',(128,88)).save(out/'speech-brand-dark.png', optimize=True)
mark('#0f172a',(128,88)).save(out/'speech-brand-light.png', optimize=True)
badge(96,.79).save(out/'speech-favicon.ico', sizes=[(16,16),(32,32),(48,48)])
badge(180,.76).convert('RGB').save(out/'speech-touch.png', optimize=True)
for d in (192,512):
    badge(d,.73).convert('RGB').save(out/f'speech-icon-{d}.png', optimize=True)
badge(512,.61).convert('RGB').save(out/'speech-maskable.png', optimize=True)
badge(1000,.63).convert('RGB').save(out/'speech-avatar.png', optimize=True)
og = Image.new('RGBA',(1200,630),canvas)
draw = ImageDraw.Draw(og)
draw.rounded_rectangle((190,100,1010,530),radius=36,fill='#12151c',outline='#293241',width=2)
ink=mark('#f1f5f9',(212,125))
og.alpha_composite(ink,((1200-ink.width)//2,157))
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
draw.text((600,351),'SpeechOS',anchor='mm',font=ImageFont.truetype(font,74),fill='#f1f5f9')
draw.text((600,436),'Voice-over  /  Dialoog  /  Transcriptie',anchor='mm',font=ImageFont.truetype(font,26),fill='#93c5fd')
og.convert('RGB').save(out/'speech-og.png',optimize=True)
icons=[{'src':f'/speech-icon-{d}.png','sizes':f'{d}x{d}','type':'image/png','purpose':'any'} for d in (192,512)]
icons.append({'src':'/speech-maskable.png','sizes':'512x512','type':'image/png','purpose':'maskable'})
manifest={'name':'SpeechOS','short_name':'SpeechOS','lang':'nl','description':'AI-audiostudio voor voice-over, dialoog en transcriptie.','start_url':'/','display':'standalone','background_color':canvas,'theme_color':canvas,'icons':icons}
(out/'site.webmanifest').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
