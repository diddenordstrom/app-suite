"""Build blender/muscle-map.blend: the shaped male body (build/male.npy) with the muscle texture on it.
Run: Blender --background --python blender/build_blend.py   (after the steps in README.md)"""
import bpy, os, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
V = np.load(f"{root}/build/male.npy"); VT = []; faces = []; cur = None
for l in open(f"{root}/assets/base.obj"):
    if l.startswith("vt "): VT.append([float(x) for x in l.split()[1:3]])
    elif l.startswith("g "): cur = l.split()[1]
    elif l.startswith("f ") and cur == "body":
        faces.append([tuple(int(i) - 1 for i in t.split("/")[:2]) for t in l.split()[1:]])
# MakeHuman: y up, decimetres -> Blender: z up, metres
P = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) * 0.1
used = sorted({v for f in faces for v, _ in f}); remap = {v: i for i, v in enumerate(used)}
bpy.ops.wm.read_factory_settings(use_empty=True)
me = bpy.data.meshes.new("body"); me.from_pydata([P[v].tolist() for v in used], [], [[remap[v] for v, _ in f] for f in faces])
uv = me.uv_layers.new(name="UVMap"); k = 0
for f in faces:
    for _, t in f: uv.data[k].uv = VT[t]; k += 1
me.shade_smooth() if hasattr(me, "shade_smooth") else None
ob = bpy.data.objects.new("body", me); bpy.context.scene.collection.objects.link(ob)
# paintable colour image made from muscles.png (R = group id, G = coverage); the original stays the export target
src = bpy.data.images.load(f"{root}/build/muscles.png"); w, h = src.size
a = (np.array(src.pixels[:]).reshape(h, w, 4)[..., :3] * 255).round()
import colorsys
pal = np.array([[0.55, 0.55, 0.58]] + [colorsys.hsv_to_rgb((i * 0.37) % 1, 0.75, 0.95) for i in range(1, 20)])  # one colour per group id
rgb = pal[np.clip(a[..., 0].round().astype(int), 0, 19)]; rgb[a[..., 1] <= 127] = [0.08, 0.08, 0.09]
rgba = np.dstack([rgb, np.ones(a.shape[:2])]).astype(np.float32)
img = bpy.data.images.new("muscles_paint", a.shape[1], a.shape[0]); img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = f"{here}/muscles_paint.png"; img.file_format = "PNG"; img.save()
mat = bpy.data.materials.new("body"); mat.use_nodes = True
tex = mat.node_tree.nodes.new("ShaderNodeTexImage"); tex.image = img
mat.node_tree.links.new(tex.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
ob.data.materials.append(mat)
# ---------- skeleton: MakeHuman's default rig, joints placed on the shaped body, weights from default_weights.mhw
import json
from mathutils import Vector
skel = json.load(open(f"{root}/assets/default.mhskel")); W = json.load(open(f"{root}/assets/default_weights.mhw"))["weights"]
J = {k: P[v].mean(0) for k, v in skel["joints"].items()}
bpy.context.view_layer.objects.active = ob
arm = bpy.data.armatures.new("rig"); rig = bpy.data.objects.new("rig", arm); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="EDIT")
for name, b in skel["bones"].items():
    e = arm.edit_bones.new(name); e.head = Vector(J[b["head"]]); e.tail = Vector(J[b["tail"]])
    if (e.tail - e.head).length < 1e-4: e.tail = e.head + Vector((0, 0, 0.01))
for name, b in skel["bones"].items():
    if b["parent"]: arm.edit_bones[name].parent = arm.edit_bones[b["parent"]]
bpy.ops.object.mode_set(mode="OBJECT")
for bone, pairs in W.items():
    g = ob.vertex_groups.new(name=bone)
    for vi, w in pairs:
        if vi in remap: g.add([remap[vi]], w, "REPLACE")
ob.parent = rig; mod = ob.modifiers.new("Armature", "ARMATURE"); mod.object = rig
bpy.ops.wm.save_as_mainfile(filepath=f"{here}/muscle-map.blend")
print("BLEND_OK", len(used), "verts")
