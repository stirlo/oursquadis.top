const palettes = {
    Sun: [4, 0xdf451a, 0xffdc74], Mercury: [1, 0x49434b, 0xcab4a4],
    Venus: [2, 0xbc7947, 0xffe6b5], Earth: [3, 0x2b6d84, 0xdcecea],
    Moon: [1, 0x39343d, 0xd4c7ad], Mars: [1, 0x6b322b, 0xdb9460],
    Jupiter: [2, 0xb07560, 0xffe2bb], Saturn: [2, 0xb18456, 0xf9df9f],
    Uranus: [2, 0x467e7c, 0xb1ebe3], Neptune: [2, 0x273970, 0x87aff2],
};

const noise = `
    float surfaceHash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.13, 0.27, 0.37)) * 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float surfaceNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
            mix(mix(surfaceHash(i),surfaceHash(i+vec3(1,0,0)),f.x),mix(surfaceHash(i+vec3(0,1,0)),surfaceHash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(surfaceHash(i+vec3(0,0,1)),surfaceHash(i+vec3(1,0,1)),f.x),mix(surfaceHash(i+vec3(0,1,1)),surfaceHash(i+vec3(1,1,1)),f.x),f.y),f.z);
    }
    float terrainHeight(vec3 p) {
        float continents = surfaceNoise(p * 4.1 + 3.1);
        float ridge = 1.0 - abs(2.0 * surfaceNoise(p * 14.6 + 13.2 + continents * 1.8) - 1.0);
        float grit = surfaceNoise(p * 40.0 + 8.2);
        return continents * 0.54 + ridge * ridge * 0.34 + grit * 0.12;
    }
    float impactCrater(vec3 p) {
        vec3 gp = p * 12.0;
        vec3 cell = floor(gp);
        vec3 center = vec3(surfaceHash(cell + 1.7), surfaceHash(cell + 8.4), surfaceHash(cell + 15.3));
        float d = distance(fract(gp), 0.5 + (center - 0.5) * 0.22);
        float radius = 0.15 + 0.08 * center.x;
        return (1.0 - smoothstep(radius - 0.10, radius, d)) * -0.18
            + exp(-pow(max(0.0, abs(d-radius) * 28.0), 2.0)) * 0.27;
    }
`;

const surfaceColor = `
    float relief = 0.5;
    if (uApproach > 0.015 || uStyle == 2.0 || uStyle == 4.0) {
        vec3 surface = normalize(vLocalTerrain);
        float contour = terrainHeight(surface + uSeed * 0.07);
        vec3 generated = diffuseColor.rgb;
        if (uStyle == 1.0) {
            relief = contour + impactCrater(surface + uSeed * 0.03);
            float fine = surfaceNoise(surface * 113.0 + uSeed * 2.3);
            float strata = sin(relief * 76.0 + fine * 2.8);
            float exposed = smoothstep(0.2, 0.77, relief + fine * 0.16);
            generated = mix(uLow, uHigh, exposed) * (0.88 + 0.12 * strata + 0.13 * fine);
        } else if (uStyle == 3.0) {
            relief = contour;
            float land = smoothstep(0.075, 0.27, diffuseColor.g - diffuseColor.b * 0.56);
            float cloud = smoothstep(0.55, 0.81, surfaceNoise(surface * 10.0 + vec3(uWorldTime * 0.028, 1.7, 3.5))
                * 0.74 + surfaceNoise(surface * 47.0) * 0.26);
            vec3 terrain = diffuseColor.rgb * (0.69 + 0.62 * relief)
                + mix(uLow * 0.13, uHigh * 0.12, land) * (0.42 + 0.58 * relief);
            generated = mix(terrain, uHigh * 0.83, cloud * 0.67);
        } else if (uStyle == 2.0) {
            float longitude = atan(surface.z, surface.x);
            float wind = sin(surface.y * 13.0) * 0.018 * uWorldTime + longitude;
            vec3 shear = vec3(cos(wind), surface.y * 3.0, sin(wind));
            float eddies = surfaceNoise(shear * 5.1 + uSeed) * 0.8 + surfaceNoise(shear * 16.0) * 0.2;
            float vortices = sin(longitude * 9.0 + surface.y * 48.0 + eddies * 9.0);
            float band = sin(surface.y * (27.0 + uSeed * 1.2) + eddies * 6.0 + vortices * 0.14);
            generated = mix(uLow, uHigh, smoothstep(-0.81, 0.9, band)) * (0.71 + 0.35 * eddies);
            generated = mix(diffuseColor.rgb, generated, 0.64);
        } else {
            float granules = surfaceNoise(surface * 57.0 + vec3(0, uWorldTime * 0.15, 0));
            float flow = surfaceNoise(surface * 15.0 + vec3(uWorldTime * 0.052, 0, 5.0));
            float lanes = smoothstep(0.4, 0.73, flow * 0.6 + granules * 0.4);
            generated = mix(uLow * 0.7, uHigh * 1.09, lanes) * (0.69 + granules * 0.38);
        }
        float coverage = uStyle == 4.0 ? 0.23 + 0.65 * uApproach :
            uStyle == 2.0 ? 0.10 + 0.76 * uApproach : uApproach * 0.9;
        diffuseColor.rgb = mix(diffuseColor.rgb, generated, coverage);
    }
`;

/** Blend opt-in procedural terrain and gas flow over the retained planetary maps. */
export function landscape(THREE, material, name, radius, seed, worldClock) {
    const [kind, low, high] = palettes[name] ?? palettes.Moon;
    const uniforms = {
        uApproach: { value: 0 }, uRadius: { value: radius }, uSeed: { value: seed },
        uWorldTime: worldClock, uStyle: { value: kind },
        uLow: { value: new THREE.Color(low) }, uHigh: { value: new THREE.Color(high) },
    };
    const common = 'varying vec3 vLocalTerrain; uniform float uApproach, uRadius, uSeed, uWorldTime, uStyle;\n';
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = common + noise + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            vLocalTerrain = normalize(position);
            if (uApproach > 0.04 && (uStyle == 1.0 || uStyle == 3.0)) {
                float altitude = terrainHeight(vLocalTerrain + uSeed * 0.07);
                if (uStyle == 1.0) altitude += impactCrater(vLocalTerrain + uSeed * 0.03);
                transformed += vLocalTerrain * (altitude - 0.38) * length(position) * 0.083 * uApproach;
            }
        `);
        shader.fragmentShader = common + 'uniform vec3 uLow, uHigh;\n' + noise +
            shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + surfaceColor);
        if (material.isMeshPhongMaterial) {
            shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
                #include <normal_fragment_maps>
                if (uApproach > 0.03 && (uStyle == 1.0 || uStyle == 3.0)) {
                    vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
                    vec3 rx = cross(dy, normal), ry = cross(normal, dx);
                    float det = dot(dx, rx);
                    vec3 gradient = sign(det) * (dFdx(relief) * rx + dFdy(relief) * ry);
                    normal = normalize(normal - gradient * min(3800.0, uRadius * 0.042 * uApproach / max(0.000013, abs(det))));
                }
            `);
        }
    };
    material.customProgramCacheKey = () => 'solar-landscapes-1';
    return { material, setApproach(value) { uniforms.uApproach.value = value; } };
}
