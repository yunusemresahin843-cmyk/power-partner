// Saha Ziyaret harita sorguları (Overpass QL). Hem tarayıcı hem sunucu bu dosyayı kullanır:
// sunucu sorguyu adına ve parametrelerine göre kendisi kurar, yani dışarıdan serbest sorgu kabul etmez.

const IL = `(area["ISO3166-2"="TR-55"]; area["boundary"="administrative"]["admin_level"="4"]["name"="Samsun"];)->.il;`;
export const POI_FILTER = `nwr(area.a)["amenity"~"^(cafe|restaurant|fast_food|food_court|bar|pub|biergarten|ice_cream)$"];
  nwr(area.a)["shop"~"^(pastry|confectionery|coffee|bakery)$"];`;
const num = (v) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error('geçersiz parametre'); return n; };
const int = (v) => { const n = num(v); if (!Number.isInteger(n) || n <= 0) throw new Error('geçersiz parametre'); return n; };

export const QUERIES = {
  districts: () => `[out:json][timeout:120];
${IL}
rel(area.il)["boundary"="administrative"]["admin_level"="6"];
out geom;`,

  pois: () => `[out:json][timeout:180];
${IL}
(
  nwr(area.il)["amenity"~"^(cafe|restaurant|fast_food|food_court|bar|pub|biergarten|ice_cream)$"];
  nwr(area.il)["shop"~"^(pastry|confectionery|coffee|bakery)$"];
);
out center tags;`,

  // Hangi işletme hangi ilçede: sınır içi testi harita sunucusunda yapılır
  distmem: () => `[out:json][timeout:240];
${IL}
rel(area.il)["boundary"="administrative"]["admin_level"="6"]->.ds;
foreach.ds->.d(
  .d out tags;
  .d map_to_area->.a;
  (
  ${POI_FILTER}
  );
  out ids;
);`,

  mah: ({ osm }) => `[out:json][timeout:120];
area(${3600000000 + int(osm)})->.d;
rel(area.d)["boundary"="administrative"]["admin_level"~"^(7|8|9|10)$"];
out geom;
node(area.d)["place"~"^(suburb|neighbourhood|quarter|village)$"];
out tags;`,

  mahmem: ({ osm, lvl }) => {
    const l = int(lvl); if (l < 7 || l > 10) throw new Error('geçersiz parametre');
    return `[out:json][timeout:180];
area(${3600000000 + int(osm)})->.d;
rel(area.d)["boundary"="administrative"]["admin_level"="${l}"]->.ms;
foreach.ms->.m(
  .m out tags;
  .m map_to_area->.a;
  (
  ${POI_FILTER}
  );
  out ids;
);`;
  },

  streets: ({ s, w, n, e }) => {
    [s, w, n, e] = [s, w, n, e].map(num);
    if (!(n > s && e > w) || n - s > 0.2 || e - w > 0.2 || s < 40 || n > 42.5 || w < 34 || e > 38) throw new Error('geçersiz alan');
    const f = (x) => x.toFixed(5);
    return `[out:json][timeout:90];
way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|trunk|primary_link|secondary_link|tertiary_link|service|footway)$"]["name"](${f(s)},${f(w)},${f(n)},${f(e)});
out geom;`;
  }
};

export function buildQuery(kind, params = {}) {
  const f = QUERIES[kind];
  if (!f) throw new Error('bilinmeyen sorgu');
  return f(params);
}
export const geoKey = (kind, params = {}) => kind + ':' + Object.keys(params).sort().map((k) => k + '=' + params[k]).join('&');
