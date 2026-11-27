"""Klasördeki ses/video dosyalarını kelime zamanlamalı Türkçe transkripte çevirir.

Kullanım: python transcribe.py <girdi_klasoru> <cikti_klasoru> [model]
Her dosya için <ad>.json yazar: [{"start","end","text","words":[{"start","end","word","prob"}]}]
"""
import json, subprocess, sys, time
import numpy as np
from pathlib import Path
from faster_whisper import WhisperModel

EXTS = {".wav", ".mp3", ".m4a", ".mp4", ".mov"}


def load_audio(path: Path) -> np.ndarray:
    """ffmpeg ile 16 kHz mono float32 ses dizisi döndürür."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1",
                          "-ar", "16000", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0


def transcribe_dir(src: Path, dst: Path, model_name: str = "large-v3-turbo"):
    dst.mkdir(parents=True, exist_ok=True)
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    for f in sorted(p for p in src.iterdir() if p.suffix.lower() in EXTS):
        out = dst / (f.stem + ".json")
        if out.exists():
            continue
        t0 = time.time()
        segments, info = model.transcribe(
            load_audio(f), language="tr", word_timestamps=True, vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 400}, beam_size=5,
            condition_on_previous_text=False,
        )
        data = []
        for s in segments:
            data.append({
                "start": round(s.start, 3), "end": round(s.end, 3), "text": s.text.strip(),
                "words": [{"start": round(w.start, 3), "end": round(w.end, 3),
                           "word": w.word.strip(), "prob": round(w.probability, 3)}
                          for w in (s.words or [])],
            })
        out.write_text(json.dumps(data, ensure_ascii=False, indent=1))
        print(f"{f.name}: {info.duration:.0f}s ses, {time.time()-t0:.0f}s sürdü, {len(data)} cümle", flush=True)


if __name__ == "__main__":
    transcribe_dir(Path(sys.argv[1]), Path(sys.argv[2]), *(sys.argv[3:4] or []))
