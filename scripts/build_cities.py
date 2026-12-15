"""Build projected, tappable city polygons using the existing atlas's region outlines.

Run from the repo root after build_atlas.py. Inputs in .work/data:
  Cheng et al., CTAmap v2 T2026_prefecture.gpkg, 2026 (CC BY 4.0)
  https://doi.org/10.5281/zenodo.22179207 · https://creativecommons.org/licenses/by/4.0/
  Natural Earth Admin 1 v5.1.1 (public domain)
The city outlines are adapted to fit the atlas's coastlines and boundary choices.
"""
from collections import defaultdict
import json
from pathlib import Path
import sqlite3

import numpy as np
import shapefile
import shapely as geo
from shapely.geometry import Point, MultiLineString, shape
from build_atlas import IN, OUT, project

SOURCE = IN / 'T2026_prefecture.gpkg'
EXTRA = Path(__file__).with_name('additional-places.json')


def read_path(svg):
    """Reconstruct rings with even-odd inclusion, retaining holes and islands."""
    loops = []
    for ring in svg.split('Z'):
        if not ring:
            continue
        points = [tuple(map(float, coord.split(','))) for coord in ring[1:].split()]
        loops.append([*points, points[0]])
    return geo.build_area(MultiLineString(loops))


def geometry_path(geometry):
    # Vertices normally lie on a 10 m grid. Preserve extra precision at intersections
    # with the atlas outline, to avoid nudging the edge of a coastal polygon.
    def number(v):
        return f'{v:.7f}'.rstrip('0').rstrip('.')
    def ring_path(ring):
        return 'M' + ' '.join(number(x) + ',' + number(y) for x, y in list(ring.coords)[:-1]) + 'Z'
    return ''.join(ring_path(r) for poly in geo.get_parts(geometry)
                   for r in [poly.exterior, *poly.interiors])


def cta_polygons():
    with sqlite3.connect(f'file:{SOURCE}?mode=ro', uri=True) as db:
        rows = db.execute('SELECT 区划码, geom FROM T2026_prefecture ORDER BY 区划码')
        for code, blob in rows:
            # GP header, little endian, 4 x float64 envelope, EPSG:4326.
            assert blob[:8] == bytes.fromhex('47500003e6100000')
            yield code, geo.transform(geo.from_wkb(blob[40:]), project, interleaved=False)


def island_polygons(children):
    """Match seats spatially as GeoNames and Natural Earth use different codes."""
    source = shapefile.Reader(str(IN / 'ne_10m_admin_1_states_provinces.shp'))
    result = {}
    for r in source.iterRecords(fields=['adm0_a3']):
        if r.adm0_a3 != 'TWN':
            continue
        raw = shape(source.shape(r.oid).__geo_interface__)
        area = geo.transform(raw, project, interleaved=False)
        matches = [c['id'] for c in children if area.contains(Point(c['point']))]
        assert len(matches) == 1 and matches[0] not in result
        result[matches[0]] = area
    assert len(result) == len(children)
    return [result[c['id']] for c in children]


def shoreline_joins(areas, frame):
    """Split strips between the two datasets where city borders reach the coast.

    Without these short joins, a long contiguous strip between two differently
    generalised outlines can all go to a single city at one end of the strip.
    """
    coverage = geo.coverage_union_all(areas)
    first = set()
    shared = set()
    for area in areas:
        coords = set(map(tuple, geo.get_coordinates(area)))
        shared.update(coords & first)
        first.update(coords)
    tips = shared & set(map(tuple, geo.get_coordinates(coverage)))
    geo.prepare(coverage)
    geo.prepare(frame)
    edge = frame.boundary
    for xy in sorted(tips):
        pt = Point(xy)
        if not frame.contains(pt):
            continue
        link = geo.shortest_line(pt, edge)
        if link.length <= 0.0001 or coverage.contains(link.interpolate(0.5, normalized=True)):
            continue
        # Cross the target edge to ensure a cleanly noded end even at floating precision.
        end = np.asarray(link.coords[-1])
        yield geo.LineString([xy, end + (end - xy) * 0.001])


def partition(areas, frame=None):
    """Node all edges once, assign each face to a source and dissolve shared seams.

    Unclaimed slivers between sources and small offshore islands take the closest
    source polygon. Real enclaves retain the source that contains their surface point.
    """
    edges = list(geo.boundary(areas))
    if frame is not None:
        edges.append(frame.boundary)
        edges.extend(shoreline_joins(areas, frame))
    graph = geo.union_all(edges)
    faces = geo.get_parts(geo.polygonize([graph]))
    samples = geo.point_on_surface(faces)
    if frame is not None:
        inside = geo.contains(frame, samples)
        samples, faces = samples[inside], faces[inside]
    owners = geo.STRtree(areas).nearest(samples)
    output = [geo.coverage_union_all(faces[owners == i]) for i in range(len(areas))]
    assert geo.coverage_is_valid(output) and all(p.is_valid and p.area > 0 for p in output)
    return output


def join_to_region(areas, frame, tolerance):
    # Some adjacent features differ by a few decimal places. Repair the topology
    # before simplifying so both sides of every shared edge always simplify together.
    if not geo.coverage_is_valid(areas):
        areas = partition(geo.set_precision(areas, 0.01))
    simplified = geo.coverage_simplify(areas, tolerance=tolerance)
    snapped = geo.set_precision(geo.set_precision(simplified, 0.01), 0)
    clipped = partition(snapped, frame)
    return geo.coverage_simplify(clipped, tolerance=0.4, simplify_boundary=False)


def serialize(geometry):
    svg = geometry_path(geo.orient_polygons(geometry))
    restored = read_path(svg)
    assert restored.area > 0 and restored.is_valid
    primary = max(geo.get_parts(restored), key=lambda p: p.area)
    circle = geo.maximum_inscribed_circle(primary, tolerance=min(0.15, primary.length / 1000))
    point = [round(v, 4) for v in circle.coords[0]]
    center = Point(point)
    assert primary.contains(center)
    radius = round(center.distance(primary.boundary), 4)
    return dict(geometry=svg, bounds=list(restored.bounds), labelPoint=point, radius=radius), restored


def build():
    entries = {node['id']:node for node in json.loads((OUT / 'china.json').read_text())['nodes']}
    # Also allow building before the new records have been merged into china.json.
    for node in json.loads(EXTRA.read_text()):
        entries.setdefault(node['id'], node)
    regions = [n for n in entries.values() if 'geometry' in n]
    groups = defaultdict(list)
    for n in entries.values():
        if n.get('parentId') and n['parentId'] != 'cn:root':
            groups[n['parentId']].append(n)
    source = dict(cta_polygons())
    output = {}
    for region in regions:
        key = region['id']
        frame = read_path(region['geometry'])
        children = groups[key]
        if len(children) == 1:
            raw = result = [frame]
        elif key == 'cn:71':
            raw = island_polygons(children)
            result = join_to_region(raw, frame, 0.35)
        else:
            codes = [c['id'].split(':')[-1].ljust(6, '0') for c in children]
            assert set(codes) == {code for code in source if code[:2] == key[3:]}
            raw = [source[code] for code in codes]
            result = join_to_region(raw, frame, 1.10)
        restored = []
        for child, area, original in zip(children, result, raw, strict=True):
            record, check = serialize(area)
            assert original.contains(Point(record['labelPoint'])), child['id']
            if len(children) == 1:
                record['geometry'] = region['geometry']
            output[child['id']] = record
            restored.append(check)
            distance = check.distance(Point(child['point']))
            if distance > 0.1:
                print(f"  Source point beyond adapted outline: {child['name']} ({distance:.2f} km)")
        assert geo.coverage_is_valid(restored), key
        delta = frame.symmetric_difference(geo.coverage_union_all(restored)).area
        assert delta < 0.01, (key, delta)
        print(f"{region['name']}: {len(children)} polygons, closure error {delta:.6g} km²")
    assert len(output) == 392 and len(groups['cn:44']) == 21
    data = json.dumps(output, ensure_ascii=False, separators=(',', ':')) + '\n'
    (OUT / 'cities.json').write_text(data)
    print(f'Wrote {len(output)} outlines in {len(data):,} bytes')


if __name__ == '__main__':
    build()
