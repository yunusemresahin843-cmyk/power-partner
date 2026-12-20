import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { S, STATUS, SAMSUN_VIEW, statsOf, statusOf, visible, planPoi } from './engine';

const seqCount = ['#bfdbfe', '#60a5fa', '#f59e0b', '#f97316', '#dc2626'];
const seqCov = ['#fecaca', '#fdba74', '#fde047', '#86efac', '#16a34a'];
function colorFor(metric, v, max) {
  if (metric === 'coverage') return v <= 0 ? '#e2e8f0' : seqCov[Math.min(4, Math.floor((v / 100) * 4.999))];
  if (!v) return '#e2e8f0';
  return seqCount[Math.min(4, Math.floor(Math.sqrt(v / Math.max(1, max)) * 4.999))];
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * mode: 'regions' | 'plan'
 * Bölge modunda: dist/mah/street seçimine göre ilçe, mahalle veya sokak katmanı çizilir,
 * seçili bölgenin dışı karartılır.
 */
export default function FieldMap({ v, mode = 'regions', dist, mah, street, metric = 'count', plan, start, onDistrict, onMah, onStreet, onPoi, pickMode, onPick, height = 560 }) {
  const ref = useRef(null);
  const m = useRef(null);
  const cb = useRef({});
  cb.current = { onDistrict, onMah, onStreet, onPoi, onPick, pickMode };

  useEffect(() => {
    const map = L.map(ref.current, { preferCanvas: true, zoomControl: true }).fitBounds(SAMSUN_VIEW);
    // OpenStreetMap'in kendi karo sunucusu bu panele erişimi engelledi (403); Esri sokak haritası kullanılıyor
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 19, attribution: 'Harita &copy; Esri, HERE, Garmin, &copy; OpenStreetMap katkıcıları' }).addTo(map);
    const canvas = L.canvas({ padding: 0.3 });
    const g = { area: L.layerGroup().addTo(map), mask: L.layerGroup().addTo(map), street: L.layerGroup().addTo(map), poi: L.layerGroup().addTo(map), plan: L.layerGroup().addTo(map), start: L.layerGroup().addTo(map) };
    map.on('click', (e) => { if (cb.current.pickMode) cb.current.onPick?.(e.latlng); });
    m.current = { map, canvas, g };
    const ro = new ResizeObserver(() => map.invalidateSize()); ro.observe(ref.current);
    return () => { ro.disconnect(); map.remove(); };
  }, []);

  // seçim değişince odaklan
  useEffect(() => {
    const { map } = m.current;
    if (mode === 'plan' && plan) {
      const pts = plan.persons.flatMap((pr) => pr.ids).map(planPoi).filter(Boolean);
      if (pts.length) map.fitBounds(pts.map((p) => [p.lat, p.lng]), { padding: [40, 40] });
      return;
    }
    const a = mah || dist;
    if (a?.bbox) map.fitBounds([[a.bbox.s, a.bbox.w], [a.bbox.n, a.bbox.e]], { padding: [20, 20] });
    else if (a?.label) map.setView([a.label.lat, a.label.lng], 16);
    else if (S.districts.length) {
      let sb = 90, wb = 180, nb = -90, eb = -180;
      for (const d of S.districts) { sb = Math.min(sb, d.bbox.s); wb = Math.min(wb, d.bbox.w); nb = Math.max(nb, d.bbox.n); eb = Math.max(eb, d.bbox.e); }
      map.fitBounds([[sb, wb], [nb, eb]], { padding: [10, 10] });
    } else map.fitBounds(SAMSUN_VIEW);
  }, [mode, dist?.id, mah?.id, plan, S.districts.length]);

  useEffect(() => {
    ref.current.style.cursor = pickMode ? 'crosshair' : '';
  }, [pickMode]);

  // çizim
  useEffect(() => {
    const { map, canvas, g } = m.current;
    Object.values(g).forEach((x) => x.clearLayers());
    const label = (lat, lng, html, layer) => L.tooltip({ permanent: true, direction: 'center', className: 'saha-lbl', interactive: false }).setLatLng([lat, lng]).setContent(html).addTo(layer);
    const poiDot = (p, r) => L.circleMarker([p.lat, p.lng], { renderer: canvas, radius: r, weight: 1.5, color: '#fff', fillColor: STATUS[statusOf(p.id)].c, fillOpacity: 1 })
      .bindTooltip(esc(p.name || '(isimsiz)') + ' · ' + STATUS[statusOf(p.id)].label).on('click', () => cb.current.onPoi?.(p));
    const mask = (a) => {
      if (!a?.outers) return;
      L.polygon([[[-85, -179.9], [-85, 179.9], [85, 179.9], [85, -179.9]], ...a.outers], { renderer: canvas, stroke: false, fillColor: '#0f172a', fillOpacity: 0.55, interactive: false }).addTo(g.mask);
      L.polygon(a.outers, { renderer: canvas, color: '#2563eb', weight: 3, fill: false, interactive: false }).addTo(g.mask);
    };
    if (start) L.marker([start.lat, start.lng], { icon: L.divIcon({ className: 'saha-ico', html: '🏁', iconSize: [24, 24] }) }).bindTooltip('Başlangıç: ' + esc(start.label)).addTo(g.start);

    if (mode === 'plan') {
      if (!plan) return;
      const P = plan.persons; const pt = (id) => planPoi(id);
      const park = pt(plan.parkId);
      const drop = [plan.start, ...plan.dropOrder.map((k) => pt(P[k].ids[0])), park].filter(Boolean);
      const pick = [park, ...plan.pickOrder.map((k) => pt(P[k].ids[P[k].ids.length - 1])), plan.start].filter(Boolean);
      L.polyline(drop.map((p) => [p.lat, p.lng]), { color: '#0f172a', weight: 3, dashArray: '8 6' }).bindTooltip('Araç: bırakma').addTo(g.plan);
      L.polyline(pick.map((p) => [p.lat, p.lng]), { color: '#0891b2', weight: 3, dashArray: '2 7' }).bindTooltip('Araç: toplama').addTo(g.plan);
      P.forEach((pr) => {
        const pts = pr.ids.map(pt).filter(Boolean); if (!pts.length) return;
        const line = pts.map((p) => [p.lat, p.lng]); if (pr.isDriver) line.push(line[0]);
        L.polyline(line, { color: pr.color, weight: 4, opacity: 0.85 }).addTo(g.plan);
        pts.forEach((p, i) => {
          const st = statusOf(p.id); const done = STATUS[st].visited;
          L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'saha-ico', html: `<div class="saha-num" style="background:${done ? STATUS[st].c : pr.color}">${done ? '✓' : i + 1}</div>`, iconSize: [24, 24] }), zIndexOffset: 500 })
            .bindTooltip(`${esc(pr.name)} · ${i + 1}. ${esc(p.name)}`).on('click', () => cb.current.onPoi?.(p)).addTo(g.plan);
        });
        if (!pr.isDriver) {
          L.marker([pts[0].lat, pts[0].lng], { icon: L.divIcon({ className: 'saha-ico', html: '⬇️', iconSize: [22, 22] }), zIndexOffset: 800 }).bindTooltip('Bırakılma: ' + esc(pr.name)).addTo(g.plan);
          const l = pts[pts.length - 1];
          L.marker([l.lat, l.lng], { icon: L.divIcon({ className: 'saha-ico', html: '⬆️', iconSize: [22, 22] }), zIndexOffset: 800 }).bindTooltip('Toplanma: ' + esc(pr.name)).addTo(g.plan);
        }
      });
      if (park) L.marker([park.lat, park.lng], { icon: L.divIcon({ className: 'saha-ico', html: '🅿️', iconSize: [28, 28] }), zIndexOffset: 900 }).bindTooltip('Araç park yeri').addTo(g.plan);
      return;
    }

    if (!dist) {
      const rows = S.districts.map((d) => ({ d, s: statsOf([...S.pois.values()].filter((p) => p.distId === d.id)) }));
      const max = Math.max(1, ...rows.map((r) => r.s.total));
      for (const { d, s } of rows) {
        const pg = L.polygon(d.rings, { renderer: canvas, color: '#fff', weight: 1.5, fillColor: colorFor(metric, metric === 'coverage' ? s.cov : s.total, max), fillOpacity: 0.65 })
          .on('click', () => cb.current.onDistrict?.(d)).on('mouseover', () => pg.setStyle({ fillOpacity: 0.85 })).on('mouseout', () => pg.setStyle({ fillOpacity: 0.65 }));
        pg.addTo(g.area);
        label(d.label.lat, d.label.lng, `${esc(d.name)}<br><b>${s.total}</b>`, g.area);
      }
      return;
    }
    if (!mah) {
      mask(dist);
      const mahs = S.mahByDist.get(dist.id) || [];
      const pois = [...S.pois.values()].filter((p) => p.distId === dist.id);
      const rows = mahs.map((x) => ({ x, s: statsOf(pois.filter((p) => p.mahId === x.id)) }));
      const max = Math.max(1, ...rows.map((r) => r.s.total));
      for (const { x, s } of rows) {
        if (x.rings) {
          const pg = L.polygon(x.rings, { renderer: canvas, color: '#fff', weight: 1.5, fillColor: colorFor(metric, metric === 'coverage' ? s.cov : s.total, max), fillOpacity: 0.55 })
            .on('click', () => cb.current.onMah?.(x)).on('mouseover', () => pg.setStyle({ fillOpacity: 0.8 })).on('mouseout', () => pg.setStyle({ fillOpacity: 0.55 }));
          pg.addTo(g.area);
        }
        if (s.total) label(x.label.lat, x.label.lng, `${esc(x.name)}<br><b>${s.total}</b>`, g.area);
      }
      for (const p of pois) if (visible(p)) poiDot(p, 3.5).addTo(g.poi);
      return;
    }
    mask(mah.rings ? mah : dist);
    const st = S.streetsByMah.get(mah.id);
    const pois = [...S.pois.values()].filter((p) => p.mahId === mah.id && visible(p));
    if (st) {
      const cnt = {}; for (const p of pois) cnt[p.streetKey] = (cnt[p.streetKey] || 0) + 1;
      const max = Math.max(1, ...Object.values(cnt));
      for (const sk of st.byKey.values()) {
        const c = cnt[sk.key] || 0; const sel = street === sk.key;
        for (const w of sk.ways) {
          L.polyline(w.pts.map((p) => [p.lat, p.lng]), { renderer: canvas, color: sel ? '#2563eb' : c ? colorFor('count', c, max) : '#94a3b8', weight: sel ? 8 : c ? 3 + Math.min(5, c) : 1.5, opacity: c || sel ? 0.95 : 0.5 })
            .bindTooltip(`${esc(sk.name)} · ${c} işletme`, { sticky: true }).on('click', () => c && cb.current.onStreet?.(sk.key)).addTo(g.street);
        }
      }
    }
    for (const p of pois) poiDot(p, street && p.streetKey !== street ? 4 : 7).addTo(g.poi);
  }, [v, mode, dist?.id, mah?.id, street, metric, plan, start?.lat, start?.lng]);

  return <div ref={ref} style={{ height }} className="w-full rounded-2xl border border-slate-200 overflow-hidden z-0" />;
}
