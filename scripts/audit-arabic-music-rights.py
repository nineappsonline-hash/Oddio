#!/usr/bin/env python3
"""Audit Yemeni genre corpus before any Oddio commercial training.
Open article ≠ license grant for copyrighted underlying audio.
No audio downloads. Report metadata and exact license statements only.
"""
import json,urllib.request,pathlib,sys
urls=["https://zenodo.org/api/records/19543208","https://api.mendeley.com/datasets/4dz97g6kyx/versions/1"]
report={"resource":"YMGD Yemeni genres","reason":"1150 Arabic Yemeni 30s clips across 5 expert-labeled genres",
        "state":"review_required","sources":[],"commercialAudioUseVerified":False}
for url in urls:
 try:
  req=urllib.request.Request(url,headers={"User-Agent":"Oddio-Arabic-Music-License-Audit/1.0","Accept":"application/json"})
  with urllib.request.urlopen(req,timeout=25) as r:data=json.loads(r.read(4*1024*1024))
  if "zenodo.org" in url:
   metadata=data.get("metadata") or {}
   files=data.get("files") or []
   report["sources"].append({"url":url,"status":"ok",
      "title":metadata.get("title"),"license":metadata.get("license"),
      "access":metadata.get("access_right"),"rights":metadata.get("rights"),
      "fileCount":len(files),"fileMetadata":[{"key":f.get("key"),"size":f.get("size")} for f in files[:12]]})
   license_info=metadata.get("license")
   license_id=(license_info.get("id","") if isinstance(license_info,dict) else str(license_info)).lower()
   # Even if the record is CC BY, third-party recordings need rights confirmation.
   report["datasetLicenseId"]=license_id
  else:
   report["sources"].append({"url":url,"status":"ok",
       "title":data.get("name"),"license":data.get("license"),
       "description":str(data.get("description",""))[:300]})
 except Exception as e:report["sources"].append({"url":url,"status":"unavailable","reason":str(e)[:220]})
report["nextStep"]="Only train on recordings after verifying specific rights and consent from recording owners."
out=pathlib.Path("artifacts/oddio-arabic-rights");out.mkdir(parents=True,exist_ok=True)
(out/"ymgd-rights-audit.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False,indent=2))
