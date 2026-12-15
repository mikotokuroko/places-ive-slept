"""Compile the curated travel destinations from scripts/world_places.csv.

The CSV includes the exact GeoNames cities500 identifiers and lon/lat from the
2026-12-15 snapshot (CC BY 4.0). Display names adapt Natural Earth Populated
Places 5.1.2 (public domain), GeoNames and editorial translations. Within a
country the first rows have highest label priority. Never use row order for IDs.

Run from the repository root. Build the regional geometry first. An optional
--verify-geonames archive.zip cross-checks each code, ID and coordinate.
"""

import argparse
import csv
import io
import json
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

from pyproj import Geod
from world_projection import forward, inverse


def verify(rows, archive):
    pending = {row['geonames']: row for row in rows}
    with ZipFile(archive) as files, files.open('cities500.txt') as source:
        for line in io.TextIOWrapper(source, encoding='utf-8'):
            record = line.split('\t')
            row = pending.pop(record[0], None)
            if row is None:
                continue
            if (record[8], float(record[5]), float(record[4])) != (
                    row['code'], float(row['longitude']), float(row['latitude'])):
                raise ValueError('GeoNames record mismatch for ' + record[0])
    if pending:
        raise ValueError('Missing GeoNames IDs: ' + ', '.join(pending))


def compile_cities(source):
    counts = Counter()
    seen = set()
    labels = set()
    for row in source:
        code = row['code']
        number = row['geonames']
        if not re.fullmatch('[A-Z]{2}', code) or not number.isdigit() or number in seen:
            raise ValueError('Invalid or duplicate destination ID ' + code + ':' + number)
        seen.add(number)
        for language in ('name', 'zh-CN', 'zh-TW'):
            key = (code, language, row[language])
            if not row[language] or key in labels:
                raise ValueError('Missing or duplicate label ' + str(key))
            labels.add(key)
        x, y = forward.transform(float(row['longitude']), float(row['latitude']), errcheck=True)
        parent = 'world:' + code
        city = {
            'id': parent + ':' + number,
            'parentId': parent,
            'name': row['name'],
            'names': {key: row[key] for key in ('zh-CN', 'zh-TW')},
            'point': [round(x, 3), round(-y, 3)],
            'sourceId': number,
            'priority': counts[code],
        }
        if row['aliases']:
            city['aliases'] = row['aliases'].split('|')
        counts[code] += 1
        yield city



def land_anchors(cities, world_file):
    """Place a caption just inland if generalized coasts miss the source point.

    Measure the actual ground distance to the shore. Mercator greatly inflates
    projected distances at high latitudes. Keep the original projected point.
    """
    from shapely import LinearRing, MultiLineString, Point, build_area, get_parts
    from shapely.ops import nearest_points

    world = json.loads(world_file.read_text(encoding='utf-8'))
    destinations = {p['id']: p for p in world['nodes'] if p.get('parentId')}
    geod = Geod(ellps='WGS84')
    seen = {}
    for city in cities:
        parent = city['parentId']
        if parent not in seen:
            # The world compiler writes even-odd rings with absolute M…Z paths.
            path = destinations[parent]['geometry']
            rings = [LinearRing([tuple(map(float, pair.split(','))) for pair in ring.split()])
                     for ring in re.findall(r'M([^Z]+)Z', path)]
            land = build_area(MultiLineString(rings))
            if land.is_empty or not land.is_valid:
                raise ValueError('Invalid geometry for ' + parent)
            seen[parent] = land
        land = seen[parent]
        point = Point(city['point'])
        if land.covers(point):
            continue
        shore = nearest_points(point, land)[1]
        lon, lat = inverse.transform(point.x, -point.y)
        x, y = inverse.transform(shore.x, -shore.y)
        distance = geod.inv(lon, lat, x, y)[2] / 1000
        # On very small islands or city-states even 15 metres can be visible.
        left, top, right, bottom = land.bounds
        threshold = 0 if max(right-left, bottom-top) < 10 else 0.2
        if distance <= threshold:
            continue
        if distance > 5:
            raise ValueError(f"{city['name']} is {distance:.1f} km beyond {parent}, check data")
        island = min(get_parts(land), key=lambda part: part.distance(point))
        inset = island.buffer(-0.01)
        anchor = island.representative_point() if inset.is_empty else nearest_points(point, inset)[1]
        label = [round(anchor.x, 3), round(anchor.y, 3)]
        if not land.contains(Point(label)):
            raise ValueError('Offshore label after projection for ' + city['id'])
        city['labelPoint'] = label


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, default=Path('scripts/world_places.csv'))
    parser.add_argument('--output', type=Path, default=Path('public/data/world-cities.json'))
    parser.add_argument('--verify-geonames', type=Path)
    parser.add_argument('--world', type=Path, default=Path('public/data/world.json'))
    args = parser.parse_args()
    with args.input.open(encoding='utf-8', newline='') as stream:
        rows = list(csv.DictReader(stream))
    cities = list(compile_cities(rows))
    if args.verify_geonames:
        verify(rows, args.verify_geonames)
    land_anchors(cities, args.world)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(cities, ensure_ascii=False, separators=(',', ':')) + '\n',
                           encoding='utf-8')
    print(f"Wrote {len(cities)} destinations in {len({c['parentId'] for c in cities})} areas")


if __name__ == '__main__':
    main()
