"""Build assets from the repository's existing artwork; no external downloads."""
from pathlib import Path
import json
import sys
from PIL import Image, ImageOps

source = Path(sys.argv[1])
app = Path("ios/App/App/Assets.xcassets")
web = Path("www/brand")
web.mkdir(parents=True, exist_ok=True)
background = (16, 18, 20)

def artwork(name):
    image = Image.open(source / name).convert("RGBA")
    bbox = image.getbbox()
    return image.crop(bbox) if bbox else image

def canvas(image, size, bounds):
    result = Image.new("RGB", size, background)
    mark = ImageOps.contain(image, bounds, Image.Resampling.LANCZOS)
    result.paste(mark, ((size[0]-mark.width)//2, (size[1]-mark.height)//2), mark)
    return result

mark = artwork("glossy-gradient-play-loop-logo.png")
wordmark = artwork("oddio-gradient-play-logo.png")
ImageOps.contain(mark, (256,256), Image.Resampling.LANCZOS).save(web / "play.png")
ImageOps.contain(wordmark, (600,200), Image.Resampling.LANCZOS).save(web / "logo.png")

# Opaque square App Store icon; use the symbol rather than a tiny wordmark.
icon = app / "AppIcon.appiconset"
icon.mkdir(exist_ok=True)
canvas(mark, (1024,1024), (820,820)).save(icon / "OddioIcon.png")
(icon / "Contents.json").write_text(json.dumps({
    "images":[{"filename":"OddioIcon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],
    "info":{"author":"xcode","version":1}
}, indent=2))

splash = app / "Splash.imageset"
splash.mkdir(exist_ok=True)
# Keep the central mark in the safe area of the aspect-fill launch image.
canvas(wordmark, (2732,2732), (800,300)).save(splash / "OddioSplash.png")
(splash / "Contents.json").write_text(json.dumps({
    "images":[{"filename":"OddioSplash.png","idiom":"universal","scale":"1x"}],
    "info":{"author":"xcode","version":1}
}, indent=2))
print("Oddio icon, splash and bundled UI artwork generated.")
