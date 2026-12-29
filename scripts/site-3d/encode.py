"""Turns the rendered pictures into small files for the website, in site/img/3d.

    python encode.py cells ATLAS.png TUMBLE.png
    python encode.py places DIR              (DIR has gpu.json, ram.json and ssd.json)
    python encode.py hardware DIR gpu        (DIR has gpu-000.png and so on)
    python encode.py clip DIR NAME [STILL]   (DIR has NAME-000.png and so on; needs ffmpeg)
    python encode.py still PICTURE.png NAME WIDTH
"""

import glob
import io
import json
import os
import struct
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "site", "img", "3d")
PARTS = ["gpu", "ram", "ssd"]
PLASMA = (242, 205, 120)  # The color of the page around the clips
SHADOW = (122, 58, 16)


def out(name):
    os.makedirs(OUT, exist_ok=True)
    return os.path.join(OUT, name)


def spread(picture, steps=6):
    """Continues the colors past the edge of each cell, so that no background shows there."""
    a = np.asarray(picture.convert("RGBA")).astype(float) / 255
    color, weight = a[..., :3] * a[..., 3:], a[..., 3]
    solid = weight > 0.98
    color, weight = color * solid[..., None], solid.astype(float)
    result, known = color.copy(), solid.copy()
    for _ in range(steps):
        total, count = np.zeros_like(color), np.zeros_like(weight)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                total += np.roll(result * known[..., None], (dy, dx), (0, 1))
                count += np.roll(known.astype(float), (dy, dx), (0, 1))
        new = (count > 0) & ~known
        result[new] = total[new] / count[new][:, None]
        known |= new
    result[~known] = np.array([0.45, 0.02, 0.06])
    return Image.fromarray((result.clip(0, 1) * 255 + 0.5).astype("uint8"))


def cells(atlas, tumble):
    spread(Image.open(atlas)).save(out("cells.avif"), quality=70, speed=4)
    Image.open(tumble).save(out("cell.avif"), quality=62, speed=4)


def places(folder):
    data, last = b"", []
    for part in PARTS:
        with open(os.path.join(folder, f"{part}.json")) as file:
            p = json.load(file)
        views = np.array(p["views"], "<f4").reshape(-1)
        data += struct.pack("<ff", len(p["views"]), p["radius"]) + views.tobytes()
        last.append(np.array(p["cells"], "<f4"))
    data += np.concatenate(last).tobytes()
    with open(out("places.bin"), "wb") as file:
        file.write(data)


def with_shadow(picture):
    """A soft warm shadow on the page below the object"""
    p = picture.convert("RGBA")
    blur = p.width / 30
    dark = p.getchannel("A").filter(ImageFilter.GaussianBlur(blur)).point(lambda v: v * 0.4)
    moved = Image.new("L", p.size)
    moved.paste(dark, (0, round(blur * 0.9)))
    # Nothing may be cut off at the edge of the picture.
    y, x = np.mgrid[0 : p.height, 0 : p.width]
    edge = np.minimum(y, p.height - 1 - y) / (blur * 2)
    if p.width < p.height * 2:
        edge = np.minimum(edge, np.minimum(x, p.width - 1 - x) / (blur * 2))
    moved = Image.fromarray((np.asarray(moved) * edge.clip(0, 1)).astype("uint8"))
    result = Image.new("RGBA", p.size, SHADOW + (0,))
    result.putalpha(moved)
    result.alpha_composite(p)
    return result


def hardware(folder, part):
    frames = sorted(glob.glob(os.path.join(folder, f"{part}-[0-9][0-9][0-9].png")))
    for name, width, quality in (("large", 960, 58), ("small", 560, 52)):
        packed = []
        for frame in frames:
            file = io.BytesIO()
            with_shadow(Image.open(frame)).resize((width, width * 3 // 4), Image.LANCZOS).save(file, "AVIF", quality=quality, speed=5)
            packed.append(file.getvalue())
        with open(out(f"{part}-{name}.bin"), "wb") as file:
            file.write(struct.pack(f"<{len(packed) + 1}I", len(packed), *map(len, packed)) + b"".join(packed))
        print(part, name, len(packed), sum(map(len, packed)) // 1000, "kB")


def finish(path, width):
    """One picture of a clip on the color of the page"""
    p = with_shadow(Image.open(path))
    flat = Image.new("RGBA", p.size, PLASMA + (255,))
    flat.alpha_composite(p)
    height = round(width * p.height / p.width / 2) * 2
    return flat.convert("RGB").resize((width, height), Image.LANCZOS)


def poster(folder, name, at=0):
    """The still picture of a clip"""
    finish(os.path.join(folder, f"{name}-{at:03d}.png"), 1600 if name == "pulse" else 960).save(out(f"{name}.webp"), quality=82, method=6)


def clip(folder, name, still_at=0, small=640, rate=24):
    frames = sorted(glob.glob(os.path.join(folder, f"{name}-[0-9][0-9][0-9].png")))
    poster(folder, name, still_at)
    color = ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
    for end, width in (("", Image.open(frames[0]).width // 2 * 2), ("-small", small)):
        pictures = [finish(f, width) for f in frames]
        raw = b"".join(p.tobytes() for p in pictures)
        size = f"{pictures[0].width}x{pictures[0].height}"
        for target, settings in (
            (f"{name}{end}.mp4", ["-c:v", "libx264", "-crf", "22", "-preset", "slow", "-movflags", "+faststart"]),
            (f"{name}{end}.webm", ["-c:v", "libsvtav1", "-crf", "33", "-preset", "4"]),
        ):
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", size, "-r", str(rate), "-i", "-", *color, *settings, out(target)],
                input=raw, check=True,
            )
            print(target, os.path.getsize(out(target)) // 1000, "kB")


def still(path, name, width):
    p = with_shadow(Image.open(path)) if name in PARTS else Image.open(path)
    p.resize((width, round(width * p.height / p.width)), Image.LANCZOS).save(out(f"{name}.webp"), quality=82, method=6)


if __name__ == "__main__":
    job, *rest = sys.argv[1:]
    globals()[job](*[int(v) if v.isdigit() else v for v in rest])
