const TAU = 2 * Math.PI;
const densities = {
    low: [2500, 5500], medium: [9000, 21000], high: [27000, 63000], ultra: [65000, 130000],
};

function generator(seed) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

const vertex = `
    attribute vec4 orbitData;
    uniform float uTime;
    uniform float uScale;
    uniform float uBelt;
    varying float vStrength;
    void main() {
        float radius = orbitData.x;
        float theta = orbitData.y + uTime * pow(radius, -1.5) * mix(1.5, 110.0, uBelt);
        float eccentric = uBelt * (0.015 + orbitData.w * 0.1);
        float arc = radius * (1.0 - eccentric * cos(theta * 2.0 + orbitData.y));
        vec3 local = vec3(cos(theta) * arc, orbitData.z, sin(theta) * arc);
        vec4 viewPoint = modelViewMatrix * vec4(local, 1.0);
        gl_Position = projectionMatrix * viewPoint;
        float distance = max(0.12, -viewPoint.z);
        float nearSide = smoothstep(0.05, 0.75, abs(cos(theta)));
        vStrength = mix(0.21, 0.74, orbitData.w) * (0.68 + 0.32 * nearSide);
        float normalSize = mix(0.55 + 5.0 / distance, 0.64 + 91.0 / distance, uBelt);
        gl_PointSize = clamp(normalSize * uScale, 0.75, 6.0);
    }
`;

const fragment = `
    uniform vec3 uColor;
    uniform float uBelt;
    varying float vStrength;
    void main() {
        vec2 offset = gl_PointCoord * 2.0 - 1.0;
        float mask = 1.0 - smoothstep(0.23, 0.98, length(offset));
        float albedo = clamp(1.02 - dot(offset, vec2(0.3, -0.34)), 0.45, 1.13);
        if (mask < 0.022) discard;
        gl_FragColor = vec4(uColor * albedo, mask * vStrength * mix(0.93, 0.62, uBelt));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

/** Keep ring and belt trajectories on the GPU using a fixed orbital catalog. */
export function particleField(THREE, { seed, inner, outer, color, belt = false, fraction = 1, gap = false }) {
    const maxCount = Math.floor(densities.ultra[belt ? 0 : 1] * fraction);
    const data = new Float32Array(maxCount * 4);
    const random = generator(seed);
    for (let index = 0; index < maxCount; index++) {
        let band = random();
        if (gap && band > 0.53 && band < 0.65 && random() > 0.08) {
            band = random() < 0.6 ? random() * 0.53 : 0.65 + random() * 0.35;
        }
        // Avoid the strongest main-belt resonances in this illustrative distribution.
        if (belt) {
            const au = 2.08 + band * 1.36;
            if ([2.5, 2.82, 2.96].some(resonance => Math.abs(resonance - au) < 0.036)) band = (band + 0.096) % 1;
        }
        const offset = index * 4;
        data[offset] = inner + (outer - inner) * band;
        data[offset + 1] = random() * TAU;
        data[offset + 2] = (random() + random() - 1) * (belt ? 135 : (outer - inner) * 0.047);
        data[offset + 3] = random();
    }
    const geometry = new THREE.BufferGeometry();
    // The GPU calculates actual positions, so provide explicit bounds.
    geometry.setAttribute('position', new THREE.BufferAttribute(data, 4));
    geometry.setAttribute('orbitData', geometry.getAttribute('position'));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outer + (belt ? 145 : 1));
    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 }, uScale: { value: 1 },
            uBelt: { value: Number(belt) }, uColor: { value: new THREE.Color(color) },
        },
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    return {
        points,
        tune(tier, pixelRatio) {
            const count = Math.floor(densities[tier][belt ? 0 : 1] * fraction);
            geometry.setDrawRange(0, count);
            material.uniforms.uScale.value = pixelRatio;
            return count;
        },
        tick(time) { material.uniforms.uTime.value = time; },
    };
}
