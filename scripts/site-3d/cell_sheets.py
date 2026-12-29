"""Pictures of the red blood cell for the live scene (site/scene.js).

atlas:  one small cell from 16 x 16 directions. The scene picks the picture that fits how a cell lies.
tumble: one large cell in 72 steps of a full turn, with a transparent background.

    python cell_sheets.py --kind atlas --out atlas.png
"""

import math

import bpy
from mathutils import Matrix, Vector

import kit

KIND = kit.argument("kind", "atlas")
OUT = kit.argument("out", "sheet.png")
TILE = kit.argument("tile", 96 if KIND == "atlas" else 320)
SAMPLES = kit.argument("samples", 96)
COLUMNS, ROWS = (16, 16) if KIND == "atlas" else (9, 8)
MARGIN = 1.08  # Half a tile, if the cell has the radius 1


def direction(column, row):
    """The axis of the cell in a tile. x points right, y up and z to the viewer. scene.js does the reverse."""
    u, v = 2 * column / (COLUMNS - 1) - 1, 2 * row / (ROWS - 1) - 1
    x, y = (u + v) / 2, (u - v) / 2
    return Vector((x, y, 1 - abs(x) - abs(y))).normalized()


def sun(way, power, color, angle):
    data = bpy.data.lights.new("sun", "SUN")
    data.energy = power
    data.color = kit.linear(color)[:3]
    data.angle = math.radians(angle)
    obj = bpy.data.objects.new("sun", data)
    bpy.context.collection.objects.link(obj)
    kit.aim(obj, Vector(way) * 50, (0, 0, 0))


scene = kit.new_scene(COLUMNS * TILE, ROWS * TILE, SAMPLES)
# Suns light every tile in the same way. The camera looks along +Y, so -Y points to the viewer.
sun((-0.5, -0.55, 0.85), 3.9, "#fff1e6", 34)
sun((0.95, 0.35, 0.15), 3.0, "#ff2a3c", 26)
sun((-0.9, 0.5, 0.1), 1.2, "#ffd9c2", 20)
sun((0.2, 0.3, 1.0), 0.35, "#ffe2d2", 60)
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = kit.linear("#a8565a")
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.16

skin = kit.blood_cell_material(detail=KIND == "tumble")
shape = kit.cell_mesh(48, 96, 0.03 if KIND == "tumble" else 0.0)
shape.materials.append(skin)
step = 2 * MARGIN
for row in range(ROWS):
    for column in range(COLUMNS):
        if KIND == "atlas":
            n = direction(column, row)
            axis = Vector((n.x, -n.z, n.y))
            turn = Vector((0, -1, 0)).rotation_difference(axis).to_matrix() @ Vector((0, 0, 1)).rotation_difference((0, -1, 0)).to_matrix()
        else:
            # A turn around a slanted axis shows the dents, the rim and the side.
            a = 2 * math.pi * (row * COLUMNS + column) / (COLUMNS * ROWS)
            turn = Matrix.Rotation(a, 3, Vector((0.86, -0.1, 0.5))) @ Matrix.Rotation(0.5, 3, "Y") @ Matrix.Rotation(1.1, 3, "X")
        obj = bpy.data.objects.new("cell", shape)
        bpy.context.collection.objects.link(obj)
        at = Vector(((column - (COLUMNS - 1) / 2) * step, 0, ((ROWS - 1) / 2 - row) * step))
        obj.matrix_world = Matrix.Translation(at) @ turn.to_4x4()

cam = kit.camera((0, -30, 0), (0, 0, 0))
cam.data.type = "ORTHO"
cam.data.ortho_scale = max(COLUMNS, ROWS) * step
kit.render(OUT)
