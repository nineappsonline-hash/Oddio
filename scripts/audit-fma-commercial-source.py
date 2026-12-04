#!/usr/bin/env python3
"""FMA license/source feasibility audit, without downloading copyrighted audio.
Inspect per-track commercial/derivative rights AND genre/artist counts.
Endpoint errors are reported, not misrepresented as a successful audit.
"""
import collections,json,urllib.parse,urllib.request,sys,pathlib
OUT=pathlib.Path("artifacts/oddio-fma-license")
OUT.mkdir(parents=True,exist_ok=True)
BASE="https://datasets-server.huggingface.co"
DATASET="benjamin-paine/free-music-archive-small"
def api(path,params):
 url=BASE+path+"?"+urllib.parse.urlencode(params)
 req=urllib.request.Request(url,headers={"User-Agent":"Oddio-Commercial-Genre-License-Audit/1.0"})
 with urllib.request.urlopen(req,timeout=35) as resp:
  return json.loads(resp.read(4*1024*1024))
summary={"source":DATASET,"status":"unverified","totalInspected":0,
         "commercialDerivativeAllowed":0,"genres":{},"languages":{},
         "note":"Dataset metadata is not blanket permission; verify rights per individual track."}
try:
 splits=api("/splits",{"dataset":DATASET})["splits"]
 summary["splits"]=[{"config":s["config"],"split":s["split"],"num_rows":s.get("num_rows")}
                     for s in splits]
 config=splits[0]["config"];split=splits[0]["split"]
 try:
  first=api("/first-rows",{"dataset":DATASET,"config":config,"split":split})
  summary["schemaFeatures"]=[x for x in first.get("features",[]) if x.get("name") in ("license","allow_commercial_use","allow_derivatives","genres")]
 except Exception as e:summary["schemaError"]=str(e)[:200]
 # /rows pages may be limited because the audio field contains bytes;
 # request tiny pages and cap to avoid inadvertent audio bulk retrieval.
 rows=[]
 for offset in (0,500,1000,1500,2000,2500,3000,3500,4000,4500,5000,5500,6000,6500,7000,7500):
  result=api("/rows",{"dataset":DATASET,"config":config,
         "split":split,"offset":offset,"length":20})
  rows += [x["row"] for x in result.get("rows",[])]
  if not result.get("rows"):break
 counter=collections.Counter();languages=collections.Counter();licenses=collections.Counter();examples=[];audioReference=None
 for row in rows:
  summary["totalInspected"]+=1
  licenses[str(row.get("license"))]+=1
  if len(examples)<3:examples.append({k:v for k,v in row.items() if k not in ("audio","url","copyright","tags")})
  commercial=row.get("allow_commercial_use")
  derivatives=row.get("allow_derivatives")
  lic=row.get("license")
  # If API exposes booleans or Yes/No as class labels. Do not infer permission
  # from integer encoding without obtaining the Features class-name mapping.
  if type(commercial) is int and type(derivatives) is int:
   ok=commercial==1 and derivatives==1
  elif isinstance(commercial,bool) and isinstance(derivatives,bool):
   ok=commercial and derivatives
  elif isinstance(commercial,str) and isinstance(derivatives,str):
   ok=commercial.lower()=="yes" and derivatives.lower()=="yes"
  else:ok=False
  if not ok:continue
  summary["commercialDerivativeAllowed"]+=1
  if audioReference is None:
   audio=row.get("audio")
   audioReference={"kind":type(audio).__name__,"keys":list(audio) if isinstance(audio,dict) else [],
     "src":str(audio.get("src",""))[:250] if isinstance(audio,dict) else "",
     "path":str(audio.get("path",""))[:130] if isinstance(audio,dict) else "",
     "count":len(audio) if isinstance(audio,list) else None,
     "firstItemType":type(audio[0]).__name__ if isinstance(audio,list) and audio else None,
     "firstItemSummary":{k:str(v)[:200] for k,v in audio[0].items()} if isinstance(audio,list) and audio and isinstance(audio[0],dict) else str(audio[0])[:200] if isinstance(audio,list) and audio else None}
  for g in row.get("genres") or []:counter[str(g)]+=1
  languages[str(row.get("language") or "unknown")]+=1
 summary["genres"]=dict(counter);summary["languages"]=dict(languages)
 summary["licenseDistribution"]=dict(licenses);summary["metadataExamples"]=examples
 summary["sampleAudioLocator"]=audioReference
 summary["interpretation"]="FMA allow_commercial_use and allow_derivatives are integer 0/1. This audit is a candidate list, not a per-record rights warranty."
 summary["status"]="sampled" if rows else "empty"
 if not rows:raise RuntimeError("No metadata rows")
except Exception as exc:
 summary["status"]="failed_to_verify"
 summary["error"]=type(exc).__name__+": "+str(exc)[:280]
(OUT/"fma-source-audit.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print(json.dumps(summary,ensure_ascii=False,indent=2))
# Inaccessible metadata is not a data source for training.
if summary["status"]!="sampled":sys.exit(2)
