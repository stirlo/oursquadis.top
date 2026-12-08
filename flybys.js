const ORDER = ['Earth', 'Moon', 'Mars', 'Asteroid belt', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Sun', 'Mercury', 'Venus', 'Halley'];
export const PASS_SECONDS = 36;
export const TRANSFER_SECONDS = 4;
const rates = [0.01, 0.1, 0.25, 1, 2];

const nearDistances = {
    Sun: 1.44, Earth: 1.17, Moon: 1.15, Mars: 1.16, Mercury: 1.16,
    Venus: 1.38, Jupiter: 1.47, Saturn: 1.66, Uranus: 1.55, Neptune: 1.53,
    'Asteroid belt': 1.48, Halley: 1.56,
};

/** Lay out approach, a long pass along the limb, and departure. */
export function passApproach(progress) {
    const edge = Math.min(1, Math.min(progress, 1 - progress) / 0.29);
    return edge * edge * (3 - 2 * edge);
}

/** Keep approaches in local body coordinates and transfers well above the orbital plane. */
export function createFlybys(THREE, camera, targets, select, label, onBody) {
    const center = new THREE.Vector3();
    const towardSun = new THREE.Vector3();
    const across = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const line = new THREE.Vector3();
    const angleUp = new THREE.Vector3(0, 1, 0);
    const viewUp = new THREE.Vector3();
    const look = new THREE.Vector3();
    const departure = new THREE.Vector3();
    const arrival = new THREE.Vector3();
    const firstLook = new THREE.Vector3();
    const nextLook = new THREE.Vector3();
    const route = ORDER.filter(name => targets.has(name));
    let index = 0;
    let name = route[index];
    let elapsed = 0;
    let transfer = null;
    let touring = true;
    let reverse = false;
    let rate = 1;

    function sample(target, progress, reduced, position, aim) {
        const body = targets.get(target);
        const approach = passApproach(progress);
        const distance = THREE.MathUtils.lerp(4.65, nearDistances[target] ?? 1.22, approach) * body.radius;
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
        position.copy(center).addScaledVector(line, distance).addScaledVector(angleUp, distance * 0.16);
        const horizon = body.radius * THREE.MathUtils.smoothstep(approach, 0.58, 1) * (reduced ? 0.65 : 1.12);
        aim.copy(center).addScaledVector(tangent, horizon);
        return approach;
    }

    function status(body, stage, text) {
        if (label.textContent !== text) label.textContent = text;
        label.dataset.flyby = body;
        label.dataset.stage = stage;
    }

    function update(dt, reduced) {
        if (transfer !== null) {
            transfer += dt;
            const next = route[(index + 1) % route.length];
            if (transfer >= TRANSFER_SECONDS) {
                transfer = null;
                index = (index + 1) % route.length;
                name = next;
                onBody(name);
            } else {
                const t = transfer / TRANSFER_SECONDS;
                const ease = THREE.MathUtils.smoothstep(t, 0, 1);
                sample(name, 1, reduced, departure, firstLook);
                sample(next, 0, reduced, arrival, nextLook);
                const clearance = Math.min(2400, departure.distanceTo(arrival) * 0.32);
                camera.position.lerpVectors(departure, arrival, ease)
                    .addScaledVector(angleUp, Math.sin(Math.PI * ease) * clearance);
                look.lerpVectors(firstLook, nextLook, ease);
                camera.up.copy(angleUp);
                camera.lookAt(look);
                status(next, 'Transfer', 'Transfer / ' + next);
                return;
            }
        } else {
            elapsed += dt * rate * (reduced ? 0.72 : 1);
            if (elapsed >= PASS_SECONDS) {
                elapsed = 0;
                if (touring) {
                    transfer = 0;
                    update(0, reduced);
                    return;
                }
                reverse = !reverse;
            }
        }

        const journey = elapsed / PASS_SECONDS;
        const progress = reverse ? 1 - journey : journey;
        const approach = sample(name, progress, reduced, camera.position, look);
        viewUp.copy(angleUp).addScaledVector(tangent, reduced ? 0 : 0.11 * Math.sin(progress * Math.PI * 2));
        camera.up.copy(viewUp.normalize());
        camera.lookAt(look);
        const stage = approach > 0.78 ? 'Close pass' : journey < 0.5 ? 'Approach' : 'Departure';
        status(name, stage, name + ' / ' + stage);
    }

    return {
        get sceneRate() { return transfer === null ? rate : 1; },
        setRate(value) { if (rates.includes(value)) rate = value; },
        begin(choice = 'tour', reduced = false) {
            touring = !targets.has(choice);
            index = 0;
            name = touring ? route[0] : choice;
            select.value = touring ? 'tour' : name;
            elapsed = 0;
            transfer = null;
            reverse = false;
            onBody(name);
            update(0, reduced);
        },
        closeUp(reduced) {
            if (transfer !== null) return;
            elapsed = PASS_SECONDS * 0.32;
            update(0, reduced);
        },
        stop() {
            delete label.dataset.flyby;
            delete label.dataset.stage;
            onBody(null);
        },
        update,
    };
}
