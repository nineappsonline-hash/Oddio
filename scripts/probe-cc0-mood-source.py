#!/usr/bin/env python3
"""Small, rate-limited access and provenance probe for CC0 mood source.
Does not download audio and respects robots rules.
"""
import json,re,time,urllib.parse,urllib.request,urllib.robotparser
from html.parser import HTMLParser
from pathlib import Path
BASE="https://nullrights.com"
UA="Oddio Research License Probe (single page, no audio)"
rp=urllib.robotparser.RobotFileParser()
rp.set_url(BASE+"/robots.txt")
try:rp.read()
except Exception as e:raise SystemExit("robots.txt unavailable: "+str(e))
pages=["/track/pz0btth5te","/track/xbu6k8xk4o","/artist/Emma_MA"]
class Inspect(HTMLParser):
  def __init__(self):super().__init__();self.links=[];self.scripts=[]
  def handle_starttag(self,tag,attrs):
    attrs=dict(attrs)
    if tag=="a": self.links.append({k:attrs.get(k) for k in ("href","download","title") if attrs.get(k)})
    if tag in ("audio","source"):self.links.append({"media":attrs.get("src"),"tag":tag})
  def handle_data(self,data):
    pass
reports=[]
for page in pages:
  url=BASE+page
  if not rp.can_fetch(UA,url):
    reports.append({"page":page,"allowed":False});continue
  req=urllib.request.Request(url,headers={"User-Agent":UA})
  try:
    with urllib.request.urlopen(req,timeout=15) as response:
      content=response.read(1500000).decode("utf-8",errors="replace")
    p=Inspect();p.feed(content)
    links=[x for x in p.links if "download" in str(x).lower() or "audio" in str(x).lower() or "mp3" in str(x).lower() or "ogg" in str(x).lower()]
    reports.append({"page":page,"allowed":True,"bytes":len(content),
      "has_audio":bool(re.search("audio|mpeg|\.mp3|\.ogg",content,re.I)),
      "media_links":links[:10],"json_ld":bool(re.search("application/ld\\+json",content)),
      "next_data":bool(re.search("__next_f|__NEXT_DATA__",content)),
      "extract":re.findall(r'.{0,100}(?:\.mp3|\.ogg|/api/[^\"< ]+).{0,100}',content,re.I)[:6]})
  except Exception as e:reports.append({"page":page,"error":type(e).__name__,"message":str(e)[:150]})
  time.sleep(1)
out=Path("artifacts/oddio-acoustic-data");out.mkdir(parents=True,exist_ok=True)
(out/"cc0-mood-source-probe.json").write_text(json.dumps(reports,indent=2))
print(json.dumps(reports,indent=2))
