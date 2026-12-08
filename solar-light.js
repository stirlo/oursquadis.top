/** Draw a soft, depth-tested corona in the ordinary WebGL2 scene. */
export function solarCorona(THREE, radius, clock) {
    const material = new THREE.ShaderMaterial({
        uniforms: { uTime: clock },
        vertexShader: `
            varying vec2 vDisk;
            void main() {
                vDisk = (uv - 0.5) * 6.0;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            varying vec2 vDisk;
            uniform float uTime;
            void main() {
                float r = length(vDisk);
                if (r > 2.9 || r < 0.94) discard;
                float bearing = atan(vDisk.y, vDisk.x);
                float plume = pow(0.5 + 0.5 * sin(bearing * 8.0 + sin(bearing * 5.0 + uTime * 0.17)), 3.0);
                float edge = smoothstep(0.94, 1.04, r);
                float rim = exp(-abs(r - 1.012) * 13.0) * 0.29;
                float haze = exp(-max(r - 1.0, 0.0) * (4.4 - plume * 1.25)) * (0.1 + 0.075 * plume);
                float tail = 1.0 - smoothstep(2.2, 2.85, r);
                vec3 color = mix(vec3(1.0, 0.62, 0.21), vec3(0.65, 0.30, 0.49), smoothstep(1.08, 2.35, r));
                gl_FragColor = vec4(color, (rim + haze) * edge * tail);
                #include <colorspace_fragment>
            }
        `,
        depthWrite: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(radius * 6, radius * 6), material);
}

/** Add low-frequency colored dust behind the retained Milky Way. */
export function tintSky(material) {
    material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            #ifdef USE_MAP
                float u = vMapUv.x * 6.2831853, v = vMapUv.y;
                float wavering = sin(u * 3.0 + v * 12.0 + sin(v * 9.0 - u * 7.0) * 1.2);
                float band = exp(-abs(v - 0.5 - wavering * 0.13) * 7.7);
                float dust = smoothstep(0.05, 0.9, sin(u * 4.0 + v * 19.0 + wavering * 2.3)) * band;
                vec3 tint = mix(vec3(0.028, 0.042, 0.132), vec3(0.100, 0.032, 0.093), 0.5 + 0.5 * wavering);
                diffuseColor.rgb = diffuseColor.rgb * vec3(0.73, 0.76, 0.84) + tint * dust * 0.47;
            #endif
        `);
    };
    material.customProgramCacheKey = () => 'tinted-milkyway-1';
    return material;
}
