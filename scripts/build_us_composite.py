"""Assemble a display-only US Albers map for country and state views.

Run after build_world.py and build_us.py. The world view keeps its Web Mercator
coordinates. Only this sheet moves Alaska and the main Hawaiian islands.
Natural Earth Lakes v5.0.0 (public domain) supplies the five Great Lakes plus
Lake Saint Clair. Extract the source into .work/data/:
https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_lakes.zip

State boundaries: Natural Earth 1:10m Admin 1 v5.1.1 (public domain).
City coordinates: GeoNames cities500, 2026-12-15, CC BY 4.0.
https://creativecommons.org/licenses/by/4.0/
"""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
import shapefile
import shapely as geo
from pyproj import Transformer
from shapely.geometry import Point, box, shape
from shapely.ops import nearest_points

from build_us import read_path
from world_projection import PROJECTION


def albers(meridian, latitude, first, second):
    return (f'+proj=aea +lon_0={meridian} +lat_0={latitude} +lat_1={first} '
            f'+lat_2={second} +datum=WGS84 +units=km +no_defs')


# Coordinates in each of the three local projections, prior to inset placement.
PROJECTIONS = {
    'main': albers(-96, 37.5, 29.5, 45.5),
    'AK': albers(-154, 50, 55, 65),
    'HI': albers(-157, 21, 8, 18),
}
GREAT_LAKES = {'Lake Superior', 'Lake Michigan', 'Lake Huron', 'Lake Erie',
               'Lake Ontario', 'Lake Saint Clair'}


def project(geom, projection, source=PROJECTION):
    transformer = Transformer.from_crs(source, PROJECTIONS[projection], always_xy=True)
    sign = 1 if source == 'EPSG:4326' else -1

    def xy(x, y):
        a, b = transformer.transform(x, sign * np.asarray(y), errcheck=True)
        return a, -np.asarray(b)

    return geo.transform(geom, xy, interleaved=False)


def lakes(file):
    if file.with_suffix('.VERSION.txt').read_text().strip() != '5.0.0':
        raise ValueError('Expected Natural Earth Lakes v5.0.0')
    with shapefile.Reader(str(file)) as source:
        pieces = {r.name: shape(source.shape(r.oid).__geo_interface__)
                  for r in source.iterRecords(fields=['name']) if r.name in GREAT_LAKES}
    assert set(pieces) == GREAT_LAKES
    return project(geo.union_all(list(pieces.values())), 'main', 'EPSG:4326')


def state_shapes(states, water):
    pieces = {}
    for code, node in states.items():
        geom = read_path(node['geometry'])
        if code == 'HI':
            # Keep complete components inside the main-island camera.
            main = box(*node['viewBounds'])
            geom = geo.union_all([g for g in geo.get_parts(geom)
                                  if main.covers(g.representative_point())])
        if code in ('AK', 'HI'):
            # Rejoin the Aleutian islands split by the world map's date line.
            geom = geo.union_all(geo.get_parts(project(geom, code)))
        else:
            geom = project(geom, 'main')
            if geom.intersects(water):
                geom = geom.difference(water)
        assert geom.is_valid and geom.area > 0, code
        pieces[code] = geom
    return pieces


def layout(shapes, target):
    """Pack two insets below the southwest and center the sheet on the world US."""
    mainland = geo.union_all([g for k, g in shapes.items() if k not in ('AK', 'HI')])
    left, top, right, bottom = mainland.bounds
    pad = 48
    x = left - 60
    slots = {}
    for code, size in [('AK', .30), ('HI', 1)]:
        x0, y0, x1, y1 = shapes[code].bounds
        width = (x1 - x0) * size + 2 * pad
        height = (y1 - y0) * size + 2 * pad
        # Reserve room for the entire frame and a clear gutter on all sides.
        coast = mainland.intersection(box(x - pad, top, x + width + pad, bottom))
        bottom = max(bottom, coast.bounds[3] + pad + height)
        slots[code] = (x, width, height, size)
        x += width + pad

    left = slots['AK'][0]
    a, b, c, d = target
    k = min((c - a) / (right - left), (d - b) / (bottom - top))
    dx, dy = (a + c - k * (left + right)) / 2, (b + d - k * (top + bottom)) / 2
    transforms = {'main': (k, dx, dy)}
    insets = {}
    for code, (x, width, height, size) in slots.items():
        x0, y0, _, _ = shapes[code].bounds
        y = bottom - height
        transforms[code] = (k * size, dx + k * (x + pad - size * x0),
                            dy + k * (y + pad - size * y0))
        insets[code] = [round(v, 3) for v in (dx + k*x, dy + k*y,
                                              dx + k*(x + width), dy + k*bottom)]
    bounds = [round(v, 3) for v in (dx + k*left, dy + k*top, dx + k*right, dy + k*bottom)]
    return bounds, insets, transforms


def fit(geom, transform):
    scale, x, y = transform
    return geo.transform(geom, lambda coords: coords * scale + [x, y])


def pair(point):
    return [round(v, 4) for v in point.coords[0]]


def path(geometry):
    # Retain metre precision at the Potomac's narrow shared boundaries.
    def ring_path(ring):
        def number(value):
            return f'{value:.3f}'.rstrip('0').rstrip('.')
        return 'M' + ' '.join(number(x) + ',' + number(y) for x, y in list(ring.coords)[:-1]) + 'Z'

    return ''.join(ring_path(ring) for part in geo.get_parts(geometry)
                   for ring in [part.exterior, *part.interiors])


def display_node(node, area, sheet, transform):
    primary = max(geo.get_parts(area), key=lambda g: g.area)
    circle = geo.maximum_inscribed_circle(primary, tolerance=min(.15, primary.length / 3000))
    label = Point(pair(circle))
    reference = fit(project(Point(node['point']), sheet), transform)
    assert area.contains(label)
    record = {k: v for k, v in node.items() if k != 'viewBounds'}
    record.update(geometry=path(area), bounds=list(area.bounds),
                  point=pair(reference if area.contains(reference) else label),
                  labelPoint=pair(label), radius=round(primary.boundary.distance(label), 4))
    return record


def display_cities(csv_file, assignments, shapes, transforms):
    mapping = json.loads(assignments.read_text(encoding='utf-8'))
    output = {}
    with csv_file.open(encoding='utf-8', newline='') as stream:
        rows = [row for row in csv.DictReader(stream) if row['code'] == 'US']
    assert {r['geonames'] for r in rows} == set(mapping)
    for rank, row in enumerate(rows):
        number = row['geonames']
        code = mapping[number]
        sheet = code if code in ('AK', 'HI') else 'main'
        raw = Point(float(row['longitude']), float(row['latitude']))
        point = fit(project(raw, sheet, 'EPSG:4326'), transforms[sheet])
        area = shapes[code]
        label = point
        if not area.contains(point):
            # Keep the true source location and shift only a coastal label.
            assert area.distance(point) < 5, row['name']
            island = min(geo.get_parts(area), key=lambda g: g.distance(point))
            interior = island.buffer(-.02)
            label = (island.representative_point() if interior.is_empty
                     else nearest_points(point, interior)[1])
        assert area.contains(Point(pair(label))), row['name']
        key = 'world:US:' + number
        output[key] = dict(id=key, parentId='world:US:' + code, sourceId=number, name=row['name'],
                           names={lang: row[lang] for lang in ('zh-CN', 'zh-TW')},
                           aliases=row['aliases'].split('|') if row['aliases'] else [],
                           priority=rank, point=pair(point), labelPoint=pair(label))
    return output


def build(args):
    states = {p['id'].split(':')[-1]: p for p in json.loads(args.states.read_text(encoding='utf-8'))}
    atlas = json.loads(args.world.read_text(encoding='utf-8'))
    target = next(p['viewBounds'] for p in atlas['nodes'] if p['id'] == 'world:US')
    raw = state_shapes(states, lakes(args.lakes))
    bounds, insets, transforms = layout(raw, target)
    pieces = {}
    geometry = {}
    for code, state in states.items():
        sheet = code if code in ('AK', 'HI') else 'main'
        transform = transforms[sheet]
        area = geo.set_precision(fit(raw[code], transform), .001)
        geometry[state['id']] = display_node(state, area, sheet, transform)
        pieces[code] = read_path(geometry[state['id']]['geometry'])
    assert len(pieces) == 51 and geo.coverage_is_valid(list(pieces.values()))
    mainland = geo.coverage_union_all([g for k, g in pieces.items() if k not in insets])
    for code, extent in insets.items():
        frame = box(*extent)
        assert frame.disjoint(mainland) and frame.contains(pieces[code])
    cities = display_cities(args.places, args.assignments, pieces, transforms)
    result = dict(bounds=bounds, insets=insets, geometry=geometry, cities=cities)
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n',
                           encoding='utf-8')
    print(f'{len(geometry)} areas, {len(cities)} cities, {args.output.stat().st_size:,} bytes')
    print('Sheet bounds', bounds, 'insets', insets)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--states', type=Path, default=Path('.work/us.json'))
    parser.add_argument('--world', type=Path, default=Path('public/data/world.json'))
    parser.add_argument('--places', type=Path, default=Path('scripts/world_places.csv'))
    parser.add_argument('--assignments', type=Path, default=Path('scripts/us_states.json'))
    parser.add_argument('--lakes', type=Path, default=Path('.work/data/ne_10m_lakes.shp'))
    parser.add_argument('--output', type=Path, default=Path('public/data/us-composite.json'))
    build(parser.parse_args())
