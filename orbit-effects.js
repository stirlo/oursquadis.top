/** Identify the fine ring bands in radial coordinates so they hold up on close flybys. */
export function ringMaterial(THREE, inner, outer, color, opacity) {
  return new THREE.ShaderMaterial({
    uniforms: {
      rim: { value: new THREE.Color(color) },
      limits: { value: new THREE.Vector2(inner, outer) },
      opacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 local;
      void main() {
        local = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 rim;
      uniform vec2 limits;
      uniform float opacity;
      varying vec2 local;
      void main() {
        float radius = (length(local) - limits.x) / (limits.y - limits.x);
        float gap = 1.0 - 0.88 * smoothstep(0.54, 0.58, radius) * (1.0 - smoothstep(0.62, 0.68, radius));
        float bands = 0.72 + 0.16 * sin(radius * 60.0) + 0.11 * sin(radius * 137.0);
        float edge = smoothstep(0.0, 0.05, radius) * (1.0 - smoothstep(0.93, 1.0, radius));
        gl_FragColor = vec4(rim * (0.65 + 0.35 * bands), gap * bands * edge * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
}

/** Add the existing atmosphere concept as a thin rim around the retained texture. */
export function atmosphere(THREE, radius, color, strength) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(color) }, strength: { value: strength } },
    vertexShader: `
      varying vec3 normalView;
      varying vec3 direction;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.0);
        normalView = normalMatrix * normal;
        direction = -point.xyz;
        gl_Position = projectionMatrix * point;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength;
      varying vec3 normalView;
      varying vec3 direction;
      void main() {
        float edge = 1.0 - abs(dot(normalize(normalView), normalize(direction)));
        gl_FragColor = vec4(tint, pow(edge, 2.5) * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
}
