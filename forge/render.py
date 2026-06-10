"""Rendering: tessellate B-Rep solids and draw shaded views with matplotlib.

The kernel's exact geometry is meshed only for display; the STEP/STL
exports remain the source of truth for manufacturing.
"""

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import LightSource
from mpl_toolkits.mplot3d.art3d import Poly3DCollection


def tessellate(solid, tolerance=0.2, max_edge=9.0):
    """Mesh a build123d solid -> (Nx3 vertices, Mx3 triangle indices).

    Large flat faces tessellate to a few huge triangles, which breaks
    matplotlib's per-polygon depth sorting; subdividing long edges keeps
    the painter's algorithm honest.
    """
    verts, faces = solid.tessellate(tolerance)
    v = np.array([(p.X, p.Y, p.Z) for p in verts])
    f = np.array(faces, dtype=int)
    return _subdivide(v, f, max_edge)


def _subdivide(v, f, max_edge):
    """Split any triangle whose longest edge exceeds max_edge."""
    while True:
        tri = v[f]
        edges = np.stack(
            [
                np.linalg.norm(tri[:, 1] - tri[:, 0], axis=1),
                np.linalg.norm(tri[:, 2] - tri[:, 1], axis=1),
                np.linalg.norm(tri[:, 0] - tri[:, 2], axis=1),
            ],
            axis=1,
        )
        longest = edges.argmax(axis=1)
        too_big = edges.max(axis=1) > max_edge
        if not too_big.any():
            return v, f
        keep = f[~too_big]
        big, le = f[too_big], longest[too_big]
        idx = np.arange(len(big))
        i0 = big[idx, le]
        i1 = big[idx, (le + 1) % 3]
        i2 = big[idx, (le + 2) % 3]
        mids = len(v) + idx
        v = np.vstack([v, (v[i0] + v[i1]) / 2])
        f = np.vstack(
            [keep, np.stack([i0, mids, i2], axis=1), np.stack([mids, i1, i2], axis=1)]
        )


def _draw(ax, meshes, elev, azim):
    light = LightSource(azdeg=315, altdeg=45)
    mins = np.full(3, np.inf)
    maxs = np.full(3, -np.inf)
    for v, f, color in meshes:
        tris = v[f]
        coll = Poly3DCollection(
            tris,
            facecolors=color,
            shade=True,
            lightsource=light,
            edgecolor=(0, 0, 0, 0.06),
            linewidth=0.15,
        )
        ax.add_collection3d(coll)
        mins = np.minimum(mins, v.min(axis=0))
        maxs = np.maximum(maxs, v.max(axis=0))
    center = (mins + maxs) / 2
    half = (maxs - mins).max() / 2 * 1.05
    ax.set_xlim(center[0] - half, center[0] + half)
    ax.set_ylim(center[1] - half, center[1] + half)
    ax.set_zlim(center[2] - half, center[2] + half)
    ax.set_box_aspect((1, 1, 1))
    ax.view_init(elev=elev, azim=azim)
    ax.set_axis_off()


def render_meshes(meshes, path, elev=28, azim=-55, dpi=160):
    fig = plt.figure(figsize=(8, 6))
    ax = fig.add_subplot(111, projection="3d")
    _draw(ax, meshes, elev, azim)
    fig.tight_layout(pad=0)
    fig.savefig(path, dpi=dpi, bbox_inches="tight", facecolor="white")
    plt.close(fig)


def instance_meshes(instances, explode_scale=0.0, tolerance=0.2):
    """Tessellate all instances, offset by their explode vectors."""
    meshes = []
    for it in instances:
        v, f = tessellate(it.solid, tolerance)
        if explode_scale:
            v = v + np.array(it.explode) * explode_scale
        meshes.append((v, f, it.color))
    return meshes
