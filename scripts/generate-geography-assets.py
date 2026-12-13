#!/usr/bin/env python3
"""Rebuild reviewed static geography assets using only the Python standard library.
Inputs are vendored; no network, application data, or external executables.
"""
import hashlib
import html
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
CONTENT = json.loads((ROOT / 'src/lib/geography/content.json').read_text())
FEATURES = json.loads((ROOT / 'sources/geografia/cartography.json').read_text())['features']
ADM = dict(zip(['ar','bo','br','cl','co','ec','gy','py','pe','sr','uy','ve'], ['ARG','BOL','BRA','CHL','COL','ECU','GUY','PRY','PER','SUR','URY','VEN']))

def generate_flags():
    ET.register_namespace('', 'http://www.w3.org/2000/svg')
    for country in CONTENT['countries']:
        tree = ET.fromstring((ROOT / 'sources/geografia/vendor/flags' / (country['id'] + '.svg')).read_text())
        stem = Path(country['flag']).stem
        ids = {el.attrib['id']: 'i' + hashlib.sha256((stem + el.attrib['id']).encode()).hexdigest()[:16] for el in tree.iter() if 'id' in el.attrib}
        for parent in tree.iter():
            for child in list(parent):
                if child.tag.split('}')[-1] in ['title', 'desc', 'metadata']:
                    parent.remove(child)
        for el in tree.iter():
            for key, value in list(el.attrib.items()):
                if key == 'id':
                    el.set(key, ids[value])
                elif key.split('}')[-1] == 'label':
                    del el.attrib[key]
                else:
                    if value.startswith('#') and value[1:] in ids:
                        value = '#' + ids[value[1:]]
                    for old, new in ids.items():
                        value = value.replace('url(#' + old + ')', 'url(#' + new + ')')
                    el.set(key, value)
        (ROOT / 'public' / country['flag'].lstrip('/')).write_text(ET.tostring(tree, encoding='unicode') + '\n')

def generate_map(country=None):
    target = next((f for f in FEATURES if country and f['id'] == ADM[country['id']]), None)
    points = [p for poly in target['polygons'] for ring in poly for p in ring] if target else [[-82,-56],[-34,13]]
    minx,maxx = min(p[0] for p in points),max(p[0] for p in points)
    miny,maxy = min(p[1] for p in points),max(p[1] for p in points)
    cx,cy=(minx+maxx)/2,(miny+maxy)/2
    correction=math.cos(math.radians(cy))
    scale=min(530/max(1,(maxx-minx)*correction),390/max(1,maxy-miny))
    def project(p): return ((p[0]-cx)*correction*scale+320,240-(p[1]-cy)*scale)
    pieces=['<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">', '<defs><clipPath id="frame"><rect width="640" height="480" rx="20"/></clipPath></defs>', '<g clip-path="url(#frame)"><path fill="#edf4f2" d="M0 0h640v480H0z"/>']
    for f in FEATURES:
        d=' '.join('M'+'L'.join(f'{x:.2f},{y:.2f}' for x,y in map(project,ring))+'Z' for poly in f['polygons'] for ring in poly)
        fill='#53765c' if f is target else '#d4e2d2' if not target else '#e5e6de'
        pieces.append(f'<path d="{d}" fill="{fill}" stroke="#6d8176" stroke-width="1.1" fill-rule="evenodd"/>')
    # Labels with explicit spacing to keep the small northern countries legible.
    offsets={'GUY':(48,-14),'SUR':(60,6),'FRA':(58,25),'ECU':(-30,-5),'CHL':(-12,0),'URY':(30,18),'PRY':(0,0)} if not country else {}
    occupied=[]
    for f in FEATURES:
        x,y=project(f['label'])
        if not(22<x<618 and 28<y<452):
            # Clip neighboring polygons before placing labels; boundary-vertex
            # averages can fall inside the highlighted country.
            candidates = []
            for poly in f['polygons']:
                clipped = list(map(project, poly[0]))
                for axis, edge, keep_less in [(0,12,False),(0,628,True),(1,24,False),(1,456,True)]:
                    output = []
                    for a,b in zip(clipped,clipped[1:]+clipped[:1]):
                        ain = a[axis] <= edge if keep_less else a[axis] >= edge
                        bin = b[axis] <= edge if keep_less else b[axis] >= edge
                        if ain: output.append(a)
                        if ain != bin:
                            t = (edge-a[axis])/(b[axis]-a[axis])
                            output.append((a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])))
                    clipped = output
                if len(clipped) < 3: continue
                crosses = [(a,b,a[0]*b[1]-b[0]*a[1]) for a,b in zip(clipped,clipped[1:]+clipped[:1])]
                area = sum(c for _,_,c in crosses)
                if abs(area) < 300: continue
                px = sum((a[0]+b[0])*c for a,b,c in crosses)/(3*area)
                py = sum((a[1]+b[1])*c for a,b,c in crosses)/(3*area)
                candidates.append((abs(area),px,py))
            if not country or not candidates: continue
            _,x,y = max(candidates)
        dx,dy=offsets.get(f['id'],(0,0)); tx,ty=x+dx,y+dy
        size=12 if not country else 14
        width=len(f['name'])*size*.52
        # Nearby labels move vertically with a leader rather than overlap.
        for _ in range(12):
            if all(abs(ty-oy)>17 or abs(tx-ox)>(width+ow)/2+5 for ox,oy,ow in occupied): break
            ty+=18
        tx=max(width/2+8,min(632-width/2,tx)); ty=min(458,ty)
        occupied.append((tx,ty,width))
        color='#ffffff' if f is target else '#354c41'
        if abs(tx-x)>8 or abs(ty-y)>8: pieces.append(f'<path d="M{x:.1f},{y:.1f}L{tx:.1f},{ty-6:.1f}" stroke="#71867a" fill="none"/>')
        pieces.append(f'<text x="{tx:.1f}" y="{ty:.1f}" text-anchor="middle" fill="{color}" font-family="sans-serif" font-size="{size}" font-weight="600">{html.escape(f["name"])}</text>')
    if country:
        x,y=project(country['coordinates'])
        pieces.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="8" fill="#fff"/><circle cx="{x:.2f}" cy="{y:.2f}" r="5" fill="#8b3f2c"/>')
    pieces.append('</g><path d="M605 48V22m-5 7 5-7 5 7" stroke="#354c41" stroke-width="2" fill="none"/><text x="605" y="17" fill="#354c41" font-family="sans-serif" font-size="12" text-anchor="middle">N</text></svg>\n')
    name=country['id'] if country else 'south-america'
    (ROOT/'public/geografia/maps'/f'{name}.svg').write_text(''.join(pieces))

if __name__ == '__main__':
    generate_flags()
    generate_map()
    for item in CONTENT['countries']:
        generate_map(item)
    print('Generated 12 flags, 12 country maps and 1 regional map.')
