"""Compile public-domain GIS layers and the curated GeoNames table into map input.
The application only uses the compiled geometry. Run from the repository root.
"""
import csv
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapefile
import shapely as geo
from PIL import Image
from pyproj import Transformer
from shapely.geometry import shape, box, LineString, Point
from shapely.ops import transform, polylabel

IN = Path('.work/data')
OUT = Path('public/data')
OUT.mkdir(exist_ok=True, parents=True)
PROJECTION = '+proj=aea +lat_0=35 +lon_0=105 +lat_1=25 +lat_2=47 +datum=WGS84 +units=km +no_defs'
forward = Transformer.from_crs('EPSG:4326', PROJECTION, always_xy=True)
back = Transformer.from_crs(PROJECTION, 'EPSG:4326', always_xy=True)
REGIONS = {
    code: (number, name, pinyin) for number, code, name, pinyin in
    [line.split() for line in """11 BJ 北京 beijing
12 TJ 天津 tianjin
13 HE 河北 hebei
14 SX 山西 shanxi
15 NM 内蒙古 neimenggu
21 LN 辽宁 liaoning
22 JL 吉林 jilin
23 HL 黑龙江 heilongjiang
31 SH 上海 shanghai
32 JS 江苏 jiangsu
33 ZJ 浙江 zhejiang
34 AH 安徽 anhui
35 FJ 福建 fujian
36 JX 江西 jiangxi
37 SD 山东 shandong
41 HA 河南 henan
42 HB 湖北 hubei
43 HN 湖南 hunan
44 GD 广东 guangdong
45 GX 广西 guangxi
46 HI 海南 hainan
50 CQ 重庆 chongqing
51 SC 四川 sichuan
52 GZ 贵州 guizhou
53 YN 云南 yunnan
54 XZ 西藏 xizang
61 SN 陕西 shaanxi
62 GS 甘肃 gansu
63 QH 青海 qinghai
64 NX 宁夏 ningxia
65 XJ 新疆 xinjiang
71 TW 台湾 taiwan
81 HK 香港 xianggang
82 MO 澳门 aomen""".splitlines()]
}
# Interior targets for irregular shapes. Each candidate is checked after projection.
ANCHORS = {'NM':(112,42.95), 'GS':(100.4,38.95), 'HE':(115.45,38.35),
           'XJ':(85.8,41.7), 'XZ':(88.5,31.6), 'HL':(127.6,47.6),
           'JL':(126.35,43.6), 'LN':(123,41.6), 'SC':(102.8,30.5),
           'GD':(113.05,23.9), 'SN':(108.8,35.3), 'HN':(111.55,27.6),
           'JS':(119.2,33.2), 'YN':(101.3,24.9), 'TW':(120.95,23.7),
           'BJ':(116.35,40.2), 'TJ':(117.42,39.35), 'MO':(113.548,22.191),
           'HK':(114.18,22.42), 'CQ':(107.7,29.95), 'HI':(109.8,19.15)}
PRIORITY = ['XJ','XZ','QH','SC','NM','YN','HL','GD','BJ','SH','SD','GX','HB','HA','HN','GZ','JL','FJ','TW','ZJ','GS','LN','SN','JX','SX','AH','JS','HI','HE','NX','CQ','TJ','HK','MO']
LEGACY = {'HK':['香港特别行政区','香港特別行政區','hongkong'],
          'MO':['澳门特别行政区','澳門特別行政區','macau','macao'],
          'TW':['臺灣','台灣','台湾省']}

def project(x, y, *_):
    x, y = forward.transform(x, y)
    return (x, -np.asarray(y))

def xy(lon, lat):
    return [round(float(a),3) for a in project(lon, lat)]

def num(a):
    return ('%.2f' % a).rstrip('0').rstrip('.')

def path(g):
    if g.is_empty: return ''
    if g.geom_type == 'Polygon':
        return path(g.exterior) + ''.join(path(hole) for hole in g.interiors)
    if hasattr(g, 'geoms'): return ''.join(path(p) for p in g.geoms)
    if g.geom_type == 'Point': return ''
    coords = list(g.coords)
    if g.is_ring: coords = coords[:-1]
    return 'M'+' '.join(num(x)+','+num(y) for x,y in coords)+('Z' if g.is_ring else '')

def compile_nodes():
    provinces, labels = defaultdict(list), defaultdict(list)
    data = shapefile.Reader(str(IN/'ne_10m_admin_1_states_provinces.shp'))
    for r in data.iterRecords(fields=['adm0_a3','iso_3166_2','name_zh','name_zht']):
        if r.adm0_a3 not in ('CHN','TWN','HKG','MAC'): continue
        if r.adm0_a3 == 'CHN':
            code = r.iso_3166_2[3:]
            if code == 'X01~': code = 'HI'
            else: labels[code].extend([r.name_zh,r.name_zht])
        else: code = {'HKG':'HK','MAC':'MO','TWN':'TW'}[r.adm0_a3]
        provinces[code].append(shape(data.shape(r.oid).__geo_interface__))
    # Simplify the shared boundaries as a single valid coverage to avoid visible seams.
    projected = [transform(project, geo.coverage_union_all(provinces[k])) for k in REGIONS]
    assert geo.coverage_is_valid(projected)
    shapes = geo.coverage_simplify(projected, tolerance=1.15)
    # Preserve small coastal islands and peninsulas at the closest camera scales.
    coasts = geo.coverage_simplify(projected, tolerance=1.15, simplify_boundary=False)
    for index, key in enumerate(REGIONS):
        if key in ('HK', 'MO'): shapes[index] = coasts[index]
    assert geo.coverage_is_valid(shapes)
    extent = [round(i,2) for i in geo.total_bounds(shapes)]
    nodes = [dict(id='cn:root', name='中国', point=[0,0], bounds=extent)]
    with open('scripts/places.csv',encoding='utf-8') as f:
        locations = list(csv.DictReader(f))
    assert len(set(c['id'] for c in locations))==len(locations)
    for k, geom, raw in zip(REGIONS, shapes, projected):
        number, name, pinyin = REGIONS[k]
        parts = geo.get_parts(geom)
        main = max(parts, key=lambda p:p.area)
        point = Point(xy(*ANCHORS[k])) if k in ANCHORS else polylabel(main, tolerance=0.25)
        if not geom.contains(point) or not raw.contains(point):
            point = polylabel(main,tolerance=0.05)
        assert raw.contains(point) and geom.contains(point), k
        key = 'cn:'+number
        aliases = list(dict.fromkeys(labels[k]+LEGACY.get(k,[])+[pinyin]))
        center = [round(c,3) for c in point.coords[0]]
        kids = []
        for row in locations:
            if row['region'] != number: continue
            p = xy(float(row['longitude']),float(row['latitude']))
            distance = raw.distance(Point(p))
            if distance > 0.5: print('Coast / extent check', name, row['name'], round(distance,2))
            kids.append(dict(id=key+':'+row['id'], parentId=key, name=row['name'],
                             aliases=[row['alias']] if row['alias'] else [], point=p,
                             sourceId=row['geonames']))
        assert kids
        bounds = [round(i,2) for i in geo.total_bounds([geom]+[Point(c['point']) for c in kids])]
        nodes.append(dict(id=key, parentId='cn:root', name=name, aliases=aliases,
                          legacyIds=[number, k, 'CN-'+k], point=center, bounds=bounds, geometry=path(geom),
                          priority=PRIORITY.index(k)))
        nodes.extend(kids)
    print(len(nodes), 'geographic records, extent in km',extent)
    return nodes, path(geo.coverage_union_all(shapes))

def context_layers():
    # Keep adjacent topography subtle. Cropping the original layers here avoids a live basemap.
    clip = box(33,-4,173,72)
    land = shapefile.Reader(str(IN/'ne_10m_land.shp'))
    chunks=[]
    for item in land.iterShapes(bbox=clip.bounds):
        g=shape(item.__geo_interface__)
        if not g.is_valid: g=geo.make_valid(g)
        a=g.intersection(clip)
        for part in geo.get_parts(a):
            if part.area > 0.012: chunks.append(part)
    base = transform(project, geo.union_all(chunks)).simplify(3.5)
    rivers = shapefile.Reader(str(IN/'ne_10m_rivers_lake_centerlines.shp'))
    flows=[]
    for item in rivers.iterShapeRecords(bbox=(72,15,136,54)):
        if item.record.scalerank>4: continue
        g=shape(item.shape.__geo_interface__).intersection(box(72,15,136,54))
        flows.append(path(transform(project,g).simplify(1.5)))
    lines = [LineString([(lon,lat) for lat in range(-15,85)]) for lon in range(20,191,10)]
    lines += [LineString([(lon,lat) for lon in range(15,195)]) for lat in range(0,90,10)]
    return dict(land=path(base), rivers=''.join(flows), grid=''.join(path(transform(project,l)) for l in lines))

def terrain():
    """Resample a georeferenced, scalar shaded relief grid in the same Albers plane."""
    Image.MAX_IMAGE_PIXELS = 160_000_000
    raster = np.asarray(Image.open(IN/'SR_LR.tif'))
    assert raster.shape == (8100,16200)
    box_km = [-4300,-3000,4300,3000]
    xx,yy = np.meshgrid(np.arange(-4300,4300,2.5)+1.25,np.arange(-3000,3000,2.5)+1.25,sparse=True)
    # Work in strips to keep compiler memory use bounded.
    result=[]
    for strip in np.array_split(yy,48):
        x,y=np.broadcast_arrays(xx,strip)
        lon,lat=back.transform(x.copy(),-y.copy())
        a=(lon+180)*45-0.5
        b=(90-lat)*45-0.5
        j=a.astype(int); i=b.astype(int)
        dx=a-j; dy=b-i
        block=(raster[i,j]*(1-dx)+raster[i,j+1]*dx)*(1-dy)+(raster[i+1,j]*(1-dx)+raster[i+1,j+1]*dx)*dy
        result.append(block.astype(np.uint8))
    Image.fromarray(np.vstack(result)).save(OUT/'relief.webp',quality=84,method=5)
    return box_km

if __name__=='__main__':
    entries, outline = compile_nodes()
    entries.extend(json.loads(Path('scripts/additional-places.json').read_text()))
    traditional = json.loads(Path('scripts/names-zh-tw.json').read_text())
    assert set(traditional) == {p['id'] for p in entries}
    for node in entries:
        node['names'] = {'zh-TW': traditional[node['id']]}
    out = dict(nodes=entries,outline=outline,**context_layers(), reliefBounds=terrain())
    (OUT/'china.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
