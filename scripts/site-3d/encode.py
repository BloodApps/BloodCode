"""Turns the rendered pictures into small files for the website, in site/img/3d.

    python encode.py cells ATLAS.png TUMBLE.png
    python encode.py places DIR              (DIR has gpu.json, ram.json and ssd.json)
    python encode.py hardware DIR gpu        (DIR has gpu-000.png and so on)
    python encode.py clip DIR NAME [STILL [WIDTH ON PHONES]]   (DIR has NAME-000.png and so on; needs ffmpeg)
    python encode.py floats DIR              (DIR has bead-000.png, tear-000.png and twin-000.png)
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


def shadow(solid):
    """A soft shadow below the object. solid says where the object is."""
    blur = solid.width / 30
    dark = solid.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: v * 0.4)
    moved = Image.new("L", solid.size)
    moved.paste(dark, (0, round(blur * 0.9)))
    # Nothing may be cut off at the edge of the picture.
    y, x = np.mgrid[0 : solid.height, 0 : solid.width]
    edge = np.minimum(y, solid.height - 1 - y) / (blur * 2)
    if solid.width < solid.height * 2:
        edge = np.minimum(edge, np.minimum(x, solid.width - 1 - x) / (blur * 2))
    return np.asarray(moved) * edge.clip(0, 1)


def with_shadow(picture):
    """The object with a soft warm shadow on the page below it"""
    p = picture.convert("RGBA")
    result = Image.new("RGBA", p.size, SHADOW + (0,))
    result.putalpha(Image.fromarray(shadow(p.getchannel("A")).astype("uint8")))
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
    """One picture of a clip. It already stands in front of the color of the page and only gets its shadow."""
    p = np.asarray(Image.open(path).convert("RGB")).astype(float)
    page = np.median(np.concatenate([p[0], p[-1]]), axis=0)
    p += np.array(PLASMA) - page  # The renderer may be off by one.
    solid = ((np.abs(p - PLASMA).max(axis=2) - 5) / 20).clip(0, 1)
    dark = shadow(Image.fromarray((solid * 255).astype("uint8"))) / 255 * (1 - solid)
    p += (np.array(SHADOW) - PLASMA) * dark[..., None]
    height = round(width * p.shape[0] / p.shape[1] / 2) * 2
    return Image.fromarray((p.clip(0, 255) + 0.5).astype("uint8")).resize((width, height), Image.LANCZOS)


def poster(folder, name, at=0):
    """The still picture of a clip"""
    finish(os.path.join(folder, f"{name}-{at:03d}.png"), 2240 if name == "pulse" else 1440).save(out(f"{name}.webp"), quality=80, method=6)


def clip(folder, name, still_at=0, small=720, rate=24):
    frames = sorted(glob.glob(os.path.join(folder, f"{name}-[0-9][0-9][0-9].png")))
    poster(folder, name, still_at)
    frames = frames[still_at:] + frames[:still_at]  # It starts where the still picture is, so nothing jumps.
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


def floats(folder):
    """The drops of blood beside the pictures, and one that is out of focus because it is so near"""
    for name in ("bead", "tear", "twin"):
        p = Image.open(os.path.join(folder, f"{name}-000.png")).convert("RGBA")
        left, top, right, low = p.getbbox()
        half = max(right - left, low - top) // 2 + 4
        x, y = (left + right) // 2, (top + low) // 2
        p = p.crop((x - half, y - half, x + half, y + half)).resize((256, 256), Image.LANCZOS)
        p.save(out(f"{name}.webp"), quality=84, method=6)
        if name == "bead":
            wide = Image.new("RGBa", (320, 320))
            wide.paste(p.convert("RGBa"), (32, 32))
            wide.filter(ImageFilter.GaussianBlur(11)).convert("RGBA").save(out("soft.webp"), quality=80, method=6)


def still(path, name, width):
    p = with_shadow(Image.open(path)) if name in PARTS else Image.open(path)
    p.resize((width, round(width * p.height / p.width)), Image.LANCZOS).save(out(f"{name}.webp"), quality=82, method=6)


if __name__ == "__main__":
    job, *rest = sys.argv[1:]
    globals()[job](*[int(v) if v.isdigit() else v for v in rest])
