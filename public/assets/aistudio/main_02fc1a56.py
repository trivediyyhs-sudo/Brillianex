"""PrahariX collision POC entry point.

Commands:
  python main.py detect --video clip.mp4 [--show] [--save] [--max-seconds 60]      # Phase 1
  python main.py audit-images --folder accident                                    # Phase 1
  python main.py track  --video clip.mp4 [--annotations accident/annotations.yaml] [--save]   # Phase 2
  python main.py analyze --video clip.mp4 [--annotations accident/annotations.yaml] [--save]  # Phase 3
  python main.py collisions --video clip.mp4 [--annotations accident/annotations.yaml] [--save]  # Phase 5
  python main.py run --video clip.mp4 [--annotations accident/annotations.yaml] [--save]         # Phase 6 (complete)
"""
import argparse
import json
import statistics
import time
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import yaml
import numpy as np

from praharix.calibration.road_zones import Zone
from praharix.config import apply_annotation, load_camera_config, load_thresholds, resolve_camera_config
from praharix.pipeline import Pipeline, open_source
from praharix.detection.detector import Detector, gpu_status
from praharix.visualization.visualizer import Visualizer, fmt_time, gui_available

ROOT = Path(__file__).resolve().parent
DEFAULT_CONFIG = str(ROOT / "config" / "camera_config.yaml")
DEFAULT_THRESHOLDS = str(ROOT / "config" / "collision_thresholds.yaml")
IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"}


def cmd_detect(a):
    cfg = load_camera_config(a.config)
    apply_annotation(cfg, a.video, getattr(a, "annotations", None))
    src = open_source(cfg, a.video, a.max_seconds)
    out_dir = ROOT / "outputs" / "phase1" / Path(a.video).stem
    out_dir.mkdir(parents=True, exist_ok=True)
    roi = Zone("roi", cfg.roi).scaled(src.scale) if cfg.roi else None
    det = Detector(cfg.detector)
    vis_fps = cfg.video.sample_fps or src.fps
    vis = Visualizer(show=a.show, save_path=out_dir / "detections.mp4" if a.save else None, fps=vis_fps)
    if a.show and not vis.show:
        print("[viz] this OpenCV build has no GUI (headless): use --save to get an annotated video")

    print(f"[video] {src.info()}")
    print(f"[detector] device={det.device} classes={ {i: det.model.names[i] for i in det.classes.ids} }"
          + (f" MISSING={det.classes.missing}" if det.classes.missing else ""))

    per_class, conf_by_class, frames, frames_with = Counter(), defaultdict(list), 0, 0
    loop_ms, t_wall = [], time.perf_counter()
    warmed = False
    for fr in src:
        t0 = time.perf_counter()
        if not warmed:
            det.warmup(fr.image)
            warmed = True
            t_wall = time.perf_counter()
        dets = det.detect(fr.image, fr.t, fr.index)
        if roi is not None:
            dets = [d for d in dets if roi.contains(*d.ground_point)]
        frames += 1
        frames_with += bool(dets)
        for d in dets:
            per_class[d.cls] += 1
            conf_by_class[d.cls].append(d.conf)
        if vis.save_path or vis.show:
            fps_now = 1000.0 / statistics.mean(loop_ms[-20:]) if loop_ms else 0.0
            hud = {"camera": cfg.camera_id, "time": fmt_time(fr.t), "frame": fr.index,
                   "objects": len(dets), "proc fps": f"{fps_now:.1f}"}
            vis.push(vis.draw(fr.image, dets, hud, roi))
            if vis.quit:
                break
        loop_ms.append((time.perf_counter() - t0) * 1000.0)
    vis.close()
    wall = time.perf_counter() - t_wall

    summary = {
        "camera_id": cfg.camera_id, "video": src.info(), "timestamp_source": src.timestamp_source,
        "device": str(det.device), "imgsz": cfg.detector.imgsz, "frames_analysed": frames,
        "frames_with_detections": frames_with,
        "detections_per_class": dict(per_class),
        "mean_conf_per_class": {k: round(statistics.mean(v), 3) for k, v in conf_by_class.items()},
        "processing_fps": round(frames / wall, 2) if wall > 0 else None,
        "inference_ms_median": round(statistics.median(det.infer_ms), 1) if det.infer_ms else None,
        "inference_ms_p95": round(float(np.percentile(det.infer_ms, 95)), 1) if det.infer_ms else None,
        "loop_ms_median": round(statistics.median(loop_ms), 1) if loop_ms else None,
        "gpu": gpu_status(), "gui_window": vis.show,
        "annotated_video": str(vis.save_path) if vis.save_path else None,
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return summary


def cmd_track(a, mode="track"):
    """Phases 2-6 share one pipeline; the mode decides how far it goes."""
    cfg_path = resolve_camera_config(a.video, a.config) if a.config == DEFAULT_CONFIG else Path(a.config)
    cfg = load_camera_config(cfg_path)
    if cfg_path != Path(DEFAULT_CONFIG) and "hazards" not in (yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}):
        cfg.hazards = load_camera_config(DEFAULT_CONFIG).hazards       # per-camera file inherits hazard settings
    if getattr(a, "hazard_weights", None):
        cfg.hazards.enabled, cfg.hazards.weights = True, a.hazard_weights
    if getattr(a, "no_hazards", False):
        cfg.hazards.enabled = False
    entry = apply_annotation(cfg, a.video, a.annotations)
    if entry:
        print(f"[annotation] crop={cfg.video.crop} segment=[{cfg.video.start_s}, {cfg.video.end_s}]")
    thr = load_thresholds(getattr(a, "thresholds", None) or DEFAULT_THRESHOLDS)
    folder = {"track": "phase2", "analyze": "phase3", "collisions": "phase5", "run": "run"}[mode]
    out_dir = Path(a.out) if getattr(a, "out", None) else ROOT / "outputs" / folder / Path(a.video).stem
    if a.show and not gui_available():
        print("[viz] this OpenCV build has no GUI (headless): use --save to get an annotated video")
    pipe = Pipeline(cfg, thr, a.video, out_dir, mode=mode, save_video=a.save, show=a.show,
                    max_seconds=a.max_seconds, cfg_name=cfg_path.name)
    summary = pipe.run()
    print(json.dumps(summary, indent=2, default=str))
    return summary, pipe


def load_image(path):
    """OpenCV cannot read AVIF/WEBP everywhere; Pillow can."""
    from PIL import Image
    with Image.open(path) as im:
        return cv2.cvtColor(np.array(im.convert("RGB")), cv2.COLOR_RGB2BGR)


def cmd_audit_images(a):
    """Coverage check of the pretrained detector on still images (no ground truth: not mAP)."""
    cfg = load_camera_config(a.config)
    det = Detector(cfg.detector)
    folder = Path(a.folder)
    out_dir = ROOT / "outputs" / "phase1" / f"audit_{folder.name}"
    files = sorted(p for p in folder.rglob("*") if p.suffix.lower() in IMG_EXT)
    if not files:
        raise SystemExit(f"No images in {folder}")
    print(f"[audit] {len(files)} images, device={det.device}, imgsz={cfg.detector.imgsz}, conf>={cfg.detector.conf}")
    vis = Visualizer()
    det.warmup(load_image(files[0]))
    stats = defaultdict(lambda: {"images": 0, "with_vehicle": 0, "with_any": 0, "classes": Counter(),
                                 "top_vehicle_conf": []})
    rows = []
    for p in files:
        cat = p.parent.relative_to(folder).as_posix() or "."
        img = load_image(p)
        dets = det.detect(img, 0.0, 0)
        s = stats[cat]
        s["images"] += 1
        veh = [d for d in dets if d.group == "vehicle"]
        s["with_vehicle"] += bool(veh)
        s["with_any"] += bool(dets)
        s["classes"].update(d.cls for d in dets)
        if veh:
            s["top_vehicle_conf"].append(max(d.conf for d in veh))
        rows.append({"file": str(p.relative_to(folder)), "category": cat, "n": len(dets),
                     "classes": dict(Counter(d.cls for d in dets)),
                     "top_vehicle_conf": round(max((d.conf for d in veh), default=0.0), 3)})
        dst = out_dir / cat / (p.stem + ".jpg")
        dst.parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(dst), vis.draw(img, dets))

    table = {}
    print(f"\n{'category':28s} {'imgs':>4s} {'veh%':>5s} {'any%':>5s} {'medVehConf':>10s}  classes")
    for cat, s in sorted(stats.items()):
        med = round(statistics.median(s["top_vehicle_conf"]), 2) if s["top_vehicle_conf"] else None
        table[cat] = {"images": s["images"], "pct_with_vehicle": round(100 * s["with_vehicle"] / s["images"], 1),
                      "pct_with_any": round(100 * s["with_any"] / s["images"], 1),
                      "median_top_vehicle_conf": med, "classes": dict(s["classes"])}
        print(f"{cat:28s} {s['images']:4d} {table[cat]['pct_with_vehicle']:5.0f} {table[cat]['pct_with_any']:5.0f} "
              f"{str(med):>10s}  {dict(s['classes'].most_common(4))}")
    total = sum(s["images"] for s in stats.values())
    with_veh = sum(s["with_vehicle"] for s in stats.values())
    report = {"images": total, "pct_with_vehicle": round(100 * with_veh / total, 1),
              "inference_ms_median": round(statistics.median(det.infer_ms), 1), "per_category": table,
              "missed_vehicle_files": [r["file"] for r in rows if r["top_vehicle_conf"] == 0.0], "per_image": rows,
              "gpu": gpu_status()}
    (out_dir / "audit.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nTOTAL {total} images, vehicle found in {report['pct_with_vehicle']}%, "
          f"median inference {report['inference_ms_median']} ms -> {out_dir}")
    return report


def main():
    ap = argparse.ArgumentParser(description="PrahariX collision POC")
    sub = ap.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("detect", help="Phase 1: run YOLO11 detection on a video")
    d.add_argument("--video", required=True)
    d.add_argument("--config", default=DEFAULT_CONFIG)
    d.add_argument("--show", action="store_true", help="live window (needs GUI-enabled OpenCV)")
    d.add_argument("--save", action="store_true", help="write outputs/phase1/<video>/detections.mp4")
    d.add_argument("--max-seconds", type=float, default=None)
    d.add_argument("--annotations", default=None, help="annotations.yaml with crop/segment per video")
    d.set_defaults(fn=cmd_detect)
    k = sub.add_parser("track", help="Phase 2: detection + ByteTrack + ID stitching on a video")
    k.add_argument("--video", required=True)
    k.add_argument("--config", default=DEFAULT_CONFIG)
    k.add_argument("--annotations", default=None, help="annotations.yaml with crop/segment per video")
    k.add_argument("--show", action="store_true")
    k.add_argument("--save", action="store_true", help="write outputs/phase2/<video>/tracks.mp4")
    k.add_argument("--max-seconds", type=float, default=None)
    k.set_defaults(fn=lambda a: cmd_track(a, "track"))
    z = sub.add_parser("analyze", help="Phase 3: tracking + motion analytics + potential-conflict episodes")
    z.add_argument("--video", required=True)
    z.add_argument("--config", default=DEFAULT_CONFIG)
    z.add_argument("--thresholds", default=str(ROOT / "config" / "collision_thresholds.yaml"))
    z.add_argument("--annotations", default=None)
    z.add_argument("--show", action="store_true")
    z.add_argument("--save", action="store_true", help="write outputs/phase3/<video>/analytics.mp4")
    z.add_argument("--max-seconds", type=float, default=None)
    z.set_defaults(fn=lambda a: cmd_track(a, "analyze"))
    c = sub.add_parser("collisions", help="Phase 5: full pipeline up to collision decisions")
    c.add_argument("--video", required=True)
    c.add_argument("--config", default=DEFAULT_CONFIG)
    c.add_argument("--thresholds", default=str(ROOT / "config" / "collision_thresholds.yaml"))
    c.add_argument("--annotations", default=None)
    c.add_argument("--show", action="store_true")
    c.add_argument("--save", action="store_true", help="write outputs/phase5/<video>/collisions.mp4")
    c.add_argument("--max-seconds", type=float, default=None)
    c.set_defaults(fn=lambda a: cmd_track(a, "collisions"))
    r = sub.add_parser("run", help="Phase 6: complete system -> incident records, clips, snapshots")
    r.add_argument("--video", required=True)
    r.add_argument("--config", default=DEFAULT_CONFIG)
    r.add_argument("--thresholds", default=DEFAULT_THRESHOLDS)
    r.add_argument("--annotations", default=None)
    r.add_argument("--out", default=None, help="output folder (default outputs/run/<video>)")
    r.add_argument("--show", action="store_true")
    r.add_argument("--save", action="store_true", help="also write the full annotated video run.mp4")
    r.add_argument("--max-seconds", type=float, default=None)
    r.add_argument("--hazard-weights", default=None, help="pothole/garbage model (.pt); enables hazard detection")
    r.add_argument("--no-hazards", action="store_true", help="turn hazard detection off")
    r.set_defaults(fn=lambda a: cmd_track(a, "run"))
    i = sub.add_parser("audit-images", help="Phase 1: detector coverage on a folder of still images")
    i.add_argument("--folder", required=True)
    i.add_argument("--config", default=DEFAULT_CONFIG)
    i.set_defaults(fn=cmd_audit_images)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
