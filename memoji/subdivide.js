// One Catmull–Clark pass on positions. UVs are split linearly across their
// original islands. The same position weights work for each morph delta.
export function subdivide(faces, vertexCount, sourceUV) {
  const facePoints = faces.map(face => face.map(([position]) => position));
  const incidentFaces = Array.from({ length: vertexCount }, () => []);
  const incidentEdges = Array.from({ length: vertexCount }, () => []);
  const edgeByKey = new Map();
  const edges = [];
  const uv = [...sourceUV];

  function appendUV(u, v) {
    const index = uv.length / 2;
    uv.push(u, v);
    return index;
  }

  function midpointUV(a, b) {
    return appendUV((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2);
  }

  const refinedFaces = faces.flatMap((face, faceIndex) => {
    const centerUV = appendUV(
      face.reduce((sum, [, index]) => sum + uv[index * 2], 0) / face.length,
      face.reduce((sum, [, index]) => sum + uv[index * 2 + 1], 0) / face.length
    );
    const faceEdges = face.map(([a, aUV], index) => {
      const [b, bUV] = face[(index + 1) % face.length];
      const key = Math.min(a, b) * vertexCount + Math.max(a, b);
      let edge = edgeByKey.get(key);
      if (!edge) {
        edge = { a, b, index: vertexCount + faces.length + edges.length, faces: [] };
        edges.push(edge);
        edgeByKey.set(key, edge);
        incidentEdges[a].push(edge);
        incidentEdges[b].push(edge);
      }
      edge.faces.push(faceIndex);
      incidentFaces[a].push(faceIndex);
      return [edge.index, midpointUV(aUV, bUV)];
    });
    return face.map((corner, index) => [
      corner,
      faceEdges[index],
      [vertexCount + faceIndex, centerUV],
      faceEdges[(index + face.length - 1) % face.length]
    ]);
  });

  function refine(source) {
    const result = new Float32Array((vertexCount + faces.length + edges.length) * 3);
    for (let axis = 0; axis < 3; axis++) {
      const component = vertex => source[vertex * 3 + axis];
      const centers = facePoints.map(face => face.reduce((sum, index) => sum + component(index), 0) / face.length);
      centers.forEach((center, index) => { result[(vertexCount + index) * 3 + axis] = center; });
      for (const edge of edges) {
        const midpoint = (component(edge.a) + component(edge.b)) / 2;
        result[edge.index * 3 + axis] = edge.faces.length === 2
          ? (midpoint * 2 + centers[edge.faces[0]] + centers[edge.faces[1]]) / 4
          : midpoint;
      }
      for (let vertex = 0; vertex < vertexCount; vertex++) {
        const here = component(vertex);
        const adjacent = incidentEdges[vertex];
        const neighbors = incidentFaces[vertex];
        const boundaries = adjacent.filter(edge => edge.faces.length === 1);
        const opposite = edge => component(edge.a === vertex ? edge.b : edge.a);
        let value = here;
        if (boundaries.length === 2) {
          value = (6 * here + opposite(boundaries[0]) + opposite(boundaries[1])) / 8;
        } else if (!boundaries.length && neighbors.length >= 3 && adjacent.length === neighbors.length) {
          const count = neighbors.length;
          const faceAverage = neighbors.reduce((sum, index) => sum + centers[index], 0) / count;
          const edgeAverage = adjacent.reduce((sum, edge) => sum + (here + opposite(edge)) / 2, 0) / count;
          value = (faceAverage + 2 * edgeAverage + (count - 3) * here) / count;
        }
        result[vertex * 3 + axis] = value;
      }
    }
    return result;
  }

  function refineEdgeChain(chain) {
    return chain.flatMap((a, i) => {
      if (i + 1 === chain.length) return [a];
      const b = chain[i + 1];
      const edge = edgeByKey.get(Math.min(a, b) * vertexCount + Math.max(a, b));
      if (!edge) throw new Error('Invalid eyelid edge chain');
      return [a, edge.index];
    });
  }

  return { faces: refinedFaces, uv, refine, refineEdgeChain };
}
