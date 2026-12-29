"""The models on the website. Each one is a single clear body with liquid blood, like the blood bags of
BloodApps: no circuits, no screws, nothing that is not needed to recognize it.

    python models.py --name gpu --out DIR [--width 1200] [--samples 48] [--frames N]
                     [--first 0] [--last 47] [--at 0.5]

Names: gpu, ram, ssd (they turn while the page scrolls), runner, video, pictures, agent, pulse (loops),
bead, tear, twin (drops of blood, one picture each).
Writes DIR/NAME-000.png and so on, and for the hardware DIR/NAME.json with the view of every picture
and the place of every cell.
"""

import json
import os
import time

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring

from kit import *

PLASMA = "#f2cd78"  # The yellow of the page
GPU_CELLS, RAM_CELLS, SSD_CELLS = 1920, 5760, 2560


# Light and materials


def wet():
    """The collection of everything that reflects the windows"""
    return bpy.data.collections.get("wet") or bpy.data.collections.new("wet")


def daylight(scale=1.0, page=False):
    """A bright room, so that the clear plastic looks clean on the yellow of the page.
    With page the model stands in front of that yellow, also seen through the plastic."""
    s = scale
    softbox((-3.2 * s, -4.0 * s, 5.0 * s), (0, 0, 0), 3.0 * s, 520 * s * s, "#fff6ea")
    softbox((4.6 * s, 0.6 * s, 2.6 * s), (0, 0, 0), 1.2 * s, 260 * s * s, "#ffe9d6", size_y=4 * s)
    softbox((0.5 * s, 4.4 * s, 4.2 * s), (0, 0, 0), 4.0 * s, 300 * s * s, "#fff2e2", size_y=0.7 * s)
    # Windows behind the viewer, only for the reflections in the blood
    for x, z, wide, high in ((-2.6, 1.9, 1.1, 1.7), (-1.2, 1.9, 1.1, 1.7), (3.4, -1.2, 0.5, 2.6)):
        window = softbox((x * s, -8.0 * s, z * s), (0, 0, 0), wide * s, 210 * wide * high * s * s, "#ffffff", size_y=high * s)
        window.visible_diffuse = False
        window.light_linking.receiver_collection = wet()
    world = bpy.data.worlds.new("world")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = linear("#fff0d8")
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.7
    # Reflections of the bright room would lay a haze over the dark blood.
    tree = world.node_tree
    path, dim = tree.nodes.new("ShaderNodeLightPath"), tree.nodes.new("ShaderNodeMapRange")
    dim.inputs["To Min"].default_value, dim.inputs["To Max"].default_value = 0.7, 0.38
    mirror = tree.nodes.new("ShaderNodeMath")
    mirror.operation = "SUBTRACT"
    tree.links.new(path.outputs["Is Glossy Ray"], mirror.inputs[0])
    tree.links.new(path.outputs["Is Transmission Ray"], mirror.inputs[1])
    tree.links.new(mirror.outputs[0], dim.inputs["Value"])
    tree.links.new(dim.outputs["Result"], tree.nodes["Background"].inputs["Strength"])
    if page:
        new, link = tree.nodes.new, tree.links.new
        paper, either, mix = new("ShaderNodeBackground"), new("ShaderNodeMath"), new("ShaderNodeMixShader")
        paper.inputs["Color"].default_value = (*before_view(PLASMA), 1)
        either.operation = "MAXIMUM"
        link(path.outputs["Is Camera Ray"], either.inputs[0])
        link(path.outputs["Is Transmission Ray"], either.inputs[1])
        link(either.outputs[0], mix.inputs[0])
        link(tree.nodes["Background"].outputs[0], mix.inputs[1])
        link(paper.outputs[0], mix.inputs[2])
        link(mix.outputs[0], next(n for n in tree.nodes if n.type == "OUTPUT_WORLD").inputs["Surface"])


def before_view(color):
    """The light that the view transform (Khronos PBR Neutral) turns into this color. For bright colors only."""
    c = np.array(linear(color)[:3])
    bright = c.max()
    if bright > 0.76:
        light = 0.24**2 / (1 - bright) + 0.52
        gray = 1 - 1 / (0.15 * (light - bright) + 1)
        c = (c - gray * bright) / (1 - gray) * light / bright
    return c + 0.04


def clear():
    """The soft clear plastic of a blood bag."""
    m = material("clear", "#fffaf2", 0.0, transmission_weight=1.0, ior=1.22, specular_ior_level=0.9, coat_weight=1.0, coat_roughness=0.03, coat_ior=1.5)
    if not m.get("done"):
        let_light_through(m, "#fffaf2")
        # Where one looks straight at it, the plastic is as good as invisible, and its edges bend the light.
        tree = m.node_tree
        new, link = tree.nodes.new, tree.links.new
        end = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
        before = end.inputs["Surface"].links[0].from_socket
        look_at, ramp, mix, free = new("ShaderNodeLayerWeight"), new("ShaderNodeMapRange"), new("ShaderNodeMixShader"), new("ShaderNodeBsdfTransparent")
        look_at.inputs["Blend"].default_value = 0.5
        ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = 0.2, 0.75
        ramp.inputs["To Min"].default_value = 0.02
        link(look_at.outputs["Facing"], ramp.inputs["Value"])
        link(ramp.outputs["Result"], mix.inputs[0])
        link(free.outputs[0], mix.inputs[1])
        link(before, mix.inputs[2])
        link(mix.outputs[0], end.inputs["Surface"])
        m["done"] = True
    return m


def ivory():
    return material("ivory", "#f7efe0", 0.38, coat_weight=0.3, coat_roughness=0.2)


def blood():
    """Thick, glossy, dark red blood. Thin edges let light through and are brighter. The attribute heat
    of the mesh says where the light of a beat is."""
    m = bpy.data.materials.get("blood")
    if m:
        return m
    m = material(
        "blood", "#8c0016", 0.05, subsurface_weight=0.12, subsurface_radius=(0.25, 0.02, 0.015),
        specular_ior_level=0.2, coat_weight=1.0, coat_roughness=0.015, coat_ior=1.45,
    )
    tree = m.node_tree
    new, link, p = tree.nodes.new, tree.links.new, tree.nodes["Principled BSDF"]
    edge = new("ShaderNodeLayerWeight")
    edge.inputs["Blend"].default_value = 0.38
    thin = new("ShaderNodeValToRGB")
    thin.color_ramp.elements[0].color, thin.color_ramp.elements[1].color = linear("#8c0016"), linear("#e80f2c")
    link(edge.outputs["Facing"], thin.inputs["Fac"])
    heat = new("ShaderNodeAttribute")
    heat.attribute_name = "heat"
    mix = new("ShaderNodeMix")
    mix.data_type = "RGBA"
    link(heat.outputs["Fac"], mix.inputs["Factor"])
    link(thin.outputs["Color"], mix.inputs["A"] if "A" in mix.inputs else mix.inputs[6])
    mix.inputs[7].default_value = linear("#ff3a26")
    link(mix.outputs[2], p.inputs["Base Color"])
    p.inputs["Emission Color"].default_value = linear("#ff3a1c")
    link(heat.outputs["Fac"], p.inputs["Emission Strength"])
    # The surface is never quite flat, so the reflections of the windows bend.
    where, noise, bump = new("ShaderNodeTexCoord"), new("ShaderNodeTexNoise"), new("ShaderNodeBump")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 1.15
    noise.inputs["Detail"].default_value = 0.4
    noise.name = "ripples"
    bump.inputs["Strength"].default_value = 0.9
    bump.inputs["Distance"].default_value = 0.3
    link(where.outputs["Object"], noise.inputs["Vector"])
    link(noise.outputs["Fac"], bump.inputs["Height"])
    link(bump.outputs["Normal"], p.inputs["Normal"])
    link(bump.outputs["Normal"], p.inputs["Coat Normal"])
    return m


def round_corners(points, radius, steps=20):
    """The outline with round corners."""
    out, n = [], len(points)
    for i in range(n):
        a, b, c = (Vector((*points[(i + k) % n], 0)) for k in (-1, 0, 1))
        u, v = (a - b), (c - b)
        r = min(radius if not isinstance(radius, (list, tuple)) else radius[i], u.length * 0.49, v.length * 0.49)
        p, q = b + u.normalized() * r, b + v.normalized() * r
        for k in range(steps + 1):
            t = k / steps
            w = (1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q
            out.append((w.x, w.y))
    return out


def circle(x, y, r, steps=144):
    return [(x + r * math.cos(2 * math.pi * i / steps), y + r * math.sin(2 * math.pi * i / steps)) for i in range(steps)]


def shell(outlines, depth, soft, parent):
    """The clear outside with a soft edge"""
    obj = plate(outlines, depth, mat=clear(), bevel=soft, parent=parent, name="shell")
    obj.data.bevel_resolution = 7
    for spline in obj.data.splines:
        spline.use_smooth = True
    return obj


class Tank:
    """A clear body with room for blood. The outline lies in XY and the body is depth thick along Z."""

    def __init__(self, outlines, depth, wall=0.05, soft=0.11, parent=None, thick=None, edge=None):
        # The bevel comes on top of the outline, so the clear edge lies around the blood.
        shell(outlines, depth, soft, parent)
        self.parent = parent or group("tank")
        self.room = Polygon(outlines[0], outlines[1:]).buffer(soft - wall, quad_segs=24)
        self.low, self.high = self.room.bounds[1], self.room.bounds[3]
        self.left, self.right = self.room.bounds[0], self.room.bounds[2]
        self.thick = thick or depth - 2 * wall
        self.edge = edge or self.thick * 0.42
        self.made = None

    def pour(self, region):
        """Shows blood in the part of the room that lies in the region. Its edge is as round as its thickness."""
        if self.made:
            data = self.made.data
            bpy.data.objects.remove(self.made)
            bpy.data.curves.remove(data)
            self.made = None
        blob = self.room.intersection(region)
        round_ = self.edge
        blob = blob.buffer(-round_ - 0.05, quad_segs=20).buffer(0.05, quad_segs=20).simplify(0.0008)
        parts = [g for g in getattr(blob, "geoms", [blob]) if not g.is_empty and g.area > 0.0005]
        if not parts:
            return
        loops = [list(ring.coords)[:-1] for g in parts for ring in (g.exterior, *g.interiors)]
        self.made = plate(loops, self.thick, mat=blood(), bevel=round_, parent=self.parent, name="liquid")
        wet().objects.link(self.made)
        self.made.data.bevel_resolution = 9
        for spline in self.made.data.splines:
            spline.use_smooth = True

    def fill(self, level, height=lambda x: 0.0):
        """Blood up to a level from 0 to 1, with waves"""
        y = self.low + (self.high - self.low) * level
        xs = np.linspace(self.left - 0.1, self.right + 0.1, 90)
        self.pour(Polygon([(xs[0], self.low - 1), *((x, max(self.low - 0.5, y + height(x))) for x in xs), (xs[-1], self.low - 1)]))

    def places(self, count, level, seed=5):
        """Where the cells of the live scene fall into the blood, from the bottom up"""
        rng, found = np.random.default_rng(seed), []
        inner = self.room.buffer(-0.05)
        while len(found) < count:
            x, y = rng.uniform(self.left, self.right), rng.uniform(self.low, self.low + (self.high - self.low) * level)
            if inner.contains(Point(x, y)):
                found.append((y + rng.normal(0, 0.02), x, y, rng.uniform(-0.3, 0.3) * self.thick))
        return [(x, y, z) for _, x, y, z in sorted(found)]


def contacts(x0, x1, y, z=0.0, parent=None, count=20, height=0.2, gap_at=None, depth=0.07, side="Y"):
    """A row of gold contacts on an ivory strip."""
    width = x1 - x0
    strip = group("strip", parent)
    box((width, height, depth), ((x0 + x1) / 2, y, z), ivory(), 0.012, parent=strip)
    step = width / count
    for i in range(count):
        if gap_at and gap_at[0] <= i <= gap_at[1]:
            continue
        for face in (-1, 1):
            box((step * 0.62, height * 0.82, 0.012), (x0 + (i + 0.5) * step, y - height * 0.06, z + face * depth / 2), gold(), 0.003, parent=strip)
    return strip


# Hardware


def upright(parent):
    """Models are drawn in XY. This stands them up, so that they face the viewer."""
    parent.rotation_euler = (math.pi / 2, 0, 0)


def fan(x, y, r, z, parent):
    """An ivory fan in a round opening."""
    hub = group("fan", parent, (x, y, z))
    cylinder(r * 0.3, 0.16, (0, 0, 0), ivory(), 0.03, parent=hub)
    for i in range(9):
        a = 2 * math.pi * i / 9
        grid = []
        for u in np.linspace(0, 1, 9):
            rr = r * (0.26 + 0.68 * u)
            mid = a + 0.55 * u
            for v in np.linspace(-1, 1, 5):
                w = mid + v * (0.24 + 0.05 * u)
                grid.append((rr * math.cos(w), rr * math.sin(w), -v * 0.055 + 0.01))
        faces = [(k * 5 + j, k * 5 + j + 1, k * 5 + j + 6, k * 5 + j + 5) for k in range(8) for j in range(4)]
        blade = add(mesh("blade", grid, faces), "blade", ivory(), hub)
        solid = blade.modifiers.new("solid", "SOLIDIFY")
        solid.thickness = 0.022
        solid.offset = 0
    return hub


def gpu():
    root = group("gpu")
    upright(root)
    w, h, d = 4.4, 2.0, 0.52
    shape = round_corners([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 0.3)
    holes = [circle(-1.02, 0, 0.72), circle(1.02, 0, 0.72)]
    tank = Tank([shape, *holes], d, parent=root, edge=0.12)
    fans = [fan(x, 0, 0.66, 0.02, root) for x in (-1.02, 1.02)]
    contacts(-1.75, 0.35, -h / 2 - 0.2, 0, root, 24, 0.24, (5, 6))
    plate([round_corners([(-0.33, -1.42), (0.33, -1.42), (0.33, 1.2), (-0.33, 1.2)], 0.06)], 0.045, (0, 0, 0), ivory(), 0.01, root, "bracket")
    bracket = next(o for o in root.children if o.name.startswith("bracket"))
    bracket.location = (-w / 2 - 0.2, 0, 0)
    bracket.rotation_euler = (0, math.pi / 2, 0)

    def move(s):
        for f, way in zip(fans, (1, -1)):
            f.rotation_euler = (0, 0, way * s * 7)

    return dict(root=root, tanks=[(tank, GPU_CELLS, 0, 1)], radius=0.048, move=move, azimuth=(-34, 30), elevation=(20, 8))


def ram():
    root = group("ram")
    upright(root)
    tanks, each = [], 1200
    for i in range(4):
        stick = group("stick", root, (0.62, 0.1, 0.95 - i * 0.62))
        w, h = 3.5, 1.05
        shape = round_corners([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 0.13)
        tanks.append((Tank([shape], 0.27, wall=0.04, soft=0.06, parent=stick), each, 0.17 + 0.2075 * i, 0.3775 + 0.2075 * i))
        contacts(-1.62, 1.62, -h / 2 - 0.1, 0, stick, 34, 0.17, (18, 18), 0.05)
    chip = group("chip", root, (-2.35, -0.62, 0.25))
    chip.rotation_euler = (-math.pi / 2, 0, 0)
    plate([round_corners([(-0.95, -0.95), (0.95, -0.95), (0.95, 0.95), (-0.95, 0.95)], 0.07)], 0.09, (0, 0, -0.2), ivory(), 0.015, chip)
    shape = round_corners([(-0.72, -0.72), (0.72, -0.72), (0.72, 0.72), (-0.72, 0.72)], 0.16)
    # The chip lies flat, so the blood spreads in it from one edge to the other.
    tanks.insert(0, (Tank([shape], 0.32, wall=0.045, soft=0.07, parent=chip), RAM_CELLS - 4 * each, 0, 0.17))
    return dict(root=root, tanks=tanks, radius=0.051, move=None, azimuth=(-46, -14), elevation=(30, 20))


def ssd():
    root = group("ssd")
    upright(root)
    w, h = 4.2, 1.15
    left = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, -0.17)]
    notch = [(w / 2 - 0.17 * math.sin(a), -0.17 * math.cos(a)) for a in np.linspace(0, math.pi, 13)][1:-1]
    points = left + notch + [(w / 2, 0.17), (w / 2, h / 2), (-w / 2, h / 2)]
    shape = round_corners(points, [0.12, 0.12, 0.03] + [0.01] * len(notch) + [0.03, 0.12, 0.12])
    tank = Tank([shape], 0.32, wall=0.045, soft=0.07, parent=root)
    end = group("end", root, (-w / 2 - 0.12, 0, 0))
    end.rotation_euler = (0, 0, -math.pi / 2)
    contacts(-0.5, 0.5, 0, 0, end, 14, 0.22, (9, 10), 0.05)
    return dict(root=root, tanks=[(tank, SSD_CELLS, 0, 1)], radius=0.04, move=None, azimuth=(30, -32), elevation=(34, 18))


# Features


def wave(x):
    """A bump from 0 to 1 and back, for x from -1 to 1"""
    return math.cos(x * math.pi / 2) ** 2 if abs(x) < 1 else 0.0


def sway(s):
    return 0.5 + 0.5 * math.sin(2 * math.pi * s)


def slosh(s, size=0.05, wide=2.4, turns=1):
    """The surface leans to one side and to the other, and small waves run over it. Repeats after s = 1."""
    a = 2 * math.pi * s
    return lambda x: size * (1.5 * x / wide * math.cos(a * turns) + 0.4 * math.sin(3.1 * x - 2 * a) + 0.22 * math.sin(6.3 * x + 3 * a))


def runner():
    """The pointer presses a button."""
    points = [(-0.92, 1.35), (-0.92, -1.05), (-0.36, -0.56), (0.02, -1.42), (0.47, -1.22), (0.1, -0.38), (0.86, -0.38)]
    root = group("runner")
    upright(root)
    hand = group("hand", root)
    tank = Tank([round_corners(points, [0.16, 0.14, 0.1, 0.13, 0.13, 0.1, 0.14])], 0.46, parent=hand)
    button = group("button", root, (-1.15, 0.95, -0.72))
    plate([round_corners([(-1.25, -0.5), (1.25, -0.5), (1.25, 0.5), (-1.25, 0.5)], 0.3)], 0.3, mat=ivory(), bevel=0.07, parent=button)

    def move(s):
        press = smooth(0.2, 0.46, s) - smooth(0.54, 0.86, s)
        hand.location = (0.4 - 0.4 * press, -0.3 + 0.3 * press, 0.5 - 0.5 * press)
        button.location.z = -0.72 - 0.2 * (smooth(0.42, 0.46, s) - smooth(0.54, 0.62, s))
        # The click shakes the blood.
        after = max(0.0, s - 0.46)
        shake = 0.13 * math.exp(-after * 7) * math.sin(after * 38) if after else 0.0
        calm = slosh(s, 0.05)
        tank.fill(0.95, lambda x: calm(x) + shake * x)

    return dict(root=root, move=move, azimuth=(-8, 26), elevation=(8, 12), loop=True)


def video():
    """Curly brackets, as in code, around a play button."""
    root = group("video")
    upright(root)
    tank = Tank([round_corners([(-0.72, -0.98), (1.02, 0), (-0.72, 0.98)], 0.26)], 0.48, parent=root)
    sides = []
    for way in (-1, 1):
        half = [(0.34, 1.35), (0.02, 1.35), (0.02, 0.26), (-0.26, 0)]
        line = half + [(x, -y) for x, y in reversed(half[:-1])]
        side = group("bracket side", root)
        tube([(-way * x, y, 0) for x, y in line], 0.12, ivory(), side, corner=0.24, name="plate")
        sides.append((way, side))

    def move(s):
        beat = wave((s - 0.5) / 0.22)
        for way, side in sides:
            side.location = (way * (1.62 + 0.2 * beat), 0, 0)
        tank.fill(0.7 + 0.05 * beat, slosh(s, 0.085, 1.8))

    return dict(root=root, move=move, azimuth=(-20, 20), elevation=(8, 8), loop=True)


HILLS = (  # Height of the land from left to right: mountains and a city
    [0.3, 0.46, 0.8, 0.52, 0.42, 0.6, 1.0, 0.68, 0.46, 0.34],
    [0.3, 0.3, 0.72, 0.72, 0.4, 0.4, 0.98, 0.98, 0.5, 0.5],
)


def land(kind, x):
    """x from 0 to 1. Mountains and the city have straight lines, dunes are round."""
    if kind == 1:
        return 0.44 + 0.13 * math.sin(5.6 * x - 0.9) + 0.05 * math.sin(11.5 * x + 0.6)
    h = HILLS[0 if kind == 0 else 1]
    k = min(len(h) - 1.0001, max(0.0, x * (len(h) - 1)))
    i, t = int(k), k % 1
    if kind == 2:
        t = smooth(0.42, 0.58, t)
    return h[i] + (h[i + 1] - h[i]) * t


def pictures():
    """A speech bubble with a picture made of blood. Each word changes the picture."""
    root = group("pictures")
    upright(root)
    w, h = 1.85, 1.2
    shape = round_corners([(-w, -h), (-1.05, -h), (-1.2, -h - 0.62), (-0.25, -h), (w, -h), (w, h), (-w, h)], [0.4, 0.16, 0.13, 0.16, 0.4, 0.4, 0.4])
    tank = Tank([shape], 0.46, parent=root, thick=0.3)
    xs = np.linspace(-w - 0.2, w + 0.2, 220)
    skin = blood_cell_material("sun", 0.32)
    skin.node_tree.nodes["Principled BSDF"].inputs["Coat Roughness"].default_value = 0.45
    sun = cells([(Vector((0, 0, 0)), Vector((0.12, 0.2, 1)))], 0.32, skin, parent=root, rings=30, sides=72)[0]
    bpy.context.view_layer.update()
    sun_home = sun.matrix_local.copy()

    def height(x, s):
        t = (s * 3) % 3
        kind, part = int(t), smooth(0.5, 0.95, t % 1)
        u = min(1.0, max(0.0, (x + w) / (2 * w)))
        # The change runs from left to right, and the blood swings a little after it.
        part = min(1.0, max(0.0, part * 1.6 - u * 0.6))
        swing = 0.12 * math.sin(part * math.pi) * math.sin(9 * x - 14 * part)
        part = part * part * (3 - 2 * part)
        return -h + 2 * h * 0.84 * (land(kind, u) * (1 - part) + land((kind + 1) % 3, u) * part) + swing

    def move(s):
        tank.pour(Polygon([(xs[0], -h - 0.16), *((x, height(x, s)) for x in xs), (xs[-1], -h - 0.16)]))
        # The sun goes round once for the three pictures.
        spots = [(-0.18, 0.72), (0.3, 0.55), (-1.25, 0.6)]
        t = (s * 3) % 3
        a, b, part = spots[int(t)], spots[(int(t) + 1) % 3], smooth(0.5, 1.0, t % 1)
        arc = 0.12 * math.sin(math.pi * part)
        sun.matrix_local = Matrix.Translation((a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part + arc, 0.02)) @ sun_home

    return dict(root=root, move=move, azimuth=(-16, 16), elevation=(6, 6), loop=True)


def agent():
    """Done: a check mark. Blood runs through it from its start to its end."""
    points = [(-1.62, 0.02), (-0.62, -1.02), (1.62, 1.08), (1.18, 1.52), (-0.6, -0.14), (-1.18, 0.46)]
    root = group("agent")
    upright(root)
    tank = Tank([round_corners(points, [0.2, 0.2, 0.2, 0.2, 0.1, 0.2])], 0.48, parent=root)
    line = LineString([(-1.62, 0.44), (-0.61, -0.58), (1.62, 1.5)])

    def move(s):
        first, last = smooth(0.8, 1.0, s) * 1.25 - 0.2, smooth(0.0, 0.5, s) * 1.25 - 0.2
        part = substring(line, max(0, first) * line.length, min(1, max(0, last)) * line.length)
        if last <= 0.005 or first >= 0.995:
            tank.pour(Point(99, 99).buffer(0.1))
        else:
            tank.pour(part.buffer(0.5, quad_segs=24))

    return dict(root=root, move=move, azimuth=(-20, 20), elevation=(8, 8), loop=True)


HEARTBEAT = [(-2.05, 0), (-1.62, 0.46), (-1.18, 0), (-0.64, -0.85), (0, 4.7), (0.66, -1.5), (1.24, 0), (1.74, 0.62), (2.24, 0)]


class Way:
    """A line whose corners are arcs with the given radius, and the place after a given length"""

    def __init__(self, corners, radius, steps=40):
        p = [np.array(c, float) for c in corners]
        away = [((a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)) for a, b, c in zip(p, p[1:], p[2:])]
        half = [math.acos(np.clip(u @ v, -1, 1)) / 2 for u, v in away]  # Between the corner's middle and its sides
        # How much of its two sides every arc takes. Where they do not fit next to each other, they get smaller.
        take = [0, *(radius / math.tan(h) for h in half), 0]
        fits = [min(1, np.linalg.norm(b - a) / (s + t + 1e-9)) for a, b, s, t in zip(p, p[1:], take, take[1:])]
        line = [p[0]]
        for b, (u, v), h, before, after in zip(p[1:], away, half, fits, fits[1:]):
            r = radius * min(before, after)
            middle, side = (u + v) / np.linalg.norm(u + v), (u - v) / np.linalg.norm(u - v)
            centre = b + middle * r / math.sin(h)
            line += [centre - middle * r * math.cos(t) + side * r * math.sin(t) for t in np.linspace(math.pi / 2 - h, h - math.pi / 2, steps + 1)]
        self.p = np.array(line + [p[-1]])
        self.at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.p, axis=0), axis=1))])
        self.length = self.at[-1]

    def __call__(self, u):
        return np.array([np.interp(u, self.at, self.p[:, k]) for k in range(2)])

    def angle(self, u):
        d = self(u + 0.04) - self(u - 0.04)
        return math.atan2(d[1], d[0])


def pulse():
    """The line of a heartbeat as a clear tube. Every beat pushes blood through it."""
    root = group("pulse")
    upright(root)
    end = 9.5
    way = Way([(-end, 0)] + [(x + a, y) for x in (-2.75, 2.75) for a, y in HEARTBEAT] + [(end, 0)], 0.36)
    tube([(x, y, 0) for x, y in way.p], 0.28, clear(), root, name="shell")
    along, around = 2400, 40
    u = np.linspace(0, way.length, along)
    middle = np.array([way(v) for v in u])
    turn = np.array([way.angle(v) for v in u])
    # Out of the line, in the plane of the picture
    normal = np.stack([-np.sin(turn), np.cos(turn), 0 * turn], -1)
    ring = np.arange(around) / around * 2 * np.pi
    circle_ = np.cos(ring)[None, :, None] * normal[:, None, :] + np.sin(ring)[None, :, None] * np.array([0, 0, 1.0])
    centre = np.concatenate([middle, 0 * middle[:, :1]], 1)
    faces = [(i * around + j, i * around + (j + 1) % around, (i + 1) * around + (j + 1) % around, (i + 1) * around + j) for i in range(along - 1) for j in range(around)]
    data = mesh("liquid", centre.repeat(around, 0), faces)
    heat = data.attributes.new("heat", "FLOAT", "POINT")
    wet().objects.link(add(data, "liquid", blood(), root))
    run = way.length + 7
    period = way.length / 12

    def move(s):
        back = s * run - 2 - u
        swell = np.exp(-((back / 0.55) ** 2)) + 0.35 * np.exp(-(((back - 1.5) / 0.5) ** 2))
        a = 2 * np.pi * (u / period - 2 * s)
        radius = 0.168 + 0.082 * np.minimum(1, swell) + 0.012 * np.sin(a) + 0.008 * np.sin(2 * a + 1)
        data.vertices.foreach_set("co", (centre[:, None] + circle_ * radius[:, None, None]).astype(np.float32).ravel())
        warm = np.where(back < 0, np.exp(-((back / 0.5) ** 2)), np.exp(-back * 0.6)) * 0.55
        heat.data.foreach_set("value", warm.repeat(around).astype(np.float32))
        data.update()

    # The tube is longer than the picture, so the picture has a fixed place.
    root.location = (0, 0, -0.9)
    return dict(root=root, move=move, azimuth=(-5, 5), elevation=(4, 4), loop=True, distance=26, still=True)


def drop(balls, turn=0.0):
    """Blood that floats: a few balls (x, y, z, radius) that have grown together"""
    root = group("drop")
    ball = bpy.data.metaballs.new("liquid")
    ball.resolution = ball.render_resolution = 0.05
    ball.threshold = 0.35
    for x, y, z, r in balls:
        element = ball.elements.new()
        element.co, element.radius = (x, y, z), r
    obj = add(ball, "liquid", blood(), root)
    wet().objects.link(obj)
    root.rotation_euler = (0, turn, 0)
    return dict(root=root, move=None, azimuth=(0, 0), elevation=(6, 6), still=True, distance=9)


def bead():
    return drop([(0, 0, 0, 1.7), (0.25, 0, 0.18, 1.5)])


def tear():
    return drop([(0, 0, -0.6, 1.5), (0.03, 0, 0.0, 1.15), (0.08, 0, 0.6, 0.85), (0.16, 0, 1.12, 0.62)], 0.5)


def twin():
    return drop([(-0.55, 0, -0.35, 1.45), (0.3, 0, 0.28, 0.95), (1.0, 0, 0.75, 0.95)])


def look(model, s, lens=70, distance=None):
    way = s
    if model.get("loop"):
        s = sway(s)
    a0, a1 = model["azimuth"]
    e0, e1 = model["elevation"]
    cam = bpy.context.scene.camera
    aim(cam, orbit((0, 0, 0), model["distance"], a0 + (a1 - a0) * s, e0 + (e1 - e0) * s), (0, 0, 0))
    if model["move"]:
        model["move"](way)


def fit(model, steps=9, share=0.9):
    """Moves the model to the middle and finds the distance at which it fills the picture."""
    if model.get("still"):
        camera((0, -10, 0), (0, 0, 0), 70)
        return
    corners = []
    for s in (0, 0.25, 0.5, 0.75) if model.get("loop") else (0,):
        if model["move"]:
            model["move"](s)
        bpy.context.view_layer.update()
        depth = bpy.context.evaluated_depsgraph_get()
        for obj in bpy.context.scene.objects:
            if obj.type in ("MESH", "CURVE") and obj.name.startswith(("shell", "box", "plate", "bracket")):
                made = obj.evaluated_get(depth).to_mesh()
                corners += [obj.matrix_world @ v.co for v in list(made.vertices)[:: max(1, len(made.vertices) // 60)]]
    low = Vector([min(c[i] for c in corners) for i in range(3)])
    high = Vector([max(c[i] for c in corners) for i in range(3)])
    middle = (low + high) / 2
    model["root"].location -= middle
    points = np.array([[*(c - middle), 1] for c in corners])
    camera((0, -10, 0), (0, 0, 0), 70)
    near, far = 2.0, 60.0
    for _ in range(20):
        model["distance"] = (near + far) / 2
        widest = 0
        for s in np.linspace(0, 1, steps):
            look(model, s)
            m = np.array(view_matrix()).reshape(4, 4)
            q = points @ m.T
            widest = max(widest, np.abs(q[:, :2] / q[:, 3:]).max())
        if widest > share:
            near = model["distance"]
        else:
            far = model["distance"]


FULL = 0.86  # Some air stays above the blood, so that one sees that it is liquid.


def fill_up(model, s):
    """Blood flows in while the page scrolls. Every part has its own share of the way."""
    done = (s - landing(0) - 0.01) / (landing(1) - landing(0))
    for tank, _, first, last in model["tanks"]:
        part = min(1.0, max(0.0, (done - first) / (last - first)))
        rest = 0.35 + math.exp(-max(0.0, done - last) * 1.6)
        waves = slosh(s * 3 + first, 0.05 * rest, tank.right - tank.left)
        tank.fill(FULL * part if part else -0.5, waves)


def landings(model):
    """x, y, z and order of every cell of the live scene"""
    rnd, out = random.Random(8), []
    for tank, count, first, last in model["tanks"]:
        for i, p in enumerate(tank.places(count, FULL)):
            order = first + (last - first) * (i / count + rnd.uniform(-0.03, 0.03))
            out.append([*(round(v, 4) for v in tank.parent.matrix_world @ Vector(p)), round(min(1.0, max(0.0, order)), 4)])
    return sorted(out, key=lambda c: c[3])


FRAMES = {"bead": 1, "tear": 1, "twin": 1, "runner": 84, "video": 96, "pictures": 168, "agent": 108, "pulse": 108}  # 24 per second


def main():
    name = argument("name", "gpu")
    out = argument("out", "out")
    hardware, floats = name in ("gpu", "ram", "ssd"), name in ("bead", "tear", "twin")
    width = argument("width", 1200)
    frames = argument("frames", FRAMES.get(name, 48))
    os.makedirs(out, exist_ok=True)
    began = time.time()
    new_scene(width, round(width * (5 / 12 if name == "pulse" else 1 if floats else 3 / 4)), argument("samples", 48), transparent=hardware or floats)
    # The blood gets a new shape for every picture, and Cycles would mix it up with the shape before.
    bpy.context.scene.render.use_persistent_data = False
    daylight(argument("light", 1.0), page=not (hardware or floats))
    model = globals()[name]()
    fit(model)
    print(name, "distance", round(model["distance"], 2), f"{time.time() - began:.1f} s", flush=True)

    def draw(s, path):
        look(model, s)
        if hardware:
            fill_up(model, s)
        begin = time.time()
        render(path)
        print(os.path.basename(path), f"{time.time() - begin:.1f} s", flush=True)

    if "--at" in sys.argv:
        draw(argument("at", 0.5), os.path.join(out, f"{name}-at.png"))
        return
    if hardware:
        bpy.context.view_layer.update()
        views, cells_ = [], landings(model)
        for i in range(frames):
            look(model, i / (frames - 1))
            views.append(view_matrix())
        with open(os.path.join(out, f"{name}.json"), "w") as file:
            json.dump({"frames": frames, "views": views, "cells": cells_, "radius": model["radius"]}, file)
    for i in range(argument("first", 0), argument("last", frames - 1) + 1, argument("step", 1)):
        path = os.path.join(out, f"{name}-{i:03d}.png")
        if not os.path.exists(path):
            draw(i / (frames - 1) if hardware else i / frames, path)


if __name__ == "__main__":
    main()
