"""Build 50 state geometries and the District of Columbia in the world map plane.

Inputs: public/data/world.json from build_world.py, and Natural Earth 1:10m
Admin 1 States, Provinces v5.1.1 (public domain). English and Chinese labels
are adapted from the same Natural Earth file. No city coordinates are embedded.
https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip

Extract the archive in .work/data/, then run python3 scripts/build_us.py.
"""

import argparse
import json
from collections import Counter
from itertools import combinations
from pathlib import Path

import numpy as np
import shapefile
import shapely as geo
from pyproj import Transformer
from shapely.geometry import LineString, MultiLineString, Point, shape

from world_projection import PROJECTION

CODES = set("""
AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT
NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY
""".split())

# Correct mixed-script names and keep the originals available to search.
SIMPLIFIED = {'NE': '内布拉斯加州', 'WV': '西弗吉尼亚州'}
TRADITIONAL = {'IN': '印第安納州', 'ME': '緬因州'}
ALIASES = {
    'CA': ['加州'], 'DC': ['Washington DC', 'Washington, D.C.', '华盛顿特区', '華盛頓特區'],
    'HI': ['Hawaiʻi'], 'IA': ['爱荷华州'], 'MA': ['麻州'], 'NY': ['New York State'],
    'PA': ['宾州', '賓州'], 'TX': ['德克萨斯州', '德州'],
    'WA': ['Washington State'], 'WV': ['西维吉尼亚州'],
}


def read_path(path):
    """The atlas stores SVG rings in absolute coordinates with even-odd fill."""
    lines = []
    for ring in path.rstrip('Z').split('Z'):
        coords = [tuple(map(float, pair.split(','))) for pair in ring[1:].split()]
        lines.append(coords + [coords[0]])
    return geo.build_area(MultiLineString(lines))


def source_areas(path, project):
    if path.with_suffix('.VERSION.txt').read_text().strip() != '5.1.1':
        raise ValueError('Expected Natural Earth Admin 1 v5.1.1')
    fields = ['adm0_a3', 'iso_3166_2', 'postal', 'name', 'name_zh', 'name_zht',
              'latitude', 'longitude', 'adm1_code']
    records = {}
    areas = {}
    with shapefile.Reader(str(path)) as source:
        for row in source.iterRecords(fields=fields):
            if row.adm0_a3 != 'USA':
                continue
            code = row.postal
            assert row.iso_3166_2 == 'US-' + code and code not in records
            records[code] = row
            area = shape(source.shape(row.oid).__geo_interface__)
            areas[code] = geo.transform(area, project, interleaved=False)
    assert records.keys() == CODES and len(records) == 51
    return records, {key: areas[key] for key in sorted(areas)}


def neighbours(areas):
    """Track shared lines, excluding single-point contacts at Four Corners."""
    return {(a, b) for a, b in combinations(areas, 2)
            if areas[a].intersects(areas[b]) and areas[a].intersection(areas[b]).length > 0}


def shore_links(areas, frame):
    """Extend a shared edge to the coast only where the overview added land."""
    coverage = geo.coverage_union_all(areas)
    seen, shared = set(), set()
    for area in areas:
        vertices = set(map(tuple, geo.get_coordinates(area)))
        shared.update(vertices & seen)
        seen.update(vertices)
    tips = shared & set(map(tuple, geo.get_coordinates(coverage)))
    shore = frame.boundary
    geo.prepare(coverage)
    geo.prepare(frame)
    for coord in sorted(tips):
        point = Point(coord)
        if not frame.contains(point):
            continue
        link = geo.shortest_line(point, shore)
        if link.length < 0.00001 or coverage.contains(link.interpolate(0.5, normalized=True)):
            continue
        a, b = np.asarray(link.coords)
        # Cross by a small amount to avoid rounding a line just short of a join.
        yield LineString([a, b + (b - a) * .001])


def fit_to_world(regions, frame):
    """Build one shared topology. Only the coast comes from the world layer."""
    # 1. Keep state borders coincident, protecting the smallest district.
    areas = geo.set_precision(geo.set_precision(list(regions.values()), .001), 0)
    assert geo.coverage_is_valid(areas)
    states = np.flatnonzero(np.array(list(regions)) != 'DC')
    areas[states] = geo.coverage_simplify(areas[states], .60, simplify_boundary=False)
    assert geo.coverage_is_valid(areas)

    # 2. Node all intersections at once. Source polygons own their original
    # land. The closest source gets a small sliver changed by generalisation.
    lines = [*geo.boundary(areas), frame.boundary, *shore_links(areas, frame)]
    faces = geo.get_parts(geo.polygonize([geo.union_all(lines)]))
    samples = geo.point_on_surface(faces)
    inside = geo.contains(frame, samples)
    owners = geo.STRtree(areas).nearest(samples[inside])
    faces = faces[inside]
    fitted = {key: geo.coverage_union_all(faces[owners == i]) for i, key in enumerate(regions)}
    assert geo.coverage_is_valid(list(fitted.values()))
    return fitted


def encode(fitted, frame):
    """Drop collinear shore intersections except where state borders meet."""
    # 3. Every original world vertex and every shared line junction survives.
    counts = Counter(v for p in fitted.values() for v in set(map(tuple, geo.get_coordinates(p))))
    keep = set(map(tuple, geo.get_coordinates(frame)))
    keep.update(v for v, n in counts.items() if n > 1)

    def number(v):
        # Retain sub-metre precision at new coast intersections.
        return str(v).removesuffix('.0')

    def path(ring):
        vertices = [xy for xy in list(ring.coords)[:-1] if xy in keep]
        assert len(vertices) >= 3
        return 'M' + ' '.join(number(x) + ',' + number(y) for x, y in vertices) + 'Z'

    return {key: ''.join(path(ring) for p in geo.get_parts(area)
                         for ring in (p.exterior, *p.interiors)) for key, area in fitted.items()}


def view_bounds(code, region, inverse):
    """Select complete components for the camera without moving any island."""
    parts = geo.get_parts(region)
    samples = geo.point_on_surface(parts)
    lon, lat = inverse.transform(geo.get_x(samples), -geo.get_y(samples))
    if code == 'AK':  # Aleutian components across ±180° remain in full bounds.
        visible = lon < 0
    else:  # Hawaii's main islands, excluding the distant northwestern chain.
        visible = (lon > -161) & (lat < 23)
    return list(geo.total_bounds(parts[visible]))


def make_node(row, original, region, path, project, inverse):
    code = row.postal
    point = [round(float(v), 3) for v in project(row.longitude, row.latitude)]
    assert region.contains(Point(point)) and original.contains(Point(point)), code
    primary = max(geo.get_parts(region), key=lambda part: part.area)
    circle = geo.maximum_inscribed_circle(primary, tolerance=min(.15, primary.length / 2000))
    label = [round(v, 4) for v in circle.coords[0]]
    anchor = Point(label)
    assert primary.contains(anchor) and original.contains(anchor), code
    zh = SIMPLIFIED.get(code, row.name_zh)
    tc = TRADITIONAL.get(code, row.name_zht)
    terms = [code, row.iso_3166_2, row.name_zh, row.name_zht, *ALIASES.get(code, [])]
    node = dict(id='world:US:' + code, parentId='world:US', name=row.name,
                names={'zh-CN': zh, 'zh-TW': tc},
                aliases=[t for t in dict.fromkeys(terms) if t not in (row.name, zh, tc)],
                sourceId=row.adm1_code, point=point, labelPoint=label,
                radius=round(primary.boundary.distance(anchor), 4),
                geometry=path, bounds=list(region.bounds))
    if code in ('AK', 'HI'):
        node['viewBounds'] = view_bounds(code, region, inverse)
        assert geo.box(*node['viewBounds']).contains(anchor)
    return node


def build(source, world, output, projection=PROJECTION):
    forward = Transformer.from_crs('EPSG:4326', projection, always_xy=True)
    inverse = Transformer.from_crs(projection, 'EPSG:4326', always_xy=True)

    def project(lon, lat):
        x, y = forward.transform(lon, lat, errcheck=True)
        return x, -np.asarray(y)

    entries = json.loads(world.read_text(encoding='utf-8'))['nodes']
    frame = read_path(next(p['geometry'] for p in entries if p['id'] == 'world:US'))
    records, regions = source_areas(source, project)
    paths = encode(fit_to_world(regions, frame), frame)

    # 4. Verify the serialized shapes, not just the intermediate geographies.
    saved = {key: read_path(path) for key, path in paths.items()}
    polygons = list(saved.values())
    assert all(geo.is_valid(polygons)) and geo.coverage_is_valid(polygons)
    assert neighbours(saved) == neighbours(regions)
    closure = frame.symmetric_difference(geo.coverage_union_all(polygons)).area
    assert closure < .00001, closure
    nodes = [make_node(records[k], regions[k], saved[k], paths[k], project, inverse) for k in saved]
    nodes.sort(key=lambda p: p['name'])
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(nodes, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{len(nodes)} areas, {len(neighbours(saved))} shared borders, '
          f'{closure:.6g} km² closure error, {output.stat().st_size:,} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path,
                        default=Path('.work/data/ne_10m_admin_1_states_provinces.shp'))
    parser.add_argument('--world', type=Path, default=Path('public/data/world.json'))
    parser.add_argument('--output', type=Path, default=Path('.work/us.json'))
    parser.add_argument('--projection', default=PROJECTION, help='Must match the world projection, in km')
    args = parser.parse_args()
    build(args.source, args.world, args.output, args.projection)
