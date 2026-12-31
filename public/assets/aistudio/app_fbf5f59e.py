"""PrahariX desktop app (POC): run the full pipeline on a video file, RTSP stream or webcam and watch it live.

    python app.py

Detection tab: choose a source, optionally draw a region of interest, Start / Pause / Stop. The annotated
video plays on the right; live counters and an alert list (collisions, potholes, garbage) on the left.
History tab: every past run (this app, `main.py run`, batch runs) with its events and hazards; double-click
an event to play its clip, a hazard to open its snapshot.
Outputs of app runs: outputs/ui/<source>_<date-time>/ (same files as `main.py run`).
"""
import json
import os
import queue
import threading
import time
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

import cv2
import yaml
from PIL import Image, ImageTk

from praharix.config import load_camera_config, load_thresholds, resolve_camera_config
from praharix.pipeline import Pipeline, open_source

ROOT = Path(__file__).resolve().parent
DEFAULT_CONFIG = ROOT / "config" / "camera_config.yaml"
DEFAULT_THRESHOLDS = ROOT / "config" / "collision_thresholds.yaml"
OUT_ROOT = ROOT / "outputs"

BG, PANEL, CARD, FG, MUTED = "#0f172a", "#1e293b", "#273449", "#e2e8f0", "#94a3b8"
ACCENT, RED, ORANGE, YELLOW, PURPLE, BROWN, GREEN = ("#38bdf8", "#ef4444", "#f97316", "#facc15", "#c084fc",
                                                     "#d6a15b", "#22c55e")
CLASS_COLOR = {"LIKELY_COLLISION": RED, "SUSPECTED_COLLISION": ORANGE, "NEAR_MISS": YELLOW,
               "pothole": PURPLE, "garbage": BROWN}
CLASS_LABEL = {"LIKELY_COLLISION": "Likely collision", "SUSPECTED_COLLISION": "Suspected collision",
               "NEAR_MISS": "Near miss"}


def is_stream(src):
    return "://" in src or src.strip().isdigit()


def source_name(src):
    if is_stream(src):
        return "stream" if "://" in src else f"webcam{src.strip()}"
    return Path(src).stem


def load_config(src):
    """Same rules as `main.py run`: per-camera file if present (inherits the default hazard section)."""
    cfg_path = DEFAULT_CONFIG if is_stream(src) else resolve_camera_config(src, DEFAULT_CONFIG)
    cfg = load_camera_config(cfg_path)
    if cfg_path != DEFAULT_CONFIG and "hazards" not in (yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}):
        cfg.hazards = load_camera_config(DEFAULT_CONFIG).hazards
    return cfg, cfg_path


def open_path(p):
    p = Path(p)
    if p.exists():
        os.startfile(str(p))
    else:
        messagebox.showwarning("PrahariX", f"Not found:\n{p}")


# ---------------------------------------------------------------------------------------------- worker
class Runner(threading.Thread):
    """Runs one Pipeline in the background; the UI reads `frame`, `hud`, `pipe` and the log queue."""

    def __init__(self, src, cfg, cfg_name, out_dir, save_video, view_size):
        super().__init__(daemon=True)
        self.src, self.cfg, self.cfg_name, self.out_dir, self.save_video = src, cfg, cfg_name, out_dir, save_video
        self.view_size = view_size                 # callable -> (w, h) of the video panel
        self.logq = queue.Queue()
        self.lock = threading.Lock()
        self.frame, self.frame_id = None, 0
        self.pipe, self.summary, self.error = None, None, None
        self.paused, self.stop_flag, self.done = False, False, False

    def log(self, msg):
        self.logq.put(str(msg))

    def on_frame(self, img):
        w, h = self.view_size()
        ih, iw = img.shape[:2]
        f = min(w / iw, h / ih)
        if f > 0 and abs(f - 1.0) > 0.01:
            img = cv2.resize(img, (max(1, int(iw * f)), max(1, int(ih * f))), interpolation=cv2.INTER_AREA)
        rgb = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
        with self.lock:
            self.frame, self.frame_id = rgb, self.frame_id + 1
        while self.paused and not self.stop_flag:
            time.sleep(0.05)
        if self.stop_flag and self.pipe is not None:
            self.pipe.vis.quit = True

    def run(self):
        try:
            self.log(f"Loading models for {self.src} ...")
            thr = load_thresholds(DEFAULT_THRESHOLDS)
            self.pipe = Pipeline(self.cfg, thr, self.src, self.out_dir, mode="run", save_video=self.save_video,
                                 log=self.log, cfg_name=self.cfg_name, on_frame=self.on_frame)
            if self.stop_flag:
                self.pipe.vis.quit = True
            self.summary = self.pipe.run()
            self.log(f"Finished. Results saved to {self.out_dir}")
        except Exception as e:                     # shown in the UI, never a silent crash
            self.error = e
            self.log(f"ERROR: {e}")
        finally:
            self.done = True


# ---------------------------------------------------------------------------------------------- app
class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("PrahariX - Road Safety Monitoring (POC)")
        self.geometry("1440x860")
        self.minsize(1100, 680)
        self.configure(bg=BG)
        self.runner = None
        self.roi_points, self.roi_mode, self.roi_preview = [], False, None
        self.preview_img, self.photo = None, None
        self.view_scale, self.view_off = 1.0, (0, 0)
        self.seen_events, self.seen_hazards = 0, set()
        self.alert_items = {}
        self._style()
        self._build()
        self.after(40, self._tick)
        self.protocol("WM_DELETE_WINDOW", self._on_close)

    # ------------------------------------------------------------------ look
    def _style(self):
        s = ttk.Style(self)
        s.theme_use("clam")
        s.configure(".", background=PANEL, foreground=FG, fieldbackground=CARD, bordercolor=CARD,
                    font=("Segoe UI", 10))
        s.configure("TNotebook", background=BG, borderwidth=0)
        s.configure("TNotebook.Tab", background=PANEL, foreground=MUTED, padding=(18, 8), font=("Segoe UI", 10, "bold"))
        s.map("TNotebook.Tab", background=[("selected", CARD)], foreground=[("selected", ACCENT)])
        s.configure("TFrame", background=PANEL)
        s.configure("Card.TFrame", background=CARD)
        s.configure("TLabel", background=PANEL, foreground=FG)
        s.configure("Muted.TLabel", background=PANEL, foreground=MUTED, font=("Segoe UI", 9))
        s.configure("Head.TLabel", background=PANEL, foreground=ACCENT, font=("Segoe UI", 10, "bold"))
        s.configure("TCheckbutton", background=PANEL, foreground=FG)
        s.map("TCheckbutton", background=[("active", PANEL)])
        s.configure("TRadiobutton", background=PANEL, foreground=FG)
        s.map("TRadiobutton", background=[("active", PANEL)])
        s.configure("TEntry", foreground=FG, insertcolor=FG)
        s.configure("TButton", background=CARD, foreground=FG, padding=6, borderwidth=0)
        s.map("TButton", background=[("active", "#334155"), ("disabled", PANEL)], foreground=[("disabled", "#475569")])
        for name, col in (("Start", GREEN), ("Stop", RED), ("Pause", ORANGE)):
            s.configure(f"{name}.TButton", background=col, foreground="#0b1120", font=("Segoe UI", 10, "bold"))
            s.map(f"{name}.TButton", background=[("disabled", CARD), ("active", col)])
        s.configure("Treeview", background=CARD, fieldbackground=CARD, foreground=FG, rowheight=24, borderwidth=0)
        s.configure("Treeview.Heading", background=PANEL, foreground=ACCENT, font=("Segoe UI", 9, "bold"))
        s.map("Treeview", background=[("selected", "#0e7490")])

    def _build(self):
        head = tk.Frame(self, bg=BG)
        head.pack(fill="x", padx=16, pady=(10, 4))
        tk.Label(head, text="PrahariX", bg=BG, fg=ACCENT, font=("Segoe UI", 20, "bold")).pack(side="left")
        tk.Label(head, text="  AI road-safety monitoring  -  collisions, near misses, potholes, garbage",
                 bg=BG, fg=MUTED, font=("Segoe UI", 11)).pack(side="left", pady=(8, 0))
        self.status = tk.Label(head, text="Idle", bg=BG, fg=MUTED, font=("Segoe UI", 10, "bold"))
        self.status.pack(side="right")

        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=10, pady=(0, 10))
        det, hist = ttk.Frame(nb), ttk.Frame(nb)
        nb.add(det, text="Detection")
        nb.add(hist, text="History")
        nb.bind("<<NotebookTabChanged>>", lambda e: nb.index("current") == 1 and self._load_history())
        self._build_detection(det)
        self._build_history(hist)

    # ------------------------------------------------------------------ detection tab
    def _build_detection(self, root):
        left = ttk.Frame(root, width=330)
        left.pack(side="left", fill="y", padx=(8, 6), pady=8)
        left.pack_propagate(False)
        right = ttk.Frame(root)
        right.pack(side="left", fill="both", expand=True, padx=(0, 8), pady=8)

        # source
        ttk.Label(left, text="SOURCE", style="Head.TLabel").pack(anchor="w", pady=(4, 2))
        self.src_kind = tk.StringVar(value="file")
        ttk.Radiobutton(left, text="Video file", variable=self.src_kind, value="file").pack(anchor="w")
        row = ttk.Frame(left)
        row.pack(fill="x", pady=2)
        self.file_var = tk.StringVar()
        ttk.Entry(row, textvariable=self.file_var).pack(side="left", fill="x", expand=True)
        ttk.Button(row, text="Browse", command=self._browse).pack(side="left", padx=(4, 0))
        ttk.Radiobutton(left, text="RTSP / HTTP stream or webcam number", variable=self.src_kind,
                        value="stream").pack(anchor="w", pady=(6, 0))
        self.stream_var = tk.StringVar(value="rtsp://")
        ttk.Entry(left, textvariable=self.stream_var).pack(fill="x", pady=2)

        # options
        ttk.Label(left, text="OPTIONS", style="Head.TLabel").pack(anchor="w", pady=(12, 2))
        self.hazards_on = tk.BooleanVar(value=True)
        self.save_on = tk.BooleanVar(value=False)
        ttk.Checkbutton(left, text="Collision & near-miss detection (always on)", state="disabled").pack(anchor="w")
        ttk.Checkbutton(left, text="Pothole & garbage detection", variable=self.hazards_on).pack(anchor="w")
        ttk.Checkbutton(left, text="Save full annotated video (run.mp4)", variable=self.save_on).pack(anchor="w")

        ttk.Label(left, text="REGION OF INTEREST", style="Head.TLabel").pack(anchor="w", pady=(12, 2))
        row = ttk.Frame(left)
        row.pack(fill="x")
        self.roi_btn = ttk.Button(row, text="Draw region", command=self._roi_start)
        self.roi_btn.pack(side="left", fill="x", expand=True)
        ttk.Button(row, text="Clear", command=self._roi_clear).pack(side="left", padx=(4, 0))
        self.roi_label = ttk.Label(left, text="Whole frame is analysed", style="Muted.TLabel")
        self.roi_label.pack(anchor="w")

        # controls
        row = ttk.Frame(left)
        row.pack(fill="x", pady=(14, 4))
        self.start_btn = ttk.Button(row, text="Start", style="Start.TButton", command=self._start)
        self.pause_btn = ttk.Button(row, text="Pause", style="Pause.TButton", command=self._pause, state="disabled")
        self.stop_btn = ttk.Button(row, text="Stop", style="Stop.TButton", command=self._stop, state="disabled")
        for b in (self.start_btn, self.pause_btn, self.stop_btn):
            b.pack(side="left", fill="x", expand=True, padx=2)

        # live counters
        ttk.Label(left, text="LIVE", style="Head.TLabel").pack(anchor="w", pady=(12, 2))
        grid = ttk.Frame(left)
        grid.pack(fill="x")
        self.counters = {}
        tiles = [("time", "Video time", FG), ("fps", "Processing FPS", FG),
                 ("veh", "Vehicles", ACCENT), ("ped", "Pedestrians", ACCENT),
                 ("LIKELY_COLLISION", "Likely collisions", RED), ("SUSPECTED_COLLISION", "Suspected", ORANGE),
                 ("NEAR_MISS", "Near misses", YELLOW), ("pothole", "Potholes", PURPLE), ("garbage", "Garbage", BROWN)]
        for i, (key, label, col) in enumerate(tiles):
            f = tk.Frame(grid, bg=CARD, padx=8, pady=4)
            f.grid(row=i // 2, column=i % 2, sticky="nsew", padx=2, pady=2)
            v = tk.Label(f, text="-", bg=CARD, fg=col, font=("Segoe UI", 15, "bold"))
            v.pack(anchor="w")
            tk.Label(f, text=label, bg=CARD, fg=MUTED, font=("Segoe UI", 8)).pack(anchor="w")
            self.counters[key] = v
        grid.columnconfigure(0, weight=1)
        grid.columnconfigure(1, weight=1)
        ttk.Button(left, text="Open results folder", command=self._open_out).pack(fill="x", pady=(10, 0))

        # video + alerts
        self.canvas = tk.Canvas(right, bg="#020617", highlightthickness=0)
        self.canvas.pack(fill="both", expand=True)
        self.canvas.bind("<Configure>", lambda e: self._redraw())
        self.canvas.bind("<Button-1>", self._roi_click)
        self.canvas.bind("<Button-3>", lambda e: self._roi_finish())
        self.view_wh = (960, 540)

        bottom = ttk.Frame(right)
        bottom.pack(fill="x", pady=(6, 0))
        al = ttk.Frame(bottom)
        al.pack(side="left", fill="both", expand=True)
        ttk.Label(al, text="ALERTS  (double-click to open clip / snapshot)", style="Head.TLabel").pack(anchor="w")
        self.alerts = ttk.Treeview(al, columns=("time", "type", "detail"), show="headings", height=6)
        for c, w in (("time", 90), ("type", 170), ("detail", 420)):
            self.alerts.heading(c, text=c.title())
            self.alerts.column(c, width=w, anchor="w")
        for k, col in CLASS_COLOR.items():
            self.alerts.tag_configure(k, foreground=col)
        self.alerts.pack(fill="both", expand=True)
        self.alerts.bind("<Double-1>", self._alert_open)
        lg = ttk.Frame(bottom, width=380)
        lg.pack(side="left", fill="both", padx=(6, 0))
        lg.pack_propagate(False)
        ttk.Label(lg, text="LOG", style="Head.TLabel").pack(anchor="w")
        self.logbox = tk.Text(lg, height=8, bg=CARD, fg=MUTED, bd=0, font=("Consolas", 8), wrap="word")
        self.logbox.pack(fill="both", expand=True)
        self._placeholder("Choose a video file or stream and press Start")

    def _placeholder(self, text):
        self.canvas.delete("all")
        self.canvas.create_text(self.canvas.winfo_width() // 2 or 480, self.canvas.winfo_height() // 2 or 270,
                                text=text, fill=MUTED, font=("Segoe UI", 14))

    def _source(self):
        if self.src_kind.get() == "file":
            return self.file_var.get().strip().strip('"')
        return self.stream_var.get().strip()

    def _browse(self):
        p = filedialog.askopenfilename(initialdir=str(ROOT), title="Choose a video",
                                       filetypes=[("Video", "*.mp4 *.avi *.mkv *.mov *.ts *.flv"), ("All files", "*.*")])
        if p:
            self.file_var.set(p)
            self.src_kind.set("file")
            self._roi_clear()

    # ------------------------------------------------------------------ ROI drawing
    def _roi_start(self):
        src = self._source()
        if not src or (not is_stream(src) and not Path(src).exists()):
            messagebox.showinfo("PrahariX", "Choose a video file or stream first.")
            return
        if self.runner and not self.runner.done:
            messagebox.showinfo("PrahariX", "Stop the current run before drawing a region.")
            return
        try:
            cfg, _ = load_config(src)
            vs = open_source(cfg, src)
            fr = next(iter(vs))
            vs.close()
        except Exception as e:
            messagebox.showerror("PrahariX", f"Cannot read the source:\n{e}")
            return
        self.roi_scale = vs.scale                   # ROI is stored in un-resized frame coordinates
        self.preview_img = Image.fromarray(cv2.cvtColor(fr.image, cv2.COLOR_BGR2RGB))
        self.roi_points, self.roi_mode = [], True
        self.roi_label.config(text="Left-click the corners, right-click to finish")
        self._redraw()

    def _roi_click(self, e):
        if not self.roi_mode:
            return
        x = (e.x - self.view_off[0]) / self.view_scale
        y = (e.y - self.view_off[1]) / self.view_scale
        self.roi_points.append((x, y))
        self._redraw()

    def _roi_finish(self):
        if not self.roi_mode:
            return
        self.roi_mode = False
        if len(self.roi_points) < 3:
            self.roi_points = []
            self.roi_label.config(text="Whole frame is analysed (a region needs at least 3 points)")
        else:
            self.roi_label.config(text=f"Region set: {len(self.roi_points)} corners (objects outside are ignored)")
        self._redraw()

    def _roi_clear(self):
        self.roi_points, self.roi_mode = [], False
        self.roi_label.config(text="Whole frame is analysed")
        self._redraw()

    # ------------------------------------------------------------------ run control
    def _start(self):
        src = self._source()
        if not src or src == "rtsp://":
            messagebox.showinfo("PrahariX", "Choose a video file or enter a stream URL.")
            return
        if not is_stream(src) and not Path(src).exists():
            messagebox.showerror("PrahariX", f"File not found:\n{src}")
            return
        cfg, cfg_path = load_config(src)
        cfg.hazards.enabled = self.hazards_on.get() and cfg.hazards.enabled
        if self.roi_points:
            s = getattr(self, "roi_scale", 1.0) or 1.0
            cfg.roi = [[round(x / s, 1), round(y / s, 1)] for x, y in self.roi_points]
        out = OUT_ROOT / "ui" / f"{source_name(src)}_{datetime.now():%Y%m%d_%H%M%S}"
        self.roi_mode, self.preview_img = False, None
        self.alerts.delete(*self.alerts.get_children())
        self.alert_items.clear()
        self.logbox.delete("1.0", "end")
        self.seen_events, self.seen_hazards = 0, set()
        for v in self.counters.values():
            v.config(text="-")
        self.current_out = out
        self.runner = Runner(src, cfg, cfg_path.name, out, self.save_on.get(), lambda: self.view_wh)
        self.runner.start()
        self._placeholder("Loading models ...")
        self.start_btn.config(state="disabled")
        self.pause_btn.config(state="normal", text="Pause")
        self.stop_btn.config(state="normal")
        self.status.config(text="Running", fg=GREEN)

    def _pause(self):
        r = self.runner
        if not r or r.done:
            return
        r.paused = not r.paused
        self.pause_btn.config(text="Resume" if r.paused else "Pause")
        self.status.config(text="Paused" if r.paused else "Running", fg=ORANGE if r.paused else GREEN)

    def _stop(self):
        r = self.runner
        if r and not r.done:
            r.stop_flag, r.paused = True, False
            if r.pipe is not None:
                r.pipe.vis.quit = True
            self.status.config(text="Stopping - saving results ...", fg=ORANGE)
            self.stop_btn.config(state="disabled")
            self.pause_btn.config(state="disabled")

    def _open_out(self):
        out = getattr(self, "current_out", None)
        open_path(out if out and out.exists() else OUT_ROOT)

    # ------------------------------------------------------------------ UI loop
    def _tick(self):
        try:
            self._poll()
        finally:
            self.after(40, self._tick)

    def _poll(self):
        r = self.runner
        if r is None:
            return
        while not r.logq.empty():
            self.logbox.insert("end", r.logq.get_nowait() + "\n")
            self.logbox.see("end")
        with r.lock:
            frame, fid = r.frame, r.frame_id
        if frame is not None and fid != getattr(self, "_shown_id", -1):
            self._shown_id = fid
            self.photo = ImageTk.PhotoImage(frame)
            cw, ch = self.canvas.winfo_width(), self.canvas.winfo_height()
            self.canvas.delete("all")
            self.canvas.create_image(cw // 2, ch // 2, image=self.photo)
        pipe = r.pipe
        if pipe is not None:
            hud = pipe.last_hud
            if hud:
                self.counters["time"].config(text=hud.get("time", "-").split(".")[0])
                self.counters["fps"].config(text=hud.get("proc fps", "-"))
                vp = str(hud.get("vehicles / pedestrians", "- / -")).split("/")
                self.counters["veh"].config(text=vp[0].strip())
                self.counters["ped"].config(text=vp[-1].strip())
            recs = pipe.records
            for c in ("LIKELY_COLLISION", "SUSPECTED_COLLISION", "NEAR_MISS"):
                self.counters[c].config(text=str(sum(x["classification"] == c for x in recs)))
            for rec in recs[self.seen_events:]:
                who = ", ".join(f"{o['class']} #{o['track_id']}" for o in rec.get("objects", []))
                iid = self.alerts.insert("", 0, tags=(rec["classification"],), values=(
                    rec["timestamp"].split(".")[0], CLASS_LABEL.get(rec["classification"], rec["classification"]),
                    f"{rec.get('category', '')}  conf {rec['confidence']:.2f}  {who}"))
                self.alert_items[iid] = pipe.out / rec["clip"]["path"]
            self.seen_events = len(recs)
            if pipe.hazards:
                cnt = pipe.hazards.counts()
                self.counters["pothole"].config(text=str(cnt.get("pothole", 0)))
                self.counters["garbage"].config(text=str(cnt.get("garbage", 0)))
                for h in pipe.hazards.confirmed():
                    if h.id not in self.seen_hazards:
                        self.seen_hazards.add(h.id)
                        m, s = divmod(int(h.confirmed_t or 0), 60)
                        iid = self.alerts.insert("", 0, tags=(h.cls,), values=(
                            f"00:{m:02d}:{s:02d}", h.cls.title(),
                            f"{h.id}  conf {h.best_conf:.2f}  (snapshot saved at the end of the run)"))
                        self.alert_items[iid] = ("hazard", h.id)
            else:
                for k in ("pothole", "garbage"):
                    self.counters[k].config(text="off")
        if r.done and self.start_btn.instate(["disabled"]):
            self.start_btn.config(state="normal")
            self.pause_btn.config(state="disabled", text="Pause")
            self.stop_btn.config(state="disabled")
            if r.error:
                self.status.config(text="Error", fg=RED)
                messagebox.showerror("PrahariX", f"The run failed:\n{r.error}")
            else:
                self.status.config(text="Finished", fg=ACCENT)

    def _redraw(self):
        cw, ch = max(self.canvas.winfo_width(), 50), max(self.canvas.winfo_height(), 50)
        self.view_wh = (cw, ch)
        if self.preview_img is None:
            if not (self.runner and not self.runner.done):
                self._placeholder("Choose a video file or stream and press Start")
            return
        iw, ih = self.preview_img.size
        f = min(cw / iw, ch / ih)
        w, h = int(iw * f), int(ih * f)
        self.view_scale, self.view_off = f, ((cw - w) // 2, (ch - h) // 2)
        self.photo = ImageTk.PhotoImage(self.preview_img.resize((w, h)))
        self.canvas.delete("all")
        self.canvas.create_image(cw // 2, ch // 2, image=self.photo)
        pts = [(x * f + self.view_off[0], y * f + self.view_off[1]) for x, y in self.roi_points]
        if len(pts) >= 2:
            flat = [v for p in pts + ([pts[0]] if not self.roi_mode else []) for v in p]
            self.canvas.create_line(*flat, fill=YELLOW, width=2)
        for x, y in pts:
            self.canvas.create_oval(x - 4, y - 4, x + 4, y + 4, fill=YELLOW, outline="")
        if self.roi_mode:
            self.canvas.create_text(cw // 2, 20, fill=YELLOW, font=("Segoe UI", 11, "bold"),
                                    text="Left-click the corners of the road area, right-click to finish")

    def _alert_open(self, _e):
        sel = self.alerts.selection()
        if not sel:
            return
        target = self.alert_items.get(sel[0])
        if isinstance(target, tuple):              # hazard: snapshot is written when the run ends
            snap = self.current_out / "hazard_snapshots" / f"{target[1]}.jpg"
            if snap.exists():
                open_path(snap)
            else:
                messagebox.showinfo("PrahariX", "The hazard snapshot is written when the run finishes or is stopped.")
        elif target is not None:
            if Path(target).exists():
                open_path(target)
            else:
                messagebox.showinfo("PrahariX", "The clip is still being recorded (it includes a few seconds "
                                                "after the event). Try again shortly.")

    # ------------------------------------------------------------------ history tab
    def _build_history(self, root):
        top = ttk.Frame(root)
        top.pack(fill="both", expand=True, padx=8, pady=8)
        bar = ttk.Frame(top)
        bar.pack(fill="x")
        ttk.Label(bar, text="PAST RUNS", style="Head.TLabel").pack(side="left")
        ttk.Button(bar, text="Refresh", command=self._load_history).pack(side="right")
        ttk.Button(bar, text="Open folder", command=self._hist_open_folder).pack(side="right", padx=4)
        cols = ("source", "kind", "date", "likely", "suspected", "near", "pothole", "garbage", "fps")
        heads = ("Video / source", "Run type", "Date", "Likely", "Suspected", "Near miss", "Potholes", "Garbage",
                 "FPS")
        self.hist = ttk.Treeview(top, columns=cols, show="headings", height=14)
        for c, h, w in zip(cols, heads, (260, 110, 140, 70, 80, 80, 80, 70, 60)):
            self.hist.heading(c, text=h, command=lambda c=c: self._hist_sort(c))
            self.hist.column(c, width=w, anchor="w" if c in ("source", "kind", "date") else "center")
        self.hist.tag_configure("hit", foreground=RED)
        self.hist.tag_configure("haz", foreground=PURPLE)
        self.hist.pack(fill="both", expand=True, pady=(4, 6))
        self.hist.bind("<<TreeviewSelect>>", lambda e: self._hist_detail())
        ttk.Label(top, text="DETAILS  (double-click an event to play its clip, a hazard to open its snapshot)",
                  style="Head.TLabel").pack(anchor="w")
        self.detail = ttk.Treeview(top, columns=("id", "time", "type", "detail"), show="headings", height=9)
        for c, w in (("id", 260), ("time", 90), ("type", 170), ("detail", 520)):
            self.detail.heading(c, text=c.title())
            self.detail.column(c, width=w, anchor="w")
        for k, col in CLASS_COLOR.items():
            self.detail.tag_configure(k, foreground=col)
        self.detail.pack(fill="both", expand=True)
        self.detail.bind("<Double-1>", self._detail_open)
        self.hist_dirs, self.detail_paths = {}, {}

    def _load_history(self):
        self.hist.delete(*self.hist.get_children())
        self.hist_dirs.clear()
        runs = []
        for kind, pattern in (("App", "ui/*/summary.json"), ("Single run", "run/*/summary.json"),
                              ("Batch", "batch/*/*/summary.json")):
            for p in OUT_ROOT.glob(pattern):
                try:
                    s = json.loads(p.read_text(encoding="utf-8"))
                except Exception:
                    continue
                if s.get("mode") != "run":
                    continue
                runs.append((p.stat().st_mtime, kind, p.parent, s))
        for mtime, kind, d, s in sorted(runs, key=lambda r: -r[0]):
            ev = s.get("events", {})
            hz = (s.get("hazards") or {}).get("counts")
            likely = ev.get("LIKELY_COLLISION", 0)
            name = Path(str(s.get("video", {}).get("path", d.name))).name
            if kind == "Batch":
                kind = f"Batch ({d.parent.name})"
            tags = ("hit",) if likely else (("haz",) if hz and sum(hz.values()) else ())
            iid = self.hist.insert("", "end", tags=tags, values=(
                name, kind, datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M"), likely,
                ev.get("SUSPECTED_COLLISION", 0), ev.get("NEAR_MISS", 0),
                "-" if hz is None else hz.get("pothole", 0), "-" if hz is None else hz.get("garbage", 0),
                s.get("processing_fps", "")))
            self.hist_dirs[iid] = d

    def _hist_sort(self, col):
        rows = [(self.hist.set(i, col), i) for i in self.hist.get_children()]

        def key(v):
            try:
                return (0, -float(v[0]))
            except ValueError:
                return (1, v[0])
        for n, (_, i) in enumerate(sorted(rows, key=key)):
            self.hist.move(i, "", n)

    def _hist_selected_dir(self):
        sel = self.hist.selection()
        return self.hist_dirs.get(sel[0]) if sel else None

    def _hist_open_folder(self):
        d = self._hist_selected_dir()
        open_path(d if d else OUT_ROOT)

    def _hist_detail(self):
        d = self._hist_selected_dir()
        self.detail.delete(*self.detail.get_children())
        self.detail_paths.clear()
        if not d:
            return
        try:
            events = json.loads((d / "events.json").read_text(encoding="utf-8")).get("events", [])
        except Exception:
            events = []
        for e in events:
            who = ", ".join(f"{o['class']} #{o['track_id']}" for o in e.get("objects", []))
            iid = self.detail.insert("", "end", tags=(e["classification"],), values=(
                e["event_id"], e["timestamp"].split(".")[0], CLASS_LABEL.get(e["classification"], e["classification"]),
                f"{e.get('category', '')}  conf {e['confidence']:.2f}  {who}"))
            self.detail_paths[iid] = d / e["clip"]["path"]
        try:
            hz = json.loads((d / "hazards.json").read_text(encoding="utf-8")).get("hazards", [])
        except Exception:
            hz = []
        for h in hz:
            t = h.get("confirmed_at_s") or 0
            iid = self.detail.insert("", "end", tags=(h["class"],), values=(
                h["hazard_id"], f"00:{int(t) // 60:02d}:{int(t) % 60:02d}", h["class"].title(),
                f"{h['state'].lower()}  conf {h['best_confidence']:.2f}  seen {h['sightings']}x"))
            self.detail_paths[iid] = d / h["snapshot"] if h.get("snapshot") else None
        if not events and not hz:
            self.detail.insert("", "end", values=("", "", "No events or hazards", "Nothing was flagged in this run"))

    def _detail_open(self, _e):
        sel = self.detail.selection()
        if sel and self.detail_paths.get(sel[0]):
            open_path(self.detail_paths[sel[0]])

    def _on_close(self):
        if self.runner and not self.runner.done:
            if not messagebox.askyesno("PrahariX", "A run is in progress. Stop it and quit?\n"
                                                    "(Results so far are saved.)"):
                return
            self._stop()
            self.runner.join(timeout=20)
        self.destroy()


if __name__ == "__main__":
    App().mainloop()
