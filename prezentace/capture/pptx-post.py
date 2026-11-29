"""Dokončení PowerPointu z build-pptx.cjs: přechody (Morph na počítadle pacientů, jinak prolnutí) a automatické
spuštění videí. pptxgenjs ani jedno neumí. Použití: python3 pptx-post.py ClinicFlow-prezentace.pptx"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

deck = Path(sys.argv[1])
morph = json.loads(Path(str(deck) + ".morph.json").read_text())[1:]  # přechod se kreslí při vstupu na slide

MORPH = ('<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
         '<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">'
         '<p:transition spd="slow" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" p14:dur="1600">'
         '<p159:morph option="byObject"/></p:transition></mc:Choice>'
         '<mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>')
FADE = '<p:transition spd="med"><p:fade/></p:transition>'


def autoplay(spid: str, ms: int) -> str:
    return (
        '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
        '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>'
        '<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>'
        '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>'
        '<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
        '<p:par><p:cTn id="5" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="afterEffect">'
        '<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
        f'<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="6" dur="{ms}" fill="hold"/>'
        f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:cmd>'
        '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>'
        '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>'
        '</p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>'
        '</p:nextCondLst></p:seq>'
        f'<p:video><p:cMediaNode vol="80000"><p:cTn id="7" fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/>'
        f'</p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cMediaNode></p:video>'
        '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'
    )


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    with zipfile.ZipFile(deck) as z:
        z.extractall(root)
    for f in sorted((root / "ppt/slides").glob("slide*.xml"), key=lambda p: int(re.findall(r"\d+", p.name)[0])):
        n = int(re.findall(r"\d+", f.name)[0])
        x = f.read_text(encoding="utf-8")
        if "<p:transition" in x or "<p:timing" in x:
            continue
        add = MORPH if n in morph else FADE
        m = re.search(r'<p:cNvPr id="(\d+)"[^>]*>(?:(?!</p:cNvPr>).)*</p:cNvPr>\s*<p:cNvPicPr>(?:(?!</p:nvPicPr>).)*<a:videoFile r:link="(rId\d+)"', x, re.S)
        if m:
            rels = (f.parent / "_rels" / (f.name + ".rels")).read_text(encoding="utf-8")
            target = re.search(rf'Id="{m.group(2)}"[^>]*Target="([^"]+)"', rels) or re.search(rf'Target="([^"]+)"[^>]*Id="{m.group(2)}"', rels)
            media = (f.parent / target.group(1)).resolve()
            sec = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(media)],
                                       capture_output=True, text=True).stdout or 10)
            add += autoplay(m.group(1), int(sec * 1000))
        x = x.replace("</p:clrMapOvr>", "</p:clrMapOvr>" + add, 1)
        f.write_text(x, encoding="utf-8")
    out = deck.with_suffix(".tmp.pptx")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        ct = root / "[Content_Types].xml"
        z.write(ct, "[Content_Types].xml")
        for p in sorted(root.rglob("*")):
            if p.is_file() and p != ct:
                z.write(p, p.relative_to(root).as_posix(), compress_type=zipfile.ZIP_STORED if p.suffix == ".mp4" else zipfile.ZIP_DEFLATED)
    shutil.move(out, deck)
Path(str(deck) + ".morph.json").unlink()
print("přechody a autoplay hotové:", deck)
