// node tools/stat.mjs ../raw : counts what is in the downloaded map files
import fs from 'fs';
const d = process.argv[2];
for (const f of ['roads', 'areas', 'buildings', 'places']) {
  let j;
  try {
    j = JSON.parse(fs.readFileSync(`${d}/${f}.json`));
  } catch (e) {
    console.log(f, e.message);
    continue;
  }
  const c = {};
  for (const e of j.elements) {
    const t = e.tags || {};
    const k =
      f == 'roads'
        ? t.highway || t.railway
        : f == 'buildings'
          ? t['building:levels'] || t.height
            ? 'has-height'
            : 'none'
          : f == 'areas'
            ? (t.natural || t.leisure || t.landuse) + ':' + e.type
            : t.tourism || t.historic || t.amenity || t.railway || t.shop;
    c[k] = (c[k] || 0) + 1;
  }
  console.log(
    f,
    j.elements.length,
    JSON.stringify(
      Object.entries(c)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 22),
    ),
  );
  if (f == 'buildings')
    for (const e of j.elements)
      if (
        e.tags.name &&
        /victoria|howrah|writers|post office|museum|paul|42|raj bhavan|high court|market|marble|town hall|metropolitan/i.test(
          e.tags.name,
        )
      ) {
        const g = (e.geometry || e.members.find(m => m.geometry).geometry)[0];
        console.log(
          e.type,
          e.id,
          e.tags.name,
          e.tags.height || '',
          e.tags['building:levels'] || '',
          g.lat,
          g.lon,
        );
      }
}
