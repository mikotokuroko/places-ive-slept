"""Render the China tree in the same Web Mercator plane as the world overview.

Projection is done offline to preserve the single-canvas zoom and hit testing.
The original standalone Albers edition and its direct stay IDs are unchanged.
"""
import json
import re
from pathlib import Path
import numpy as np
from pyproj import Transformer
from shapely import build_area, MultiLineString, maximum_inscribed_circle, get_parts
from world_projection import PROJECTION

DATA = Path('public/data')
source = '+proj=aea +lat_0=35 +lon_0=105 +lat_1=25 +lat_2=47 +datum=WGS84 +units=km +no_defs'
transform = Transformer.from_crs(source, PROJECTION, always_xy=True)


def project(x, y):
    a, b = transform.transform(x, -np.asarray(y), errcheck=True)
    return np.round(a, 3), np.round(-np.asarray(b), 3)


def number(n):
    return f'{n:.2f}'.rstrip('0').rstrip('.')


def outline(path):
    rings = re.findall(r'M([^Z]+)Z', path)
    assert rings
    counts = [s.count(',') for s in rings]
    raw = np.fromstring(' '.join(rings).replace(',', ' '), sep=' ').reshape(-1, 2)
    assert sum(counts) == len(raw)
    xs, ys = project(raw[:, 0], raw[:, 1])
    points = [number(x) + ',' + number(y) for x, y in zip(xs, ys)]
    parts = []
    start = 0
    for length in counts:
        parts.append('M' + ' '.join(points[start:start + length]) + 'Z')
        start += length
    return ''.join(parts), [xs.min(), ys.min(), xs.max(), ys.max()]


def label_geometry(path):
    """Recompute interior labels and clearance in the new projection."""
    rings = []
    for ring in re.findall(r'M([^Z]+)Z', path):
        points = np.fromstring(ring.replace(',', ' '), sep=' ').reshape(-1, 2)
        rings.append(np.vstack((points, points[:1])))
    primary = max(get_parts(build_area(MultiLineString(rings))), key=lambda part: part.area)
    circle = maximum_inscribed_circle(primary, tolerance=min(.15, primary.length / 5000))
    return list(np.round(circle.coords[0], 3)), round(circle.length, 3)


def main():
    tree = json.loads((DATA / 'china.json').read_text())['nodes']
    cities = json.loads((DATA / 'cities.json').read_text())
    result = []
    for node in tree:
        if not node.get('parentId'):
            continue
        node.update(cities.get(node['id'], {}))
        node['geometry'], node['bounds'] = outline(node['geometry'])
        node['point'] = project(*node['point'])
        if 'labelPoint' in node:
            node['labelPoint'], node['radius'] = label_geometry(node['geometry'])
        node['id'] = node['id'].replace('cn:', 'world:CN:')
        node['parentId'] = node['parentId'].replace('cn:', 'world:CN:').removesuffix(':root')
        result.append(node)
    assert len(result) == 400
    (DATA / 'world-detail.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(len(result), 'reprojected areas')


if __name__ == '__main__':
    main()
