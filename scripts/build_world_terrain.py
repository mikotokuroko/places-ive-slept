"""Resample the Natural Earth SR_LR elevation shading grid onto Web Mercator.

The gridded source is public domain (file v2.0.0). It is used solely for
shading unvisited land. Borders and colors still come from the vector layers.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from world_projection import inverse

DATA = Path('public/data')


def terrain(width=4096):
    Image.MAX_IMAGE_PIXELS = 160_000_000
    grid = np.asarray(Image.open('.work/data/SR_LR.tif'))
    rows, cols = grid.shape
    left, top, right, bottom = json.loads((DATA/'world.json').read_text())['nodes'][0]['bounds']
    height = round(width*(bottom-top)/(right-left))
    x = left + (np.arange(width)+0.5)*(right-left)/width
    y = top + (np.arange(height)+0.5)*(bottom-top)/height
    result = []
    for strip in np.array_split(y, 48):
        xx, yy = np.meshgrid(x, strip)
        lon, lat = inverse.transform(xx, -yy)
        u = np.clip((lon + 180)*cols/360 - 0.5, 0, cols - 1.001)
        v = np.clip((90 - lat)*rows/180 - 0.5, 0, rows - 1.001)
        j, i = u.astype(int), v.astype(int)
        du, dv = u - j, v - i
        north = grid[i,j]*(1-du) + grid[i,j+1]*du
        south = grid[i+1,j]*(1-du) + grid[i+1,j+1]*du
        band = north*(1-dv) + south*dv
        result.append(band.astype(np.uint8))
    Image.fromarray(np.vstack(result)).save(DATA/'world-relief.webp', quality=86, method=5)
    print(width, height, (DATA/'world-relief.webp').stat().st_size, 'bytes')


if __name__ == '__main__':
    terrain()
