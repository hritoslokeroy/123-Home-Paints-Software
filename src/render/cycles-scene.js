// HVCCL001, little endian. Only numbers and pixel buffers cross the native boundary.
// Keep the section order in sync with the bounded reader in native/visualizer.cpp.
export function encodeCyclesScene(scene, camera, settings) {
  const { positions, normals, uv, triangles, materialIndices, materials, lighting } = scene;
  const vertices = positions.length / 3;
  if (!Number.isInteger(vertices) || !vertices || normals.length !== positions.length ||
      uv.length !== 2 * vertices || triangles.length !== 3 * materialIndices.length) {
    throw new Error('Incomplete render geometry.');
  }
  const textures = new Map();
  for (const { map } of materials) {
    if (map && !textures.has(map)) textures.set(map, textures.size + 1);
  }
  const lights = [...lighting.lights, ...(lighting.cove ?? [])];
  const parts = [
    new TextEncoder().encode('HVCCL001'),
    new Uint32Array([settings.width, settings.height, settings.samples, settings.bounces, Number(camera.plan),
      vertices, materialIndices.length, materials.length, lights.length, textures.size]),
    new Float32Array([...camera.eye, ...camera.right, ...camera.up, ...camera.forward,
      camera.halfWidth, camera.halfHeight, camera.verticalShift ?? 0, lighting.exposure, ...lighting.sky]),
  ];
  for (const light of lights) {
    // Place the emitter just in front of its visible fixture to avoid self-occlusion.
    const center = light.center.map((v, axis) => v + (light.paired ? light.normal[axis] * 0.001 : 0));
    parts.push(new Float32Array([...center, ...light.across, ...light.along, ...light.normal, ...light.radiance]));
  }
  for (const { color, roughness, surface, metalness, emission, map } of materials) {
    parts.push(new Float32Array([...color, surface?.roughness ?? roughness, metalness, emission ?? 0,
      ...(map?.repeat ?? [1, 1])]), new Uint32Array([textures.get(map) ?? 0, Number(Boolean(map?.wrapX || map?.wrapY))]));
  }
  parts.push(positions, normals, uv, triangles, materialIndices);
  for (const { width, height, pixels } of textures.keys()) {
    if (pixels.byteLength !== width * height * 4) throw new Error('Invalid render texture.');
    parts.push(new Uint32Array([width, height]), pixels);
  }
  const size = parts.reduce((total, part) => total + part.byteLength, 0);
  if (size > 256 * 1024 * 1024) throw new Error('The scene exceeds the 256 MB Cycles transfer limit.');
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(new Uint8Array(part.buffer, part.byteOffset, part.byteLength), offset);
    offset += part.byteLength;
  }
  return bytes;
}
