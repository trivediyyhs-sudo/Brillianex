"""PrahariX Local Web Bridge (runs on the visitor's PC with Python + NVIDIA CUDA GPU).

Place this file in your PrahariX POC root folder alongside:
  - app.py
  - main.py
  - praharix/
  - config/camera_config.yaml & config/collision_thresholds.yaml
  - models/hazards.pt (optional; switches off automatically if missing)

Install bridge dependencies (in addition to requirements.txt):
  pip install fastapi uvicorn python-multipart

Start the local bridge:
  python praharix_web_bridge.py

Then open the PrahariX Local Demo page on the website and click "Check local bridge".
"""
from datetime import datetime
from pathlib import Path
import json
import os
import re
import sys
import tempfile

if sys.version_info < (3, 10):
    raise SystemExit("Python 3.10 or newer is required to run the PrahariX local bridge.")

try:
    import torch
except ImportError as exc:
    raise SystemExit("PyTorch with CUDA is required. Install it from https://pytorch.org/get-started/locally/") from exc

try:
    from fastapi import FastAPI, File, Form, HTTPException, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import FileResponse
    import uvicorn
except ImportError as exc:
    raise SystemExit("Install bridge deps first: pip install fastapi uvicorn python-multipart") from exc

ROOT = Path(__file__).resolve().parent
DEFAULT_CONFIG = ROOT / "config" / "camera_config.yaml"
DEFAULT_THRESHOLDS = ROOT / "config" / "collision_thresholds.yaml"
OUT_ROOT = ROOT / "outputs" / "web_demo"
ALLOWED_EXT = {".mp4", ".avi", ".mkv", ".mov", ".ts", ".flv"}
MAX_UPLOAD_BYTES = 500 * 1024 * 1024  # 500 MB safety cap

app = FastAPI(title="PrahariX Local GPU Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def safe_stem(filename: str) -> str:
    base = Path(filename or "upload.mp4").stem
    cleaned = re.sub(r"[^A-Za-z0-9_-]+", "_", base).strip("_")
    return cleaned[:64] or "upload"


def gpu_info() -> dict:
    has_cuda = bool(torch.cuda.is_available())
    name = None
    vram_gb = 0.0
    if has_cuda:
        name = torch.cuda.get_device_name(0)
        props = torch.cuda.get_device_properties(0)
        vram_gb = round(props.total_memory / (1024 ** 3), 2)
    return {
        "python": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "cuda_available": has_cuda,
        "gpu_name": name,
        "vram_gb": vram_gb,
        "min_vram_gb": 6.0,
        "meets_gpu_requirement": has_cuda and vram_gb >= 5.5,
    }


@app.get("/health")
def health():
    info = gpu_info()
    try:
        import praharix.pipeline  # noqa: F401
        has_pkg = True
    except ImportError:
        has_pkg = False
    info["praharix_package_found"] = has_pkg
    info["config_found"] = DEFAULT_CONFIG.exists() and DEFAULT_THRESHOLDS.exists()
    info["ready"] = bool(info["meets_gpu_requirement"] and has_pkg and info["config_found"])
    return info


@app.post("/analyze")
async def analyze_video(
    video: UploadFile = File(...),
    hazards: bool = Form(True),
    save_video: bool = Form(True),
    roi_json: str = Form("[]"),
):
    info = gpu_info()
    if not info["meets_gpu_requirement"]:
        raise HTTPException(
            status_code=400,
            detail="NVIDIA CUDA GPU with at least 6 GB VRAM is required to run the PrahariX demo.",
        )

    ext = Path(video.filename or "").suffix.lower()
    if ext not in ALLOWED_EXT:
        raise HTTPException(status_code=400, detail=f"Unsupported video format: {ext or 'unknown'}")

    try:
        from praharix.config import load_camera_config, load_thresholds
        from praharix.pipeline import Pipeline
    except ImportError as exc:
        raise HTTPException(
            status_code=500,
            detail="praharix/ package not found. Place praharix_web_bridge.py in the PrahariX POC root folder.",
        ) from exc

    if not DEFAULT_CONFIG.exists() or not DEFAULT_THRESHOLDS.exists():
        raise HTTPException(
            status_code=500,
            detail="Missing config/camera_config.yaml or config/collision_thresholds.yaml.",
        )

    run_id = f"{safe_stem(video.filename)}_{datetime.now():%Y%m%d_%H%M%S}"
    out_dir = OUT_ROOT / run_id
    out_dir.mkdir(parents=True, exist_ok=True)

    tmp_path = None
    try:
        total = 0
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext, dir=out_dir) as tmp:
            tmp_path = Path(tmp.name)
            while chunk := await video.read(1024 * 1024):
                total += len(chunk)
                if total > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Video exceeds 500 MB upload limit.")
                tmp.write(chunk)

        cfg = load_camera_config(DEFAULT_CONFIG)
        cfg.hazards.enabled = bool(hazards) and bool(cfg.hazards.enabled)

        try:
            roi_pts = json.loads(roi_json)
            if isinstance(roi_pts, list) and len(roi_pts) >= 3:
                cfg.roi = [[round(float(p[0]), 1), round(float(p[1]), 1)] for p in roi_pts]
        except Exception:
            pass

        thr = load_thresholds(DEFAULT_THRESHOLDS)
        pipe = Pipeline(
            cfg,
            thr,
            str(tmp_path),
            out_dir,
            mode="run",
            save_video=bool(save_video),
            cfg_name=DEFAULT_CONFIG.name,
        )
        summary = pipe.run()

        events_data = []
        events_file = out_dir / "events.json"
        if events_file.exists():
            events_data = json.loads(events_file.read_text(encoding="utf-8")).get("events", [])

        hazards_data = []
        hazards_file = out_dir / "hazards.json"
        if hazards_file.exists():
            hazards_data = json.loads(hazards_file.read_text(encoding="utf-8")).get("hazards", [])

        run_mp4 = out_dir / "run.mp4"
        return {
            "run_id": run_id,
            "gpu": info,
            "summary": summary,
            "events": events_data,
            "hazards": hazards_data,
            "annotated_video_url": f"/outputs/{run_id}/run.mp4" if run_mp4.exists() else None,
        }
    finally:
        if tmp_path and tmp_path.exists():
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


@app.get("/outputs/{run_id}/{filename}")
def get_output(run_id: str, filename: str):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", run_id) or not re.fullmatch(r"[A-Za-z0-9_.-]+", filename):
        raise HTTPException(status_code=400, detail="Invalid output path.")
    target = (OUT_ROOT / run_id / filename).resolve()
    if not str(target).startswith(str(OUT_ROOT.resolve())) or not target.exists():
        raise HTTPException(status_code=404, detail="Output file not found.")
    return FileResponse(target)


if __name__ == "__main__":
    info = gpu_info()
    print("PrahariX Local Bridge starting on http://127.0.0.1:8000")
    print(f"Python: {info['python']} | CUDA: {info['cuda_available']} | GPU: {info['gpu_name']} ({info['vram_gb']} GB)")
    if not info["meets_gpu_requirement"]:
        print("WARNING: NVIDIA CUDA GPU with >= 6 GB VRAM not detected. Analysis endpoint will stay locked.")
    uvicorn.run(app, host="127.0.0.1", port=8000)
