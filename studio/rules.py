"""Kurgu kuralları: her plan render edilmeden önce buradan geçer.

Kurallar (işletme sahibinin istekleri):
1. Bir video yalnızca TEK bir çekim gününden yapılır (farklı günlerin sahneleri karışmaz).
2. Ses ile görüntü her zaman aynı andan gelir: konuşma sürerken başka sahne bindirilmez.
   Ara görüntü (b-roll) yalnızca aynı klipten ve konuşma yokken kullanılabilir.
3. Konuşan kişi kadrajda olmalı. Kadraj dışı sohbet (dış ses) yalnızca "vurucu söz"
   olarak işaretlenmiş kısa parçalarda kullanılabilir.
4. Süre 30-60 sn.
5. Kesimler kelime ortasına denk gelmez (kelime sınırına yaslanır).
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

MIN_DUR, MAX_DUR = 30.0, 60.0
MIN_ON_CAMERA = 0.6          # bir parçadaki konuşmanın en az %60'ı kadrajda yüzle olmalı
MAX_OFFCAM_PUNCH = 4.0       # "vurucu söz" istisnası en fazla bu kadar saniye
MAX_OFFCAM_RUN = 2.5         # konuşma sürerken kadraj dışı kalabilecek en uzun aralık


@dataclass
class Report:
    ok: bool = True
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def err(self, msg):
        self.ok = False
        self.errors.append(msg)

    def warn(self, msg):
        self.warnings.append(msg)


def load_clip_data(cfg: dict, clip: str) -> tuple[dict | None, list[dict]]:
    a = Path(cfg["analysis_dir"]) / f"{clip}.json"
    t = Path(cfg["transcript_dir"]) / f"{clip}.json"
    analysis = json.loads(a.read_text()) if a.exists() else None
    transcript = json.loads(t.read_text()) if t.exists() else []
    return analysis, transcript


def words_in(transcript: list[dict], a: float, b: float) -> list[dict]:
    return [w for s in transcript for w in s["words"] if w["start"] >= a - 0.05 and w["end"] <= b + 0.15]


def snap_segment(seg: dict, transcript: list[dict], duration: float) -> dict:
    """Giriş/çıkışı kelime sınırına yaslar: kelime ortasında kesmez, nefes payı bırakır."""
    words = [w for s in transcript for w in s["words"]]
    a, b = seg["in"], seg["out"]
    for w in words:
        if w["start"] < a < w["end"]:      # giriş bir kelimenin içinde -> kelimenin başına al
            a = w["start"]
        if w["start"] < b < w["end"]:      # çıkış bir kelimenin içinde -> kelimenin sonuna uzat
            b = w["end"]
    inside = [w for w in words if w["start"] >= a - 0.01 and w["end"] <= b + 0.01]
    if seg.get("captions") == []:      # konuşmasız ara görüntü: kırpma yapma
        inside = []
    first = inside[0] if inside else None
    last = inside[-1] if inside else None
    if first and first["start"] - a > 0.6 and not seg.get("keep_lead"):
        a = first["start"] - 0.25          # baştaki ölü boşluğu kırp
    if last and b - last["end"] > 0.8 and not seg.get("keep_tail"):
        b = last["end"] + 0.35             # sondaki ölü boşluğu kırp
    seg = dict(seg)
    seg["in"] = round(max(0.0, a - 0.08), 3)
    seg["out"] = round(min(duration, b + 0.12), 3)
    return seg


def on_camera_ratio(analysis: dict, words: list[dict]) -> float:
    from analyze import on_camera
    if not words:
        return 1.0
    hits = sum(on_camera(analysis, (w["start"] + w["end"]) / 2) for w in words)
    return hits / len(words)


def validate(plan: dict, fix: bool = True) -> Report:
    """Planı denetler; fix=True ise kesimleri kelime sınırına yaslar (plan yerinde değişir)."""
    r = Report()
    cfg = plan["paths"]
    dates = set()
    total = 0.0
    for i, seg in enumerate(plan["segments"]):
        analysis, transcript = load_clip_data(cfg, seg["clip"])
        if analysis is None:
            r.err(f"parça {i}: {seg['clip']} analiz edilmemiş")
            continue
        dates.add(analysis["shoot_date"])
        dur = analysis["duration"]
        if not (0 <= seg["in"] < seg["out"] <= dur + 0.05):
            r.err(f"parça {i}: {seg['clip']} aralığı geçersiz ({seg['in']}-{seg['out']}, klip {dur:.1f} sn)")
            continue
        if fix:
            plan["segments"][i] = seg = snap_segment(seg, transcript, dur)
        total += seg["out"] - seg["in"]

        words = words_in(transcript, seg["in"], seg["out"])
        ratio = on_camera_ratio(analysis, words)
        seg_dur = seg["out"] - seg["in"]
        if words and ratio < MIN_ON_CAMERA:
            if seg.get("offcam_punchline") and seg_dur <= MAX_OFFCAM_PUNCH:
                r.warn(f"parça {i}: dış ses (vurucu söz istisnası, %{ratio * 100:.0f} kadrajda)")
            else:
                r.err(f"parça {i}: {seg['clip']} {seg['in']:.1f}-{seg['out']:.1f} konuşanın kadrajda olduğu "
                      f"oran %{ratio * 100:.0f} (< %{MIN_ON_CAMERA * 100:.0f}); görüntü ile ses uyumsuz")
        # Kesit genel olarak uygun olsa bile, konuşma sürerken kamera 2,5 sn'den uzun başka yere dönmesin
        if words and not seg.get("offcam_punchline"):
            from analyze import on_camera
            allowed = seg.get("captions")
            spoken = [w for w in words if allowed is None or any(a0 <= w["start"] <= b0 for a0, b0 in allowed)]
            run_start = None
            for w in spoken + [None]:
                off = w is not None and not on_camera(analysis, (w["start"] + w["end"]) / 2)
                if off and run_start is None:
                    run_start = w["start"]
                elif not off and run_start is not None:
                    run_end = prev["end"]
                    if run_end - run_start > MAX_OFFCAM_RUN:
                        r.err(f"parça {i}: {seg['clip']} {run_start:.1f}-{run_end:.1f} arası konuşma sürerken "
                              f"konuşan kadrajda değil ({run_end - run_start:.1f} sn)")
                    run_start = None
                prev = w
        for b in seg.get("broll", []):
            if b["clip"] != seg["clip"]:
                r.err(f"parça {i}: ara görüntü başka klipten ({b['clip']}); sadece aynı klip kullanılabilir")
            bw = words_in(transcript, seg["in"] + b["at"], seg["in"] + b["at"] + b["dur"])
            if bw:
                r.err(f"parça {i}: ara görüntü konuşmanın üstüne biniyor")

    for c in plan.get("cards", []):
        analysis, _ = load_clip_data(cfg, c.get("clip", plan["segments"][c["segment"]]["clip"]))
        if analysis:
            dates.add(analysis["shoot_date"])
        if c.get("bg_clip"):
            bg, _ = load_clip_data(cfg, c["bg_clip"])
            if bg:
                dates.add(bg["shoot_date"])

    if len(dates) > 1:
        r.err(f"farklı çekim günleri karışmış: {sorted(d for d in dates if d)}")
    if not (MIN_DUR <= total <= MAX_DUR):
        r.err(f"süre {total:.1f} sn (30-60 olmalı)")
    plan["shoot_date"] = next(iter(dates)) if len(dates) == 1 else None
    plan["duration"] = round(total, 1)
    return r


if __name__ == "__main__":
    import sys
    for p in sys.argv[1:]:
        plan = json.loads(Path(p).read_text())
        rep = validate(plan, fix=False)
        print(("GEÇTİ " if rep.ok else "KALDI ") + Path(p).name, plan.get("duration"), "sn")
        for e in rep.errors:
            print("  HATA:", e)
        for w in rep.warnings:
            print("  uyarı:", w)
