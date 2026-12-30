# 3D models of the website

The models are Python scripts for [Blender](https://www.blender.org). Cycles, the path tracer of Blender, renders them. Nothing is downloaded or bought.

The style: one clear plastic body per topic with glossy, liquid blood in it, on the plain yellow of the page. Leave out everything that is not needed to recognize the thing.

| File | Contents |
|---|---|
| `models.py` | The hardware (`gpu`, `ram`, `ssd`) and the features (`runner`, `video`, `pictures`, `agent`, `pulse`), and drops of blood (`bead`, `tear`, `twin`) |
| `cell_sheets.py` | The red blood cell for the live scene |
| `kit.py` | Materials, light, camera and shapes that the scripts share |
| `encode.py` | Turns the rendered pictures into the files in `site/img/3d` |

## Render them

You need Python 3.13. Blender comes as a Python package, so you do not have to install the program.

```sh
cd scripts/site-3d
python3.13 -m venv venv && . venv/bin/activate
pip install bpy numpy pillow shapely
```

Look at one picture first. `--at` is the place in the animation, from 0 to 1.

```sh
python models.py --name agent --at 0.4 --width 560 --samples 20 --out test
```

Then render everything. This takes several hours on four processor cores. Pictures that exist already are skipped, so you can stop and continue. Git ignores what is written here.

```sh
for name in gpu ram ssd; do python models.py --name $name --width 960 --samples 28 --out out; done
for name in runner video pictures agent; do python models.py --name $name --width 1440 --samples 8 --out out; done
python models.py --name pulse --width 2240 --samples 8 --out out
for name in bead tear twin; do python models.py --name $name --width 640 --samples 40 --out out; done
python cell_sheets.py --kind atlas --samples 64 --out atlas.png
python cell_sheets.py --kind tumble --tile 224 --samples 48 --out tumble.png
```

`encode.py` needs [ffmpeg](https://ffmpeg.org) with x264 and SVT-AV1.

```sh
python encode.py cells atlas.png tumble.png
python encode.py places out
for name in gpu ram ssd; do python encode.py hardware out $name; python encode.py still out/$name-029.png $name 960; done
python encode.py floats out
python encode.py clip out runner 40
python encode.py clip out video
python encode.py clip out pictures
python encode.py clip out agent 60
python encode.py clip out pulse 60 1280
```

The features stand in front of the yellow of the page already in Blender. So the denoiser also cleans the clear plastic, and a few samples are enough. `encode.py` adds their shadow.

## How the live scene uses them

`site/scene.js` shows the hardware as a sequence of 48 pictures and moves through them while the page scrolls. `models.py` also writes the camera of every picture and a place in the blood for each of the 10,240 cells, so the live cells fall exactly into the picture. `landing()` in `kit.py` and `LAND_FROM` and `LAND_TO` in `scene.js` have to agree on when they arrive.

`site/img/3d/drop.webp`, the picture of the drop for browsers without WebGL, is a screenshot of the live scene.
