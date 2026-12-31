# PrahariX: CCTV Collision Detection POC

Processes fixed-camera CCTV video, detects and tracks road users, analyses their motion and interactions,
and reports collision incidents (vehicle-vehicle, vehicle-pedestrian, vehicle-object) with timestamp,
involved objects, evidence, a video clip and a JSON record.

> **Status (2026-11-13):** Phases 1-6 done. The system runs end to end and passes 129 tests on simulated
> traffic. On real reels it finds some crashes, but precision is low in dense traffic and light
> pedestrian/scooter impacts can be missed. **Phase 7 (evaluation and tuning) is blocked on annotations
> and accident-free footage**; see [docs/PHASE5_REPORT.md](docs/PHASE5_REPORT.md) and
> [docs/PHASE6_REPORT.md](docs/PHASE6_REPORT.md).

## Quick start
```bash
pip install -r requirements.txt
python main.py run --video accident/Video-86381.mp4 --annotations accident/annotations.yaml
```
Output in `outputs/run/<video>/`: `events.json`, `events.csv`, `events/<id>.json`, `clips/<id>.mp4`,
`snapshots/<id>.jpg`, plus `decisions.json`, `dismissed.json` (every rejected interaction and why),
`conflicts.json`, `kinematics.csv`, `tracks.json`, `summary.json`.

Add `--show` for a live window (Space pauses, q or Esc stops; boxes, IDs, speed, riders, interaction states and a red/orange alert banner are drawn on screen), `--save` for a full annotated video (`run.mp4`),
`--max-seconds N` for a quick test.

## Commands
| Command | What it does |
|---|---|
| `main.py detect --video V [--save]` | YOLO11 detection only (Phase 1) |
| `main.py audit-images --folder F` | detector coverage on still images |
| `main.py track --video V [--save]` | + ByteTrack, ID stitching, trajectories (Phase 2) |
| `main.py analyze --video V [--save]` | + kinematics, TTC/PET, conflict episodes (Phase 3) |
| `main.py collisions --video V [--save]` | + collision engine decisions (Phase 5) |
| `main.py run --video V [--save]` | complete system with incident records and clips (Phase 6) |
| `tools/profile_videos.py --folder F` | profile reels: duplicates, scene cuts, CCTV crop |
| `tools/make_annotation_template.py --folder F` | create `F/annotations.yaml` to fill in |
| `tools/calibrate.py calib/zone/check --video V ...` | camera calibration and obstacle/crossing zones |
| `python -m pytest tests -q` | 129 tests |
| `python tests/make_demo.py` | synthetic demo through the full pipeline -> `outputs/demo/` |

`--annotations accident/annotations.yaml` applies each video's crop and valid segment.
Per-camera settings go in `config/cameras/<video stem>.yaml` (picked up automatically; made by `tools/calibrate.py`).

## Architecture (`praharix/`)
```
video/source.py            timestamps (container PTS), time-based sampling, crop, resize
detection/                 YOLO11 (class names resolved from the weights), groups vehicle / vru / static
tracking/                  ByteTrack on our detections, track history, ID stitching (undo on proof of error)
calibration/               road-plane homography (optional), zones: roi/lane/crossing/intersection/obstacle
analytics/                 kinematics (local polynomial fits on timestamps), proximity, TTC, PET,
                           rider association, live conflict episodes
collision_engine/          per-interaction state machine, evidence scoring, V2V / V2P / V2S rules,
                           collision manager (cooldown, expiry, incident grouping)
verification/              rolling JPEG buffer, clip rendering, incident-level verification
events/                    incident records -> JSON / CSV / clips / snapshots
pipeline.py                the processing loop (modes track / analyze / collisions / run)
visualization/             overlays: tracks, trails, speeds, conflicts, interaction states, decisions
```
Configuration: `config/camera_config.yaml` (camera, detector, tracker, zones, calibration) and
`config/collision_thresholds.yaml` (analytics, conflict, collision, events). Thresholds are documented there
and in the module docstrings.

## How a collision is decided (short version)
1. **Potential conflict**: a moving vehicle and another object approaching with TTC <= 1.5 s (or very close boxes).
2. **Suspected**: dangerously close (box gap <= 0.15 body-lengths, TTC ~0, or obstacle reached).
3. **Temporal verification**: wait ~3 s for the aftermath, then score evidence:
   contact, approach, *sustained* physical reaction (abrupt velocity change, struck object displaced,
   pedestrian thrown or fallen, overturn) and post-impact behaviour (stopped, stayed together).
4. **Decision**: LIKELY_COLLISION / SUSPECTED_COLLISION / NEAR_MISS (evasive action, no contact) / dismissed.
   Box overlap alone, TTC alone, braking alone or a lost track never make a collision.
5. **Incident**: decisions about the same crash are merged; one record + clip per incident.

## Documentation
[docs/PLAN.md](docs/PLAN.md) (architecture, risks) and one report per phase:
[1](docs/PHASE1_REPORT.md) [2](docs/PHASE2_REPORT.md) [3](docs/PHASE3_REPORT.md) [4](docs/PHASE4_REPORT.md)
[5](docs/PHASE5_REPORT.md) [6](docs/PHASE6_REPORT.md): files, maths, test results, real-clip findings, limitations.

## Hardware
RTX 4060 Laptop (8 GB): `yolo11s` at 960 px, 13-60 FPS end to end depending on scene density, < 0.2 GB VRAM
(PyTorch), 25-130 MB for the clip buffer. Use `video.sample_fps` or `detector.imgsz: 640` if the laptop runs hot.
OpenCV must be the GUI build (`opencv-python`, not `opencv-python-headless`) for `--show`.

## Road hazards: potholes and garbage
`run` also flags potholes and garbage with a second YOLO model (`praharix/hazards/`), stored in
`models/hazards.pt` (trained in `../Prahari mark 2`, see its `TRAIN_MANUAL.md`; after retraining copy the new
`best.pt` over it). On a fixed camera a hazard is confirmed only when seen at
the same place in >= 5 of 8 once-per-second checks over >= 3 s; checks hidden by traffic are skipped;
each hazard is reported once (`hazards.json`, `hazards.csv`, `hazard_snapshots/`). Until the trained
weights exist the feature switches itself off. `--hazard-weights <file.pt>` / `--no-hazards` override.
Details: `docs/PrahariX_POC_Documentation.md` section 4A.

## Known limitations
See the Phase 5 and 6 reports. In short: no ground-truth evaluation yet, many false SUSPECTED/NEAR_MISS events in
dense mixed traffic, light VRU impacts in low-resolution footage are weak, assumes a fixed camera.

## Desktop app (easiest way to use the POC)

```powershell
python app.py
```
- **Detection tab**: pick a video file (Browse) or type an RTSP/HTTP stream URL or webcam number, optionally
  *Draw region* (left-click corners, right-click to finish), then **Start / Pause / Stop**. The annotated video
  plays live; counters show vehicles, pedestrians, collisions, near misses, potholes and garbage; the alert list
  opens the event clip on double-click.
- **History tab**: every past run (app, `main.py run`, batch) with its events and hazards; double-click to play a
  clip or open a hazard snapshot.
- App results go to `outputs/ui/<source>_<date-time>/` (same files as `main.py run`).
