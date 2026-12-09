import { subdivide } from './subdivide.js';
import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';

function decode(value, Type) {
  return new Type(Uint8Array.from(atob(value), byte => byte.charCodeAt(0)).buffer);
}

function readFaces(elements, hasUV) {
  const faces = [];
  for (const element of elements) {
    const polygon = decode(element.data, Uint32Array);
    let cursor = element.faces;
    for (let face = 0; face < element.faces; face++) {
      const corners = [];
      for (let corner = 0; corner < polygon[face]; corner++) {
        const positionIndex = polygon[cursor++];
        const uvIndex = polygon[cursor++];
        corners.push([positionIndex, hasUV ? uvIndex : 0]);
      }
      faces.push(corners);
    }
  }
  return faces;
}

// The front-facing upper and lower rim edges in the demo's exported head.
const lidRims = [
  { key: 'eyeBlink_L', upper: [171, 142, 230, 400, 396, 391], lower: [170, 277, 283, 296, 290, 162] },
  { key: 'eyeBlink_R', upper: [707, 678, 766, 936, 932, 927], lower: [706, 813, 819, 832, 826, 698] }
];

export function makeMeshGeometry(model, origin = [0, 0, 0], smooth = false, balanceBlink = false, joinLids = false) {
  let base = decode(model.positions, Float32Array);
  let sourceUV = decode(model.uv, Float32Array);
  let morphs = Object.entries(model.morphs).map(([name, data]) => {
    const delta = decode(data, Float32Array);
    if (balanceBlink && /^eyeBlink_[LR]$/.test(name)) {
      // Match face and lashes before subdivision. The native export pulls the
      // upper lid too far down for this rig; let the lower lid meet it higher.
      for (let i = 0; i < delta.length; i += 3) {
        const dy = delta[i + 1];
        if (dy < 0) {
          delta[i + 1] = dy * .68;
          delta[i + 2] *= .62;
        } else {
          delta[i + 1] = dy * 1.24;
          if (dy > 0) delta[i + 2] *= .66;
        }
      }
    }
    return [name, delta];
  });
  let rims = [];
  let faces = readFaces(model.elements, sourceUV.length > 0);
  if (!sourceUV.length) sourceUV = new Float32Array(2);
  if (smooth) {
    const subdivision = subdivide(faces, base.length / 3, sourceUV);
    if (joinLids && base.length === 1140 * 3) {
      rims = lidRims.map(({ key, upper, lower }) => ({
        key, upper: subdivision.refineEdgeChain(upper), lower: subdivision.refineEdgeChain(lower)
      }));
    }
    base = subdivision.refine(base);
    morphs = morphs.map(([name, data]) => [name, subdivision.refine(data)]);
    ({ faces, uv: sourceUV } = subdivision);
  }

  const points = [];
  const uv = [];
  const triangles = [];
  const vertices = new Map();
  for (const face of faces) {
    const corners = face.map(([positionIndex, uvIndex]) => {
      const key = positionIndex * sourceUV.length + uvIndex;
      if (!vertices.has(key)) {
        vertices.set(key, points.length);
        points.push(positionIndex * 3);
        uv.push(sourceUV[uvIndex * 2], sourceUV[uvIndex * 2 + 1]);
      }
      return vertices.get(key);
    });
    for (let corner = 2; corner < corners.length; corner++) {
      triangles.push(corners[0], corners[corner - 1], corners[corner]);
    }
  }

  const position = new BufferAttribute(new Float32Array(points.length * 3), 3).setUsage(DynamicDrawUsage);
  const normal = new BufferAttribute(new Float32Array(points.length * 3), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(triangles);
  if (joinLids) {
    const rimWeight = new Float32Array(base.length / 3);
    for (const { upper } of rims) {
      upper.forEach((vertex, i) => {
        const taper = Math.min(1, i / 2, (upper.length - 1 - i) / 2);
        rimWeight[vertex] = taper;
      });
    }
    geometry.setAttribute('lidRim', new BufferAttribute(Float32Array.from(points, i => rimWeight[i / 3]), 1));
  }

  const deformed = new Float32Array(base.length);
  const normals = new Float32Array(base.length);
  const offsets = triangles.map(vertex => points[vertex]);

  function pose(weights) {
    deformed.set(base);
    for (const [name, delta] of morphs) {
      const weight = weights[name] ?? 0;
      if (Math.abs(weight) < 0.001) continue;
      for (let i = 0; i < deformed.length; i++) deformed[i] += delta[i] * weight;
    }

    // Pair the actual refined eyelid vertices, instead of guessing the seam
    // from screen coordinates. At full closure both rims share one edge.
    for (const { key, upper, lower } of rims) {
      const t = Math.min(1, Math.max(0, ((weights[key] ?? 0) - .77) / .23));
      const blend = .5 * t * t * (3 - 2 * t);
      if (blend === 0) continue;
      upper.forEach((vertex, i) => {
        const a = vertex * 3;
        const b = lower[i] * 3;
        for (let axis = 0; axis < 3; axis++) {
          const shift = (deformed[b + axis] - deformed[a + axis]) * blend;
          deformed[a + axis] += shift;
          deformed[b + axis] -= shift;
        }
      });
    }

    normals.fill(0);
    // Accumulate on shared source vertices so UV seams keep smooth normals.
    for (let i = 0; i < offsets.length; i += 3) {
      const a = offsets[i];
      const b = offsets[i + 1];
      const c = offsets[i + 2];
      const ux = deformed[b] - deformed[a];
      const uy = deformed[b + 1] - deformed[a + 1];
      const uz = deformed[b + 2] - deformed[a + 2];
      const vx = deformed[c] - deformed[a];
      const vy = deformed[c + 1] - deformed[a + 1];
      const vz = deformed[c + 2] - deformed[a + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (let corner = i; corner < i + 3; corner++) {
        const index = offsets[corner];
        normals[index] += nx;
        normals[index + 1] += ny;
        normals[index + 2] += nz;
      }
    }

    points.forEach((index, vertex) => {
      const x = normals[index], y = normals[index + 1], z = normals[index + 2];
      const length = Math.hypot(x, y, z) || 1;
      normal.setXYZ(vertex, x / length, y / length, z / length);
      position.setXYZ(vertex, deformed[index] - origin[0], deformed[index + 1] - origin[1], deformed[index + 2] - origin[2]);
    });
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }

  pose({});
  return { geometry, pose: morphs.length ? pose : null };
}
