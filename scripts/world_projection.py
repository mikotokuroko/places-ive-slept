"""Shared world coordinates for the map, cities, relief and print assets."""
from pyproj import Transformer

# Web Mercator in kilometres. The rectangular atlas frame omits the polar
# margins. The complete projection is used to align the terrain raster.
PROJECTION = '+proj=merc +a=6378137 +b=6378137 +lon_0=0 +units=km +no_defs'
MAX_LATITUDE = 85.0511287798066
NORTH, SOUTH = 84.0, -60.0
forward = Transformer.from_crs('EPSG:4326', PROJECTION, always_xy=True)
inverse = Transformer.from_crs(PROJECTION, 'EPSG:4326', always_xy=True)
