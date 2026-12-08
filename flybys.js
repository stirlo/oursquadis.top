const ORDER = ['Earth', 'Moon', 'Mars', 'Asteroid belt', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Sun', 'Mercury', 'Venus', 'Halley'];
const PASS_SECONDS = 12;

const nearDistances = {
    Sun: 1.44, Earth: 1.17, Moon: 1.15, Mars: 1.16, Mercury: 1.16,
    Venus: 1.38, Jupiter: 1.47, Saturn: 1.66, Uranus: 1.55, Neptune: 1.53,
    'Asteroid belt': 1.48, Halley: 1.56,
};

/** Fly in the target's local frame so even fast-moving moons stay in view. */
export function createFlybys(THREE, camera, targets, select, label, onBody) {
    const center = new THREE.Vector3();
    const towardSun = new THREE.Vector3();
    const across = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const line = new THREE.Vector3();
    const angleUp = new THREE.Vector3(0, 1, 0);
    const viewUp = new THREE.Vector3();
    const look = new THREE.Vector3();
    const route = ORDER.filter(name => targets.has(name));
    let name = route[0];
    let elapsed = 0;
    let touring = true;

    /** Build a short path that banks along the limb during closest approach. */
    function update(dt, reduced) {
        elapsed += dt * (reduced ? 0.52 : 1);
        if (elapsed >= PASS_SECONDS) {
            elapsed %= PASS_SECONDS;
            if (touring) {
                name = route[(route.indexOf(name) + 1) % route.length];
                onBody(name);
            }
        }
        const body = targets.get(name);
        const progress = elapsed / PASS_SECONDS;
        const approach = Math.pow(Math.sin(progress * Math.PI), 1.55);
        const distance = THREE.MathUtils.lerp(4.65, nearDistances[name] ?? 1.22, approach) * body.radius;
        body.mesh.getWorldPosition(center);
        towardSun.copy(center).negate();
        if (towardSun.lengthSq() < 0.01) towardSun.set(0.85, 0, 0.52);
        towardSun.y = 0;
        if (towardSun.lengthSq() < 0.001) towardSun.set(1, 0, 0);
        towardSun.normalize();
        across.crossVectors(towardSun, angleUp).normalize();
        const theta = THREE.MathUtils.lerp(-0.85, 0.87, progress);
        line.copy(towardSun).multiplyScalar(Math.cos(theta)).addScaledVector(across, Math.sin(theta));
        tangent.crossVectors(line, angleUp).normalize();
        camera.position.copy(center).addScaledVector(line, distance).addScaledVector(angleUp, distance * 0.16);
        const horizon = body.radius * THREE.MathUtils.smoothstep(approach, 0.58, 1) * (reduced ? 0.65 : 1.12);
        look.copy(center).addScaledVector(tangent, horizon);
        viewUp.copy(angleUp).addScaledVector(tangent, reduced ? 0 : 0.14 * Math.sin(progress * Math.PI * 2));
        camera.up.copy(viewUp.normalize());
        camera.lookAt(look);
        const stage = approach > 0.77 ? 'Close pass' : progress < 0.52 ? 'Approach' : 'Departure';
        const text = name + ' / ' + stage;
        if (label.textContent !== text) label.textContent = text;
        label.dataset.flyby = name;
        label.dataset.stage = stage;
    }

    return {
        begin(choice = 'tour') {
            touring = !targets.has(choice);
            name = touring ? route[0] : choice;
            select.value = touring ? 'tour' : name;
            elapsed = 0;
            onBody(name);
            update(0, false);
        },
        stop() {
            delete label.dataset.flyby;
            delete label.dataset.stage;
            onBody(null);
        },
        update,
    };
}
