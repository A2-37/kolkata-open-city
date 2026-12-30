#!/usr/bin/env bash
# Downloads central Kolkata from OpenStreetMap (ODbL) into raw/, which git ignores
set -e # a failed download must stop the script, or part of the city would be missing
BB="22.538,88.325,22.603,88.373"; U=https://overpass-api.de/api/interpreter; O=${1:-raw}; mkdir -p "$O"
q(){ curl -sS --fail --retry 4 --retry-delay 15 -A "city-game-build/1.0" "$U" --data-urlencode "data=[out:json][timeout:170][maxsize:900000000];($2);out body geom qt;" -o "$O/$1.json"; ls -la "$O/$1.json"; }
q roads "way[highway]($BB);way[railway~'^(tram|rail)$']($BB);"
q areas "way[natural=water]($BB);relation[natural=water]($BB);way[leisure~'park|garden|pitch|stadium']($BB);way[landuse~'grass|recreation_ground']($BB);relation[leisure~'park|stadium']($BB);way[natural~'wood|grassland']($BB);"
q buildings "way[building]($BB);relation[building]($BB);"
q places "node[name][~'^(amenity|tourism|historic|railway|shop)$'~'.']($BB);way[name][~'^(tourism|historic)$'~'.']($BB);"
