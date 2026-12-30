#!/usr/bin/env bash
# Downloads the metro lines and what stands along them and along Biswa Bangla Sarani, from OpenStreetMap (ODbL),
# into raw/outer, which git ignores. Takes several minutes: the server is free and shared, so it waits in between.
set -e # a failed download must stop the script, or part of the city would be missing
U=https://overpass-api.de/api/interpreter; O=${1:-raw}/outer; mkdir -p "$O"
q(){ curl -sS --fail --retry 4 --retry-delay 20 --max-time 290 -A "city-game-build/1.0" "$U" --data-urlencode "data=[out:json][timeout:280][maxsize:1000000000];$2out body geom qt;" -o "$O/$1.json"; ls -la "$O/$1.json"; sleep 5; }
ALL="22.43,88.27,22.68,88.50"
q metro "relation[route=subway]($ALL)->.r;(.r;node(r.r);way(r.r);way[railway~'^(subway|station|construction)$']($ALL);node[railway~'^(station|stop|subway_entrance)$']($ALL););"

# x, m: running metro lines. o: the unfinished one to the airport. b: Biswa Bangla Sarani
X="relation(id:15068961,8033916,8034180,17320237,11720071,19508978)->.x;(way(r.x);)->.m0;way.m0[railway~'^(subway|construction)$']->.m;"
B="way[highway][name~'^Biswa Bangla'](22.45,88.38,22.70,88.55)->.b;"
A="way[railway=construction][name~'New Garia - Airport'](22.45,88.38,22.70,88.55)->.o;"
RAIL="railway~'^(rail|tram)$'"
q roads "$X$B$A(way[highway](around.m:330);way[highway](around.b:500);way[highway](around.o:330);way[$RAIL](around.m:330);way[$RAIL](around.b:500););"
q areas "$X$B$A(nwr[natural=water](around.m:400);nwr[natural=water](around.b:700);nwr[natural=water](around.o:400);nwr[leisure~'^(park|garden|pitch|stadium)$'](around.m:330);nwr[leisure~'^(park|garden|pitch|stadium)$'](around.b:600);nwr[landuse~'^(grass|recreation_ground)$'](around.b:600););"
q buildings "$X(way[building](around.m:300);relation[building](around.m:300););"
q buildings2 "$B$A(way[building](around.b:500);relation[building](around.b:500);way[building](around.o:300););"

# beside a line p: the unfinished one north of Majerhat (3), and Barrackpore Trunk Road (4)
side(){ q "roads$1" "$2(way[highway](around.p:330);way[$RAIL](around.p:330););"
  q "buildings$1" "$2(way[building](around.p:300);relation[building](around.p:300););"
  q "areas$1" "$2(nwr[natural=water](around.p:500);way[leisure~'park|garden|pitch|stadium'](around.p:400);way[landuse~'grass|recreation_ground'](around.p:400););"; }
side 3 "way(id:535333461,1364908634)->.p;"
side 4 "way[highway][name~'Barrackpore Trunk|^B\\.? ?T\\.? Road'](22.600,88.365,22.6555,88.385)->.p;"

# two gaps: around Tala Bridge, and east of Sealdah
q roads5 "(way[highway](22.6025,88.3705,22.6135,88.3805);way[$RAIL](22.6025,88.3705,22.6135,88.3805););"
q buildings5 "(way[building](22.6025,88.3705,22.6135,88.3805);relation[building](22.6025,88.3705,22.6135,88.3805););"
q roads6 "way[highway](22.5605,88.3725,22.5745,88.3925);"
q buildings6 "(way[building](22.5605,88.3725,22.570,88.386);relation[building](22.5605,88.3725,22.570,88.386););"
