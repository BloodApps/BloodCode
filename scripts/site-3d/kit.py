"""Shared parts of the 3D models on the website: materials, light, camera, blood cells and rendering.

Everything is modelled in code and rendered with Cycles, the path tracer of Blender.
See README.md in this folder.
"""

import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

def linear(color):
    """'#rrggbb' to linear RGBA, the color space that Cycles works in."""
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values) + (1.0,)


# Scene and rendering


def new_scene(width, height, samples=64, transparent=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.device = "CPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces = 10
    c.diffuse_bounces = 3
    c.glossy_bounces = 5
    c.transmission_bounces = 8
    c.transparent_max_bounces = 12
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.sample_clamp_indirect = 6.0
    c.film_transparent_glass = transparent
    scene.render.film_transparent = transparent
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True
    threads = int(os.environ.get("KIT_THREADS", 0))
    if threads:
        scene.render.threads_mode = "FIXED"
        scene.render.threads = threads
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.fps = 24
    return scene


def render(path, frame=None):
    scene = bpy.context.scene
    if frame is not None:
        scene.frame_set(frame)
    scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


def camera(position, target, lens=60):
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    cam = bpy.data.objects.new("camera", data)
    bpy.context.collection.objects.link(cam)
    aim(cam, position, target)
    bpy.context.scene.camera = cam
    return cam


def aim(obj, position, target):
    """Puts a camera or light at a position and turns it to the target. Z is up."""
    obj.location = position
    obj.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()


def orbit(target, distance, azimuth, elevation):
    """Position on a sphere around the target. Angles in degrees; azimuth 0 looks along +Y."""
    a, e = math.radians(azimuth), math.radians(elevation)
    return Vector(target) + distance * Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


# Light


def softbox(position, target, size, power, color="#ffffff", size_y=None, spread=180):
    data = bpy.data.lights.new("softbox", "AREA")
    data.shape = "RECTANGLE"
    data.size = size
    data.size_y = size_y or size
    data.energy = power
    data.color = linear(color)[:3]
    data.spread = math.radians(spread)
    obj = bpy.data.objects.new("softbox", data)
    bpy.context.collection.objects.link(obj)
    aim(obj, position, target)
    return obj


# Materials


def material(name, color="#808080", roughness=0.5, metallic=0.0, **inputs):
    """A Principled material. More inputs by name, with _ for spaces: coat_weight=0.5"""
    found = bpy.data.materials.get(name)
    if found:
        return found
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = linear(color) if isinstance(color, str) else color
    p.inputs["Roughness"].default_value = roughness
    p.inputs["Metallic"].default_value = metallic
    for key, value in inputs.items():
        key = key.replace("_", " ").title().replace("Ior", "IOR")
        p.inputs[key].default_value = linear(value) if isinstance(value, str) else value
    return m


def blood_cell_material(name="cell", size=1.0, detail=True):
    """Light goes into the cell, is scattered and comes out red. The membrane is matte and grainy,
    with a thin wet film on top. detail=False is faster and enough for cells of a few pixels."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = material(
        name, "#b80a20", 0.46,
        subsurface_weight=1.0, subsurface_radius=(1.0, 0.11, 0.08), subsurface_scale=0.3 * size,
        coat_weight=0.28, coat_roughness=0.2, coat_ior=1.36, specular_ior_level=0.35,
        sheen_weight=0.25, sheen_roughness=0.35, sheen_tint="#ff6a6a",
    )
    if not detail:
        return m
    tree, p = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    new, link = tree.nodes.new, tree.links.new
    where = new("ShaderNodeTexCoord")
    # The middle is thin and lets less color through, and every cell has its own shade.
    length = new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    link(where.outputs["Object"], length.inputs[0])
    ramp = new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = linear("#7d0415")
    ramp.color_ramp.elements[0].position = 0.1
    ramp.color_ramp.elements[1].color = linear("#cf1029")
    ramp.color_ramp.elements[1].position = 0.85
    link(length.outputs["Value"], ramp.inputs["Fac"])
    own = new("ShaderNodeObjectInfo")
    shade = new("ShaderNodeHueSaturation")
    link(ramp.outputs["Color"], shade.inputs["Color"])
    spread = new("ShaderNodeMapRange")
    spread.inputs["To Min"].default_value = 0.72
    spread.inputs["To Max"].default_value = 1.12
    link(own.outputs["Random"], spread.inputs["Value"])
    link(spread.outputs["Result"], shade.inputs["Value"])
    link(shade.outputs["Color"], p.inputs["Base Color"])
    # Large dents, then fine grain.
    previous = None
    for scale, strength, distance, octaves in ((2.6, 0.35, 0.12, 2), (26, 0.3, 0.012, 6)):
        noise = new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = octaves
        bump = new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = distance * size
        link(where.outputs["Object"], noise.inputs["Vector"])
        link(noise.outputs["Fac"], bump.inputs["Height"])
        if previous:
            link(previous.outputs["Normal"], bump.inputs["Normal"])
        previous = bump
    link(previous.outputs["Normal"], p.inputs["Normal"])
    return m


def let_light_through(m, tint="#ffffff"):
    tree = m.node_tree
    p = tree.nodes["Principled BSDF"]
    out = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    ray = tree.nodes.new("ShaderNodeLightPath")
    either = tree.nodes.new("ShaderNodeMath")
    either.operation = "MAXIMUM"
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    clear.inputs["Color"].default_value = linear(tint)
    mix = tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(ray.outputs["Is Shadow Ray"], either.inputs[0])
    tree.links.new(ray.outputs["Is Diffuse Ray"], either.inputs[1])
    tree.links.new(either.outputs["Value"], mix.inputs["Fac"])
    tree.links.new(p.outputs["BSDF"], mix.inputs[1])
    tree.links.new(clear.outputs["BSDF"], mix.inputs[2])
    tree.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def gold():
    return material("gold", "#e9b45f", 0.22, 1.0)


# Shapes


def add(mesh_or_curve, name="part", mat=None, parent=None, matrix=None):
    obj = bpy.data.objects.new(name, mesh_or_curve)
    bpy.context.collection.objects.link(obj)
    if mat:
        mesh_or_curve.materials.append(mat)
    if parent:
        obj.parent = parent
    if matrix is not None:
        obj.matrix_local = matrix
    return obj


def group(name="group", parent=None, location=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.parent = parent
    return obj


def mesh(name, vertices, faces, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in vertices], [], [tuple(f) for f in faces])
    data.update()
    if smooth:
        data.shade_smooth()
    return data


def box(size, position=(0, 0, 0), mat=None, bevel=0.02, segments=3, parent=None, name="box"):
    """A box with rounded edges. position is its middle."""
    x, y, z = (s / 2 for s in size)
    corners = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    obj = add(mesh(name, corners, faces), name, mat, parent)
    obj.location = position
    if bevel:
        b = obj.modifiers.new("bevel", "BEVEL")
        b.width = min(bevel, min(size) * 0.49)
        b.segments = segments
        b.harden_normals = True
    return obj


def plate(outlines, thickness, position=(0, 0, 0), mat=None, bevel=0.01, parent=None, name="plate"):
    """A flat part from one outer outline and any number of holes, extruded along Z."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = max(0.0001, thickness / 2 - bevel)
    curve.bevel_depth = bevel
    curve.bevel_resolution = 2
    for points in outlines:
        s = curve.splines.new("POLY")
        s.points.add(len(points) - 1)
        for p, (x, y) in zip(s.points, points):
            p.co = (x, y, 0, 1)
        s.use_cyclic_u = True
    obj = add(curve, name, mat, parent)
    obj.location = position
    return obj


def cylinder(radius, depth, position=(0, 0, 0), mat=None, bevel=0.01, sides=64, parent=None, axis="Z", name="cylinder"):
    ring = [(radius * math.cos(2 * math.pi * i / sides), radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    vertices = [(x, y, z) for z in (-depth / 2, depth / 2) for x, y in ring]
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    faces += [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))]
    obj = add(mesh(name, vertices, faces), name, mat, parent)
    obj.location = position
    if axis == "X":
        obj.rotation_euler = (0, math.pi / 2, 0)
    if axis == "Y":
        obj.rotation_euler = (math.pi / 2, 0, 0)
    if bevel:
        b = obj.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = 3
        b.limit_method = "ANGLE"
        b.harden_normals = True
    return obj


def tube(points, radius, mat=None, parent=None, name="tube", corner=0.0, resolution=12):
    """A pipe along points. With corner, bends are round, like bent plastic tubes."""
    points = [Vector(p) for p in points]
    if corner:
        bent = [points[0]]
        for a, b, c in zip(points, points[1:], points[2:]):
            r = min(corner, (a - b).length * 0.49, (c - b).length * 0.49)
            p, q = b + (a - b).normalized() * r, b + (c - b).normalized() * r
            for i in range(13):
                t = i / 12
                bent.append((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q)
        points = bent + [points[-1]]
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = resolution
    curve.use_fill_caps = True
    s = curve.splines.new("POLY")
    s.points.add(len(points) - 1)
    for p, v in zip(s.points, points):
        p.co = (*v, 1)
    curve.shade_smooth() if hasattr(curve, "shade_smooth") else None
    for spline in curve.splines:
        spline.use_smooth = True
    return add(curve, name, mat, parent)


# Blood cells


def cell_height(r):
    """Half the thickness of a red blood cell at the distance r from its middle (0 to 1).
    The numbers are the average shape that Evans and Fung measured in 1972."""
    return 0.5 * math.sqrt(max(0.0, 1 - r * r)) * (0.207 + 2.003 * r * r - 1.123 * r**4) / 1.0


def cell_mesh(rings=18, sides=40, wobble=0.0, seed=1, name="cell"):
    """A red blood cell with radius 1 that lies flat. wobble makes it slightly uneven."""
    rnd = random.Random(seed)
    waves = [(rnd.randint(2, 4), rnd.uniform(0, 6.28), rnd.uniform(0.4, 1.0)) for _ in range(3)]
    radii = [math.sin(math.pi / 2 * i / rings) for i in range(1, rings + 1)]
    vertices, faces = [(0, 0, cell_height(0))], []

    def ring(r, side):
        for j in range(sides):
            a = 2 * math.pi * j / sides
            w = 1 + wobble * r * sum(h * math.sin(n * a + p) for n, p, h in waves)
            lift = wobble * 0.7 * r * math.sin(2 * a + waves[0][1])
            vertices.append((r * w * math.cos(a), r * w * math.sin(a), side * cell_height(r) + lift))

    for r in radii:
        ring(r, 1)
    for r in reversed(radii[:-1]):
        ring(r, -1)
    vertices.append((0, 0, -cell_height(0)))
    total = 2 * rings - 1
    for j in range(sides):
        k = (j + 1) % sides
        faces.append((0, 1 + j, 1 + k))
        for i in range(total - 1):
            a, b = 1 + i * sides, 1 + (i + 1) * sides
            faces.append((a + j, b + j, b + k, a + k))
        last = 1 + (total - 1) * sides
        faces.append((last + j, len(vertices) - 1, last + k))
    return mesh(name, vertices, faces)


def cells(places, size, mat=None, seed=3, shapes=5, wobble=0.045, parent=None, rings=10, sides=24):
    """Many cells at once. places is a list of (position, direction of the axis). They share a few
    meshes, so thousands need little memory. Returns the objects in the same order."""
    mat = mat or blood_cell_material(size=size)
    rnd = random.Random(seed)
    kinds = [cell_mesh(rings, sides, wobble, seed + i, f"cell{i}") for i in range(shapes)]
    for kind in kinds:
        kind.materials.append(mat)
    made = []
    for position, axis in places:
        obj = bpy.data.objects.new("cell", rnd.choice(kinds))
        bpy.context.collection.objects.link(obj)
        turn = Vector(axis).to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(rnd.uniform(0, 6.28), 4, "Z")
        obj.matrix_local = Matrix.Translation(position) @ turn @ Matrix.Scale(size * rnd.uniform(0.93, 1.07), 4)
        if parent:
            obj.parent = parent
        made.append(obj)
    return made


# Hardware: the picture turns while the page scrolls, and the live scene knows where the cells fall into the blood


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


LAND_FROM, LAND_TO = 0.10, 0.38  # Part of the scroll way in which the cells land in the hardware


def landing(order):
    """When a cell lands on the scroll way (0 to 1). order runs from 0 (first cell) to 1 (last)."""
    return LAND_FROM + (LAND_TO - LAND_FROM) * order


def view_matrix():
    """From Blender coordinates to the picture: x and y from -1 to 1, y up. Row by row, for the live scene."""
    scene = bpy.context.scene
    cam = scene.camera
    bpy.context.view_layer.update()
    depth = bpy.context.evaluated_depsgraph_get()
    projection = cam.calc_matrix_camera(depth, x=scene.render.resolution_x, y=scene.render.resolution_y)
    return [round(v, 5) for row in projection @ cam.matrix_world.inverted() for v in row]


# Tools for the command line


def argument(name, default):
    """--name value after the script name"""
    flag = f"--{name}"
    if flag in sys.argv:
        value = sys.argv[sys.argv.index(flag) + 1]
        return type(default)(value) if default is not None else value
    return default
