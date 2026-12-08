// Extended-range radiance is separate from the main scene and only runs during the Sun pass.
const shader = `
struct Solar {
  resolution: vec2f,
  tanFov: f32,
  radius: f32,
  center: vec3f,
  time: f32,
};
@group(0) @binding(0) var<uniform> solar: Solar;

@vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let screen = pos.xy / solar.resolution;
  let ndc = vec2f(screen.x * 2.0 - 1.0, 1.0 - screen.y * 2.0);
  let ray = normalize(vec3f(ndc * vec2f(solar.resolution.x / solar.resolution.y, 1.0) * solar.tanFov, -1.0));
  let nearest = ray * max(0.0, dot(ray, solar.center)) - solar.center;
  let xy = nearest.xy / solar.radius;
  let r = length(nearest) / solar.radius;
  if (r > 1.9) { return vec4f(0); }
  let angle = atan2(xy.y, xy.x);
  let streamers = pow(0.5 + 0.5 * sin(angle * 10.0 + sin(angle * 6.0 + solar.time * 0.21)), 5.0);
  let edge = exp(-abs(r - 1.0) * 19.0);
  let halo = select(0.0, exp(-max(0.0, r - 1.0) * 8.2) * streamers, r >= 1.0);
  let graining = sin(xy.x * 57.0 + solar.time * 0.31 + sin(xy.y * 31.0));
  let core = (1.0 - smoothstep(0.22, 0.97, r)) * (0.87 + graining * 0.13);
  let energy = core * 2.05 + edge * 1.15 + halo * 0.74;
  let coverage = min(0.54, 0.46 * core + edge * 0.31 + halo * 0.12);
  return vec4f(energy * vec3f(1.0, 0.61, 0.29), coverage);
}
`;

/** Activate a half-resolution HDR canvas when the browser exposes extended tone mapping. */
export async function createSolarHDR(THREE, camera, sun, radius) {
    const flag = new URLSearchParams(location.search).get('hdr');
    if (!navigator.gpu || flag === '0' || (flag !== '1' && !matchMedia('(dynamic-range: high)').matches)) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'solar-hdr';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true;
    let device;
    try {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) return;
        device = await adapter.requestDevice();
        const context = canvas.getContext('webgpu');
        if (!context) { device.destroy(); return; }
        device.pushErrorScope('validation');
        context.configure({ device, format: 'rgba16float', alphaMode: 'premultiplied', toneMapping: { mode: 'extended' } });
        if (await device.popErrorScope()) { device.destroy(); return; }
        if (typeof context.getConfiguration === 'function' &&
            context.getConfiguration()?.toneMapping?.mode !== 'extended') { device.destroy(); return; }
        const module = device.createShaderModule({ code: shader });
        const pipeline = await device.createRenderPipelineAsync({
            layout: 'auto',
            vertex: { module, entryPoint: 'vertex' },
            fragment: { module, entryPoint: 'fragment', targets: [{ format: 'rgba16float' }] },
        });
        const values = new Float32Array(8);
        const uniforms = device.createBuffer({ size: values.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        const bindGroup = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: { buffer: uniforms } }],
        });
        document.body.append(canvas);
        canvas.dataset.range = 'extended';
        const point = new THREE.Vector3();
        let last = -Infinity;
        let available = true;
        function disable() {
            available = false;
            canvas.hidden = true;
            canvas.dataset.range = 'unavailable';
        }
        device.lost.then(disable);

        return (now, time, solarPass) => {
            if (!available || !solarPass) { canvas.hidden = true; return; }
            const distance = camera.position.distanceTo(sun.position);
            point.copy(sun.position).applyMatrix4(camera.matrixWorldInverse);
            if (point.z >= 0 || distance > radius * 5.5) { canvas.hidden = true; return; }
            canvas.hidden = false;
            if (now - last < 32) return;
            last = now;
            const width = Math.max(1, Math.floor(innerWidth * 0.55));
            const height = Math.max(1, Math.floor(innerHeight * 0.55));
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            values[0] = width;
            values[1] = height;
            values[2] = Math.tan(camera.fov * Math.PI / 360);
            values[3] = radius;
            values[4] = point.x;
            values[5] = point.y;
            values[6] = point.z;
            values[7] = time;
            try {
                device.queue.writeBuffer(uniforms, 0, values);
                const encoder = device.createCommandEncoder();
                const pass = encoder.beginRenderPass({
                    colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear',
                        clearValue: { r: 0, g: 0, b: 0, a: 0 }, storeOp: 'store' }],
                });
                pass.setPipeline(pipeline);
                pass.setBindGroup(0, bindGroup);
                pass.draw(3);
                pass.end();
                device.queue.submit([encoder.finish()]);
            } catch {
                disable();
            }
        };
    } catch {
        device?.destroy();
    }
}
