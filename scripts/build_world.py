"""Build the projected world layer from licensed sources, offline.

Natural Earth 1:10m Admin 0 v5.1.1 (public domain): Map Units, Countries,
and Scale Rank Minor Islands.
https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_map_units.zip
https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip
https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_scale_rank_minor_islands.zip

Coast detail in the Pearl River estuary and around Taiwan is adapted from
Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026), CTAmap v2 (CC BY 4.0)
https://doi.org/10.5281/zenodo.22179207
https://creativecommons.org/licenses/by/4.0/

Extract the three Natural Earth archives and place T2026_prefecture.gpkg in
.work/data, then run python3 scripts/build_world.py from the project root.
Every geometry is expressed in projected kilometres, positive y pointing down.
"""

import argparse
import json
import sqlite3
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapefile
import shapely as geo
from shapely.geometry import Point, box, shape

from world_projection import forward, inverse, MAX_LATITUDE, NORTH, SOUTH

# Travel destinations use ISO 3166-1 alpha-2 codes plus XK for Kosovo.
# Keep the expected inventory explicit so upstream changes cannot drop a place.
DESTINATIONS = frozenset("""
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS
MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU
RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ
UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW
""".split())

# A map unit can be a part of a territory, e.g. England in GB. The enhanced
# ISO field groups most units. Keep other areas as unlabelled context.
CODES = {'TWN': 'TW', 'NJM': 'SJ', 'KNX': 'KR', 'KNZ': 'KP', 'PFA': 'CN'}

# Prefer short familiar map names. Native names and official variants remain
# searchable. Everything else comes directly from NE's multilingual fields.
SHORT_NAMES = {
    'AE': ('United Arab Emirates', '阿联酋', '阿聯'),
    'AX': ('Åland Islands', '奥兰群岛', '奧蘭群島'),
    'CC': ('Cocos (Keeling) Islands', '科科斯群岛', '科科斯群島'),
    'CN': ('China', '中国', '中國'),
    'CX': ('Christmas Island', '圣诞岛', '聖誕島'),
    'CZ': ('Czechia', '捷克', '捷克'),
    'HK': ('Hong Kong', '香港', '香港'),
    'KP': ('North Korea', '朝鲜', '北韓'),
    'KR': ('South Korea', '韩国', '南韓'),
    'MN': ('Mongolia', '蒙古', '蒙古'),
    'MO': ('Macau', '澳门', '澳門'),
    'PS': ('Palestine', '巴勒斯坦', '巴勒斯坦'),
    'SJ': ('Svalbard and Jan Mayen', '斯瓦尔巴和扬马延', '斯瓦巴和揚馬延'),
    'TR': ('Türkiye', '土耳其', '土耳其'),
    'TW': ('Taiwan', '台湾', '臺灣'),
    'US': ('United States', '美国', '美國'),
    'YT': ('Mayotte', '马约特', '馬約特'),
}

EXTRA_ALIASES = {
    'AE': ['UAE'], 'CD': ['DR Congo', 'DRC', '刚果金', '剛果金'],
    'CG': ['Congo-Brazzaville', '刚果布', '剛果布'], 'CI': ['Côte d’Ivoire'],
    'GB': ['UK', 'Britain', 'Great Britain'], 'KR': ['韓國'],
    'MO': ['Macao'], 'NL': ['Holland'], 'TL': ['Timor-Leste'],
    'TW': ['台灣'], 'US': ['USA', 'United States of America'],
}


def project(lon, lat):
    x, y = forward.transform(lon, lat)
    return x, -np.asarray(y)


def tag(record):
    if record.ADM0_A3 == 'UMI':
        return 'UM'
    if record.ISO_A2_EH == '-99' and record.ADM0_ISO in ('SOM', 'CYP'):
        return {'SOM': 'SO', 'CYP': 'CY'}[record.ADM0_ISO]
    return CODES.get(record.GU_A3, record.ISO_A2_EH)


def polygons(geom):
    """Discard only zero-area artefacts, e.g. the self-touch in EGY's source ring."""
    if not geom.is_valid:
        geom = geo.make_valid(geom)
    if geom.geom_type in ('Polygon', 'MultiPolygon'):
        return geom
    return geo.union_all([polygons(g) for g in geo.get_parts(geom)
                          if g.geom_type in ('Polygon', 'MultiPolygon', 'GeometryCollection')])


def read_natural_earth(folder):
    def layer(name):
        file = folder / ('ne_10m_admin_0_' + name)
        if file.with_suffix('.VERSION.txt').read_text().strip() != '5.1.1':
            raise ValueError(f'Unexpected version for {file}')
        return shapefile.Reader(str(file.with_suffix('.shp')))

    groups = defaultdict(list)
    names = {}
    with layer('map_units') as units:
        for record in units.iterRecords():
            code = tag(record)
            key = code if code in DESTINATIONS else 'context'
            data = shape(units.shape(record.oid).__geo_interface__)
            groups[key].append(polygons(data))
            if code == record.ISO_A2 or code not in names:
                names[code] = record

    # Use the grouped destination's name, e.g. United Kingdom instead of England.
    subunits = {'KAB', 'BRI', 'CSI', 'IOA', 'ATC', 'CLP', 'CYN', 'CNM', 'SOL'}
    with layer('countries') as countries:
        for record in countries.iterRecords():
            key = tag(record)
            if key in DESTINATIONS and record.GU_A3 not in subunits:
                names[key] = record
    # The higher-detail scale-rank layer includes atolls omitted by the map
    # units layer. Keep those small parts for close views. The same layer
    # subdivides MA/EH geometry into MAX, B19 and B28 units. Group these
    # using the EH codes in Natural Earth's v5.1.1 Disputed Areas ISO_A2_EH
    # attribute to match the GeoNames city list. No new borders are drawn.
    extras = {'TKL': 'TK', 'KIR': 'KI', 'TUV': 'TV', 'MHL': 'MH',
              'FSM': 'FM', 'COK': 'CK'}
    extra_groups = defaultdict(list)
    with layer('scale_rank_minor_islands') as detail:
        for record in detail.iterRecords():
            key = extras.get(record.sr_gu_a3)
            if record.sr_gu_a3 in ('MAR', 'SAH'):
                key = {'MAX': 'MA', 'B19': 'EH', 'B28': 'EH'}[record.sr_brk_a3]
            if key:
                data = shape(detail.shape(record.oid).__geo_interface__)
                extra_groups[key].append(polygons(data))
    assert extra_groups.keys() == set(extras.values()) | {'MA', 'EH'}
    combined = geo.union_all(groups['MA'] + groups['EH'])
    detailed = geo.union_all(extra_groups['MA'] + extra_groups['EH'])
    assert combined.equals(detailed)
    groups.update(extra_groups)
    assert groups.keys() - {'context'} == DESTINATIONS
    return {key: geo.coverage_union_all(parts) for key, parts in groups.items()}, names


def refine_coasts(groups, source):
    """Adopt finer land outlines near HK, MO and TW without changing groups."""
    with sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True) as db:
        query = """SELECT 区划码, geom FROM T2026_prefecture
                   WHERE substr(区划码,1,2) IN ('44','71','81','82') ORDER BY 区划码"""
        cta = {}
        for code, blob in db.execute(query):
            # GeoPackage header, little endian, EPSG:4326, four envelope coordinates.
            assert blob[:8] == bytes.fromhex('47500003e6100000')
            cta[code] = geo.from_wkb(blob[40:])

    # Both sources meet along this window, with edges inside either land or
    # water and coastline crossings at shared points. No synthetic shoreline.
    delta = geo.union_all([area for key, area in cta.items() if key.startswith('44')])
    window = box(113.09658608865782, 21.65, 114.85958793412696, 23.3)
    assert delta.symmetric_difference(groups['CN']).intersection(window.boundary).length < 1e-8
    groups['CN'] = polygons(groups['CN'].difference(window))
    groups['estuary'] = polygons(delta.intersection(window))
    groups['HK'] = cta['810000']
    groups['MO'] = cta['820000']

    # Match nearby full source islands, retaining remote Natural Earth
    # components that have no equivalent in the detail layer.
    base = groups['TW']
    matched = [g for g in geo.get_parts(cta['710000']) if g.distance(base) < 0.5]
    remaining = [g for g in geo.get_parts(base) if g.distance(cta['710000']) > 0.5]
    groups['TW'] = geo.union_all(matched + remaining)

    # Retain the detail of the facing Natural Earth coastline at an island
    # zoom. Rejoin this temporary section after coverage simplification.
    strait = box(116.2, 22.3, 124, 27.95)
    groups['strait'] = polygons(groups['CN'].intersection(strait))
    groups['CN'] = polygons(groups['CN'].difference(strait))


def simplify(groups):
    """Simplify each shared edge only as far as its smaller neighbour allows.

    Treat water as an additional polygon. At each step a smaller territory is
    removed from the simplification group, protecting its entire boundary.
    Tiny islands thus keep their coastline even beside a much bigger neighbour.
    """
    keys = sorted(groups)
    # Clip at Web Mercator's finite edge, keeping the main Antarctic coast.
    groups['AQ'] = polygons(groups['AQ'].intersection(box(-180, -MAX_LATITUDE, 180, MAX_LATITUDE)))
    projected = [geo.transform(groups[k], project, interleaved=False) for k in keys]
    # Round all neighbours to the same 1 m grid, including the two coastal seams.
    shapes = geo.set_precision(geo.set_precision(projected, 0.001), 0)
    assert all(geo.is_valid(shapes)) and geo.coverage_is_valid(shapes)
    original = dict(zip(keys, shapes))
    extent = box(-20100, -20100, 20100, 20100)
    water = extent.difference(geo.coverage_union_all(shapes))
    assert water.is_valid
    # Keep finer coastlines near the estuary and along the strait for close views.
    limits = {'US': 0.70, 'GL': 2.2, 'MO': 0, 'HK': 0.022, 'TW': 0.16, 'estuary': 0.08, 'strait': 0.38}
    targets = np.array([limits.get(k, min(8, area.area**0.5 / 194))
                        for k, area in zip(keys, shapes)])
    for tolerance in [0.022, 0.08, 0.16, 0.38, 0.7, 1.25, 2.2, 3.3, 4.6, 6.4, 8]:
        active = np.flatnonzero(targets >= tolerance)
        topology = geo.coverage_simplify([*shapes[active], water], tolerance,
                                         simplify_boundary=False)
        shapes[active] = topology[:-1]
        water = topology[-1]
    assert all(geo.is_valid(shapes)) and geo.coverage_is_valid(shapes)
    output = dict(zip(keys, shapes))
    for layer in (output, original):
        layer['CN'] = geo.coverage_union_all([layer['CN'], layer.pop('estuary'), layer.pop('strait')])
    return output, original


# Geographic windows select complete components for the default camera. Remote
# components remain in the destination's full geometry, hit targets and bounds.
# In particular, the antimeridian splits FJ, KI, NZ, RU, UM and the US.
FOCUS = {
    'AS': (-171.2, -14.7, -170.35, -14),
    'AU': (112, -44, 154.5, -9),
    'CK': (-160, -22, -159.4, -21),
    'CR': (-86.5, 7.6, -82, 12),
    'EC': (-82, -6, -75, 2),
    'FJ': (176, -19.5, 180, -15.5),
    'FR': (-6, 40, 10, 52),
    'GB': (-9, 49, 2.5, 61),
    'GQ': (8, 0, 12, 5),
    'GS': (-39, -56, -34, -53),
    'IO': (72.25, -7.6, 73, -7),
    'JP': (122, 24, 146, 46),
    'KI': (172, -3.5, 177.5, 4),
    'MP': (144.8, 14, 146, 15.75),
    'MU': (57, -21, 58, -19.8),
    'NC': (163, -23, 168.5, -19),
    'NZ': (165, -48, 179, -34),
    'PF': (-152.5, -18.5, -148, -15),
    'PN': (-130.2, -25.2, -130, -25),
    'PW': (134, 6.5, 135, 8.5),
    'RU': (19, 40, 180, 83),
    'SC': (55, -5, 56, -4),
    'SJ': (10, 73.9, 34, 81),
    'TF': (68, -50, 71, -48),
    'UM': (-163, 5, -162, 7),
    'US': (-126, 24, -66, 50),
    'ZA': (16, -36, 34, -20),
}


def focused_parts(code, geom):
    parts = geo.get_parts(geom)
    if code in FOCUS:
        west, south, east, north = FOCUS[code]
        points = geo.point_on_surface(parts)
        xs, ys = inverse.transform(geo.get_x(points), -geo.get_y(points))
        parts = parts[(west <= xs) & (xs <= east) & (south <= ys) & (ys <= north)]
    assert len(parts), code
    return parts


def num(value):
    return f'{value:.2f}'.rstrip('0').rstrip('.')


def path(geom):
    # Supplying every ring independently preserves islands and holes with
    # the even-odd winding rule supported by SVG and Canvas Path2D.
    def ring_path(ring):
        return 'M' + ' '.join(num(x) + ',' + num(y) for x, y in list(ring.coords)[:-1]) + 'Z'

    return ''.join(ring_path(r) for p in geo.get_parts(geom) for r in [p.exterior, *p.interiors])


def grid_path():
    def line(points):
        return 'M' + ' '.join(f'{float(x):.1f},{float(y):.1f}' for x, y in
                              (project(lon, lat) for lon, lat in points))

    meridians = [line([(lon, -MAX_LATITUDE), (lon, MAX_LATITUDE)]) for lon in range(-180, 181, 15)]
    parallels = [line([(-180, lat), (180, lat)]) for lat in range(-75, 76, 15)]
    return ''.join(meridians + parallels)


def make_place(code, geom, source, record):
    parts = focused_parts(code, geom)
    primary = max(parts, key=lambda g: g.area)
    circle = geo.maximum_inscribed_circle(primary, tolerance=min(0.3, primary.length / 5000))
    point = [round(x, 4) for x in circle.coords[0]]
    assert primary.contains(Point(point)) and source.contains(Point(point)), code
    radius = round(primary.boundary.distance(Point(point)), 4)

    defaults = record.NAME_EN, record.NAME_ZH, record.NAME_ZHT
    en, zh, tc = SHORT_NAMES.get(code, defaults)
    variants = [code, record.ISO_A3_EH, *defaults, *EXTRA_ALIASES.get(code, [])]
    aliases = [a for a in dict.fromkeys(variants) if a and a not in (en, zh, tc, '-99')]
    assert en and zh and tc and radius > 0, code
    node = dict(id='world:' + code, parentId='world:root', name=en,
                names={'zh-CN': zh, 'zh-TW': tc}, aliases=aliases,
                point=point, labelPoint=point, radius=radius,
                geometry=path(geom), bounds=list(geom.bounds))
    if code in FOCUS:
        node['viewBounds'] = list(geo.total_bounds(parts))
    return node


def build(folder, ctamap, output):
    groups, names = read_natural_earth(folder)
    refine_coasts(groups, ctamap)
    simplified, original = simplify(groups)
    keys = sorted(simplified)
    packed = geo.set_precision([simplified[key] for key in keys], 0.01)
    assert all(geo.is_valid(packed)) and geo.coverage_is_valid(packed)
    assert len(DESTINATIONS) == 250
    areas = dict(zip(keys, packed))
    assert set(areas) == DESTINATIONS | {'context'}
    width = round(forward.transform(180, 0)[0], 2)
    height = round(forward.transform(0, MAX_LATITUDE)[1], 2)
    frame = [-width, round(project(0, NORTH)[1], 2), width, round(project(0, SOUTH)[1], 2)]
    root = dict(id='world:root', name='World', names={'zh-CN': '世界', 'zh-TW': '世界'},
                point=[0, 0], bounds=[-width, -height, width, height], viewBounds=frame)
    places = [make_place(code, areas[code], original[code], names[code]) for code in sorted(DESTINATIONS)]
    atlas = dict(nodes=[root, *sorted(places, key=lambda node: node['name'])],
                 grid=grid_path(), land=path(areas['context']))
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_text(json.dumps(atlas, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{len(places)} destinations, {geo.count_coordinates(packed):,} vertices, {output.stat().st_size:,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=Path('.work/data'))
    parser.add_argument('--ctamap', type=Path)
    parser.add_argument('--output', type=Path, default=Path('public/data/world.json'))
    args = parser.parse_args()
    build(args.source, args.ctamap or args.source / 'T2026_prefecture.gpkg', args.output)
