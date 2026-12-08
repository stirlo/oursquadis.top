import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { atmosphere, ringMaterial } from './orbit-effects.js';
import { eccentricAnomaly, elements, HALLEY_START, HALLEY_END, HALLEY_YEARS, TAU, YEAR_DAYS } from './orbits.js';
import { createQuality, reducedMotion } from './quality.js';
import { particleField } from './particles.js';
import { landscape } from './landscapes.js';
import { createFlybys } from './flybys.js?v=slow-tour-1';
import { createSoundtrack } from './soundtrack.js';
import { solarCorona, tintSky } from './solar-light.js';

// ── Loading progress helper ──────────────────────────────────
let loadProgress = 0;
const bar = document.getElementById('loading-bar');
function setProgress(p) {
    loadProgress = Math.max(loadProgress, p);
    bar.style.width = loadProgress + '%';
}

// ── Scene setup ──────────────────────────────────────────────
const scene = new THREE.Scene();
const orbitGuides = new THREE.Group();
scene.add(orbitGuides);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100000);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
const particleFields = [];
let currentTier = 'high';
let currentScale = 1;
const worlds = new Map();
const worldClock = { value: 0 };
function tuneFields() {
    const ratio = Math.min(devicePixelRatio, 2) * currentScale;
    renderer.setPixelRatio(ratio);
    renderer.domElement.dataset.particles = String(particleFields.reduce((total, field) => total + field.tune(currentTier, ratio), 0));
}
const quality = createQuality((tier, scale) => {
    renderer.domElement.dataset.quality = tier;
    currentTier = tier;
    currentScale = scale;
    tuneFields();
});
document.addEventListener('pointerdown', () => quality.interact());
document.addEventListener('pointermove', () => quality.interact());
document.addEventListener('keydown', () => quality.interact());

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 5;
controls.maxDistance = 8000;

camera.position.set(0, 300, 700);
camera.lookAt(0, 0, 0);

setProgress(10);

// ── Texture loader ────────────────────────────────────────────
const tl = new THREE.TextureLoader();
let texLoaded = 0;
const textureAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
const TEX_TOTAL = 11; // sun + 8 planets + moon + milkyway

function tex(url) {
    return new Promise(resolve => {
        tl.load(url,
            texture => {
                texture.colorSpace = THREE.SRGBColorSpace;
                texture.anisotropy = textureAnisotropy;
                texLoaded++;
                setProgress(10 + (texLoaded / TEX_TOTAL) * 70);
                resolve(texture);
            },
            undefined,
            () => { texLoaded++; setProgress(10 + (texLoaded / TEX_TOTAL) * 70); resolve(null); }
        );
    });
}

// ── Load all textures in parallel ─────────────────────────────
const [
    sunTex, mercTex, venusTex, earthTex, marsTex,
    jupTex, satTex, uraTex, nepTex, moonTex, milkyTex
] = await Promise.all([
    tex('2k_sun.jpg'), tex('2k_mercury.jpg'), tex('2k_venus_surface.jpg'),
    tex('2k_earth_daymap.jpg'), tex('2k_mars.jpg'), tex('2k_jupiter.jpg'),
    tex('2k_saturn.jpg'), tex('2k_uranus.jpg'), tex('2k_neptune.jpg'),
    tex('2k_moon.jpg'), tex('milkyway.jpg')
]);

setProgress(80);

// ── Milky Way ─────────────────────────────────────────────────
if (milkyTex) {
    const bg = new THREE.Mesh(
        new THREE.SphereGeometry(50000, 64, 64),
        tintSky(new THREE.MeshBasicMaterial({ map: milkyTex, side: THREE.BackSide, depthWrite: false }))
    );
    scene.add(bg);
}

// ── Lighting ──────────────────────────────────────────────────
scene.add(new THREE.HemisphereLight(0xc6d4ff, 0x57617d, 0.38));
// Compressed orbit distances are display units. Keep solar illumination readable across them.
const sunLight = new THREE.PointLight(0xfff8ed, 2.35, 0, 0);
scene.add(sunLight);

// ── Sun ───────────────────────────────────────────────────────
const SUN_R = 100;
const sunMat = new THREE.MeshBasicMaterial({ map: sunTex || undefined, color: sunTex ? 0xffffff : 0xffcc00 });
const sunSurface = landscape(THREE, sunMat, 'Sun', SUN_R, 8, worldClock);
const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 64, 64), sunMat);
worlds.set('Sun', { mesh: sun, radius: SUN_R, surface: sunSurface });
scene.add(sun);
const corona = solarCorona(THREE, SUN_R, worldClock);
scene.add(corona);
let drawSolarHDR;
void import('./solar-hdr.js').then(({ createSolarHDR }) => createSolarHDR(THREE, camera, sun, SUN_R))
    .then(draw => { drawSolarHDR = draw; }).catch(() => {});
const soundtrack = createSoundtrack(document.querySelector('#btn-sound'));

// ── Planet data ───────────────────────────────────────────────
// [name, texture, radiusRatio vs Sun, semi-major axis AU, inclination°, hasRings]
const DIST = 28; // AU → scene units multiplier
const belt = particleField(THREE, {
    seed: 45991, inner: SUN_R + 2.08 * DIST * 10, outer: SUN_R + 3.44 * DIST * 10,
    color: 0xbfae97, belt: true,
});
scene.add(belt.points);
particleFields.push(belt);

/** Build irregular nearby silhouettes that give the belt pass a sense of speed. */
const beltLandmark = new THREE.Group();
const nearbyRocks = [];
for (let i = 0; i < 12; i++) {
    const radius = i === 0 ? 4.2 : 0.7 + (i % 5) * 0.53;
    const geometry = new THREE.IcosahedronGeometry(radius, i === 0 ? 3 : 1);
    const position = geometry.attributes.position;
    for (let vertex = 0; vertex < position.count; vertex++) {
        const x = position.getX(vertex), y = position.getY(vertex), z = position.getZ(vertex);
        const warp = 0.87 + 0.16 * Math.sin(x * 3.1 + y * 2.7 + z * 9.1 + i)
            + 0.17 * Math.cos(x * 5.1 - z * 6.3);
        position.setXYZ(vertex, x * warp, y * warp * 0.82, z * warp);
    }
    geometry.computeVertexNormals();
    const material = new THREE.MeshPhongMaterial({ color: 0xaf9279, shininess: 4, flatShading: i !== 0 });
    const rock = new THREE.Mesh(geometry, material);
    if (i) rock.position.set(Math.sin(i * 2.3) * (12 + i * 3.6), (i % 4 - 2) * 5.8, Math.cos(i * 2.3) * (12 + i * 2.1));
    else {
        rock.userData.name = 'Asteroid belt';
        worlds.set('Asteroid belt', { mesh: rock, radius, surface: landscape(THREE, material, 'Moon', radius, 14, worldClock), rugged: true });
    }
    beltLandmark.add(rock);
    nearbyRocks.push(rock);
}
beltLandmark.visible = false;
scene.add(beltLandmark);
const PLANETS = [
    ['Mercury', mercTex,  0.0035, 0.387, 7.0,  false],
    ['Venus',   venusTex, 0.0087, 0.723, 3.4,  false],
    ['Earth',   earthTex, 0.0091, 1.000, 0.0,  false],
    ['Mars',    marsTex,  0.0048, 1.524, 1.9,  false],
    ['Jupiter', jupTex,   0.1027, 5.203, 1.3,  false],
    ['Saturn',  satTex,   0.0866, 9.537, 2.5,  true ],
    ['Uranus',  uraTex,   0.0368,19.191, 0.8,  false],
    ['Neptune', nepTex,   0.0357,30.069, 1.8,  false],
];

// Minimum visual radius so inner planets are actually visible
const MIN_R = 3;

function orbitLine(radius, incline, eccentricity = 0, color = 0x336080, opacity = 0.45) {
    const pts = [];
    for (let i = 0; i <= 256; i++) {
        const a = (i / 256) * Math.PI * 2;
        pts.push(new THREE.Vector3(
            (Math.cos(a) - eccentricity) * radius, 0, Math.sin(a) * radius * Math.sqrt(1 - eccentricity ** 2),
        ));
    }
    const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity })
    );
    line.rotation.x = incline * Math.PI / 180;
    return line;
}

const bodies = [];
const meshes = []; // for raycasting

// ── Halley's Comet ───────────────────────────────────────────
const HALLEY_ECCENTRICITY = 0.96658;
const HALLEY_SEMI_MAJOR_AU = 17.834;
const HALLEY_INCLINATION = THREE.MathUtils.degToRad(162.26);
const HALLEY_ORBIT_SECONDS = 90;
const AU_SCALE = DIST * 10;
let halleyMeanAnomaly = -0.72;
let halleyDistanceAU = 0;

const comet = new THREE.Group();
const nucleus = new THREE.Mesh(
    new THREE.IcosahedronGeometry(5.5, 2),
    new THREE.MeshPhongMaterial({ color: 0xced8dc, emissive: 0x20333b, shininess: 4 })
);
nucleus.userData.name = "Halley's Comet";
comet.add(nucleus);
meshes.push(nucleus);
worlds.set('Halley', { mesh: nucleus, radius: 5.5,
    surface: landscape(THREE, nucleus.material, 'Moon', 4.4, 83, worldClock), rugged: true });

const coma = new THREE.Mesh(
    new THREE.SphereGeometry(13, 24, 24),
    new THREE.MeshBasicMaterial({
        color: 0x9aefff,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    })
);
comet.add(coma);

const cometTail = new THREE.Mesh(
    new THREE.ConeGeometry(7, 1, 24, 1, true),
    new THREE.MeshBasicMaterial({
        color: 0x78dfff,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
);
comet.add(cometTail);
scene.add(comet);

const halleyOrbitPoints = [];
for (let i = 0; i <= 360; i++) {
    const eccentricAnomaly = (i / 360) * Math.PI * 2;
    const x = HALLEY_SEMI_MAJOR_AU * AU_SCALE * (Math.cos(eccentricAnomaly) - HALLEY_ECCENTRICITY);
    const planeZ = HALLEY_SEMI_MAJOR_AU * AU_SCALE * Math.sqrt(1 - HALLEY_ECCENTRICITY ** 2) * Math.sin(eccentricAnomaly);
    halleyOrbitPoints.push(new THREE.Vector3(
        x,
        -planeZ * Math.sin(HALLEY_INCLINATION),
        planeZ * Math.cos(HALLEY_INCLINATION)
    ));
}
orbitGuides.add(new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(halleyOrbitPoints),
    new THREE.LineBasicMaterial({ color: 0x63dff2, transparent: true, opacity: 0.34 })
));

const cometVelocity = new THREE.Vector3(1, 0, 0);
const tailAxis = new THREE.Vector3(0, -1, 0);
const awayFromSun = new THREE.Vector3();
const cometAhead = new THREE.Vector3();

/** Solve Kepler's equation so Halley accelerates naturally through perihelion. */
function halleyPosition(meanAnomaly, target, measure = true) {
    const angle = eccentricAnomaly(meanAnomaly, HALLEY_ECCENTRICITY);
    const x = HALLEY_SEMI_MAJOR_AU * AU_SCALE * (Math.cos(angle) - HALLEY_ECCENTRICITY);
    const planeZ = HALLEY_SEMI_MAJOR_AU * AU_SCALE * Math.sqrt(1 - HALLEY_ECCENTRICITY ** 2) * Math.sin(angle);
    if (measure) halleyDistanceAU = Math.hypot(x, planeZ) / AU_SCALE;
    return target.set(
        x,
        -planeZ * Math.sin(HALLEY_INCLINATION),
        planeZ * Math.cos(HALLEY_INCLINATION)
    );
}

/** Advance the nucleus and keep its illuminated tail pointed away from the Sun. */
function updateHalley(dt, forcedMean) {
    halleyMeanAnomaly = forcedMean ?? (halleyMeanAnomaly + TAU * dt / HALLEY_ORBIT_SECONDS) % TAU;
    halleyPosition(halleyMeanAnomaly, comet.position);
    halleyPosition(halleyMeanAnomaly + 0.0001, cometAhead, false);
    cometVelocity.subVectors(cometAhead, comet.position);
    if (cometVelocity.lengthSq() > 0.0001) cometVelocity.normalize();

    awayFromSun.copy(comet.position).normalize();
    const tailLength = THREE.MathUtils.clamp(270 / Math.sqrt(Math.max(halleyDistanceAU, 0.58)), 48, 350);
    cometTail.scale.set(1, tailLength, 1);
    cometTail.position.copy(awayFromSun).multiplyScalar(tailLength * 0.5);
    cometTail.quaternion.setFromUnitVectors(tailAxis, awayFromSun);
    coma.material.opacity = THREE.MathUtils.clamp(0.42 / Math.sqrt(Math.max(halleyDistanceAU, 0.58)), 0.08, 0.42);
}

halleyPosition(halleyMeanAnomaly, comet.position);

const air = { Venus: 0xffa753, Earth: 0x60a9ff, Mars: 0xff8662, Jupiter: 0xeeb891, Saturn: 0xe4ccad, Uranus: 0x85dfde, Neptune: 0x6e8af0 };
const ringsByPlanet = { Jupiter: [1.38, 1.8, 0xa88b5d, 0.28], Saturn: [1.32, 2.38, 0xe5c991, 0.9], Uranus: [1.48, 2.05, 0x93a9ae, 0.44], Neptune: [1.45, 1.84, 0x6f7798, 0.3] };

PLANETS.forEach(([name, texture, ratio, au, inclination], planetIndex) => {
    const radius = Math.max(SUN_R * ratio * 0.6, MIN_R);
    const distance = SUN_R + au * DIST * 10;
    const [tilt, day, eccentricity, satellites = []] = elements[name];
    const orbit = new THREE.Group();
    const center = new THREE.Group();
    const axis = new THREE.Group();
    orbit.rotation.x = THREE.MathUtils.degToRad(inclination);
    axis.rotation.z = THREE.MathUtils.degToRad(tilt);
    orbitGuides.add(orbitLine(distance, inclination, eccentricity));
    scene.add(orbit);
    orbit.add(center);
    center.add(axis);

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 36), new THREE.MeshPhongMaterial({
        map: texture || undefined, color: texture ? 0xffffff : 0x888888, shininess: 12,
    }));
    mesh.userData.name = name;
    worlds.set(name, { mesh, radius, surface: landscape(THREE, mesh.material, name, radius, planetIndex + 1, worldClock) });
    axis.add(mesh);
    meshes.push(mesh);
    if (air[name]) axis.add(atmosphere(THREE, radius * 1.055, air[name], 0.52));

    if (ringsByPlanet[name]) {
        const [innerRatio, outerRatio, color, opacity] = ringsByPlanet[name];
        const inner = radius * innerRatio;
        const outer = radius * outerRatio;
        const rings = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128), ringMaterial(THREE, inner, outer, color, opacity));
        rings.rotation.x = -Math.PI / 2;
        axis.add(rings);
        const particles = particleField(THREE, { seed: 311 + planetIndex * 145, inner, outer, color,
            fraction: name === 'Saturn' ? 1 : 0.065, gap: name === 'Saturn' });
        axis.add(particles.points);
        particleFields.push(particles);
    }

    const moons = satellites.map(([moonName, moonRatio, radiusScale, period, color], moonIndex) => {
        const moon = new THREE.Mesh(new THREE.SphereGeometry(Math.max(radius * moonRatio, 0.18), 20, 14), new THREE.MeshPhongMaterial({
            color, emissive: color, emissiveIntensity: 0.12, map: moonName === 'Moon' ? moonTex || undefined : undefined,
        }));
        moon.userData.name = moonName;
        if (moonName === 'Moon') {
            worlds.set(moonName, { mesh: moon, radius: Math.max(radius * moonRatio, 0.18),
                surface: landscape(THREE, moon.material, moonName, radius * moonRatio, 28, worldClock) });
        }
        const orbitRadius = radius * radiusScale;
        const trace = orbitLine(orbitRadius, 0, 0, color, 0);
        trace.visible = false;
        center.add(moon, trace);
        meshes.push(moon);
        return { moon, trace, period, orbitRadius, phase: moonIndex * 1.8 };
    });
    bodies.push({ mesh, center, distance, eccentricity, period: au ** 1.5, day, phase: planetIndex * 2.17, moons });
});

tuneFields();
setProgress(95);

// ── Tooltip ───────────────────────────────────────────────────
const tooltip = document.getElementById('tooltip');
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2(-99, -99);

renderer.domElement.addEventListener('mousemove', e => {
    mouse.x =  (e.clientX / innerWidth)  * 2 - 1;
    mouse.y = -(e.clientY / innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(meshes);
    if (hits.length) {
        tooltip.style.opacity = '1';
        tooltip.style.left = (e.clientX + 14) + 'px';
        tooltip.style.top  = (e.clientY - 10) + 'px';
        tooltip.textContent = hits[0].object.userData.name || '';
    } else {
        tooltip.style.opacity = '0';
    }
});

// ── Speed control ─────────────────────────────────────────────
let speedMult = 1;
let speedTarget = 1;
let years = 0;
let timelapse = null;
let frame;
const yearLabel = document.querySelector('#year');
const timeButton = document.querySelector('#btn-time');
const speedButton = document.querySelector('#btn-speed');
timeButton.addEventListener('click', () => {
    if (timelapse) {
        endTimelapse();
    } else {
        timelapse = { progress: 0 };
        years = 0;
        timeButton.setAttribute('aria-pressed', 'true');
        yearLabel.hidden = false;
        yearLabel.textContent = '1986';
    }
});
function endTimelapse() {
    timelapse = null;
    timeButton.setAttribute('aria-pressed', 'false');
}
const speeds = [1, 5, 25, 100];
let speedIdx = 0;
speedButton.addEventListener('click', function() {
    endTimelapse();
    yearLabel.hidden = true;
    speedIdx = (speedIdx + 1) % speeds.length;
    speedTarget = speeds[speedIdx];
    this.textContent = `Speed ×${speedTarget}`;
});

// ── Camera presets ────────────────────────────────────────────
const modeLabel = document.getElementById('label');
const rideButton = document.getElementById('btn-ride');
const rideCameraPosition = new THREE.Vector3();
const rideLookTarget = new THREE.Vector3();
const rideSide = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);
let rideMode = false;
let flybyMode = false;
let detailedWorld;
const flybyButton = document.querySelector('#btn-flybys');
const flybyTarget = document.querySelector('#flyby-target');
const flybyOptions = document.querySelector('#flyby-options');
const flybySpeed = document.querySelector('#flyby-speed');
const detailedSphere = new THREE.SphereGeometry(1, 168, 112);
const detailDestinations = ['Sun','Mercury','Venus','Earth','Moon','Mars','Asteroid belt','Jupiter','Saturn','Uranus','Neptune','Halley'];
for (const name of detailDestinations) flybyTarget.add(new Option(name, name));

function showWorld(name) {
    soundtrack.destination(name);
    if (detailedWorld) {
        if (detailedWorld.geometry) {
            detailedWorld.mesh.geometry = detailedWorld.geometry;
            detailedWorld.mesh.scale.setScalar(1);
        }
        detailedWorld.surface.setApproach(0);
    }
    detailedWorld = worlds.get(name);
    beltLandmark.visible = name === 'Asteroid belt';
    if (!detailedWorld || detailedWorld.rugged) return;
    detailedWorld.geometry = detailedWorld.mesh.geometry;
    detailedWorld.mesh.geometry = detailedSphere;
    detailedWorld.mesh.scale.setScalar(detailedWorld.radius);
}
const flybys = createFlybys(THREE, camera, worlds, flybyTarget, modeLabel, showWorld);
function beginFlyby(choice = 'tour') {
    rideMode = false;
    flybyMode = true;
    document.body.classList.add('flyby-active');
    orbitGuides.visible = false;
    controls.enabled = false;
    rideButton.textContent = 'Ride Halley';
    flybyButton.setAttribute('aria-pressed', 'true');
    flybyOptions.hidden = false;
    camera.fov = innerWidth <= 560 ? 73 : 62;
    camera.updateProjectionMatrix();
    setActive('btn-flybys');
    flybys.begin(choice, reducedMotion.matches);
}
flybyButton.addEventListener('click', () => {
    if (flybyMode) {
        document.querySelector('#btn-free').click();
        return;
    }
    beginFlyby();
});
flybyTarget.addEventListener('change', () => beginFlyby(flybyTarget.value));
flybySpeed.addEventListener('change', () => flybys.setRate(Number(flybySpeed.value)));
document.querySelector('#btn-close-up').addEventListener('click', () => flybys.closeUp(reducedMotion.matches));

function setActive(id) {
    ['btn-free','btn-top','btn-side','btn-ride','btn-flybys'].forEach(b =>
        document.getElementById(b).classList.toggle('active', b === id));
}

/** Return camera control to the visitor without changing its current position. */
function leaveRide(activePreset) {
    rideMode = false;
    if (flybyMode) flybys.stop();
    flybyMode = false;
    document.body.classList.remove('flyby-active');
    orbitGuides.visible = true;
    flybyOptions.hidden = true;
    flybyButton.setAttribute('aria-pressed', 'false');
    controls.enabled = true;
    camera.up.copy(worldUp);
    camera.fov = 60;
    camera.updateProjectionMatrix();
    rideButton.textContent = 'Ride Halley';
    modeLabel.textContent = 'Our Solar System';
    setActive(activePreset);
}

/** Follow just behind Halley's velocity vector and look into its path. */
function updateRideCamera(dt, snap = false) {
    rideSide.crossVectors(cometVelocity, worldUp);
    if (rideSide.lengthSq() > 0.0001) rideSide.normalize();
    rideCameraPosition.copy(comet.position)
        .addScaledVector(cometVelocity, -92)
        .addScaledVector(rideSide, 42)
        .addScaledVector(worldUp, 30);
    rideLookTarget.copy(comet.position).addScaledVector(cometVelocity, 230);
    if (snap) camera.position.copy(rideCameraPosition);
    else camera.position.lerp(rideCameraPosition, Math.min(1, dt * 5.5));
    camera.lookAt(rideLookTarget);
    const speed = 29.78 * Math.sqrt(Math.max(0, 2 / Math.max(halleyDistanceAU, 0.01) - 1 / HALLEY_SEMI_MAJOR_AU));
    const label = `Riding Halley's Comet / ${halleyDistanceAU.toFixed(2)} AU / ${speed.toFixed(1)} km/s`;
    if (modeLabel.textContent !== label) modeLabel.textContent = label;
}

document.getElementById('btn-top').addEventListener('click', () => {
    leaveRide('btn-top'); camera.position.set(0, 2200, 0); camera.lookAt(0,0,0); controls.update();
});
document.getElementById('btn-side').addEventListener('click', () => {
    leaveRide('btn-side'); camera.position.set(2200, 60, 0); camera.lookAt(0,0,0); controls.update();
});
document.getElementById('btn-free').addEventListener('click', () => {
    leaveRide('btn-free'); camera.position.set(0, 300, 700); camera.lookAt(0,0,0); controls.update();
});
rideButton.addEventListener('click', () => {
    if (rideMode) {
        leaveRide('btn-free');
        return;
    }
    if (flybyMode) leaveRide('btn-ride');
    rideMode = true;
    controls.enabled = false;
    camera.fov = 72;
    camera.updateProjectionMatrix();
    rideButton.textContent = 'Leave ride';
    setActive('btn-ride');
    updateRideCamera(1, true);
});

// ── Loading complete ──────────────────────────────────────────
setProgress(100);
setTimeout(() => {
    const loading = document.getElementById('loading');
    loading.classList.add('fade');
    setTimeout(() => loading.remove(), 900);
}, 400);

// ── Animation ─────────────────────────────────────────────────
let last = 0;
let renderedAt = 0;
let work = 0;
let contextLost = false;
const worldPosition = new THREE.Vector3();

/** Advance analytic orbits and replace under-sampled moons with orbit traces. */
function animate(now) {
    frame = requestAnimationFrame(animate);
    const interval = last ? now - last : 0;
    last = now;
    const fps = quality.frame(now, interval, work);
    if (now - renderedAt < 1000 / fps - 1) return;
    const start = performance.now();
    const cameraDt = renderedAt ? Math.min((now - renderedAt) / 1000, 0.25) : 0;
    const dt = Math.min(0.1, cameraDt);
    renderedAt = now;
    const motion = reducedMotion.matches ? 0.3 : 1;
    speedMult += (speedTarget - speedMult) * (1 - Math.exp(-3 * dt));
    const cameraPace = flybyMode ? flybys.sceneRate : 1;
    let deltaYears = dt * motion * (flybyMode ? 0.00043 * cameraPace : 0.012 * speedMult);
    if (timelapse) {
        const previous = timelapse.progress;
        timelapse.progress = Math.min(1, previous + dt / 60);
        years = timelapse.progress * HALLEY_YEARS;
        deltaYears = (timelapse.progress - previous) * HALLEY_YEARS;
        updateHalley(0, TAU * timelapse.progress);
        const year = String(new Date(HALLEY_START + (HALLEY_END - HALLEY_START) * timelapse.progress).getUTCFullYear());
        if (yearLabel.textContent !== year) yearLabel.textContent = year;
        if (timelapse.progress >= 1) endTimelapse();
    } else {
        years += deltaYears;
        updateHalley(dt * motion * (flybyMode ? 0.11 * cameraPace : speedMult));
    }
    sun.rotation.y += Math.min(0.12, deltaYears * YEAR_DAYS * TAU / 27);
    bodies.forEach(body => {
        const angle = eccentricAnomaly(body.phase + years * TAU / body.period, body.eccentricity);
        body.center.position.set(
            body.distance * (Math.cos(angle) - body.eccentricity), 0,
            body.distance * Math.sqrt(1 - body.eccentricity ** 2) * Math.sin(angle),
        );
        const spin = deltaYears * YEAR_DAYS * TAU / body.day;
        body.mesh.rotation.y += spin * (1 - THREE.MathUtils.smoothstep(spin, Math.PI / 9, Math.PI / 6));
        body.moons.forEach(({ moon, trace, period, orbitRadius, phase }) => {
            const theta = years * YEAR_DAYS * TAU / period + phase;
            const rate = Math.abs(deltaYears * YEAR_DAYS * TAU / period);
            const blend = THREE.MathUtils.smoothstep(rate, Math.PI / 9, Math.PI / 6);
            moon.position.set(Math.cos(theta) * orbitRadius, 0, Math.sin(theta) * orbitRadius);
            const closePass = flybyMode && detailedWorld?.mesh === moon;
            moon.scale.setScalar(closePass ? detailedWorld.radius : 1 - blend);
            moon.visible = closePass || blend < 0.99;
            trace.visible = !flybyMode && blend > 0.01;
            trace.material.opacity = blend * 0.42;
        });
    });
    worldClock.value += dt * motion * (timelapse ? 2.2 : flybyMode ? 0.55 * cameraPace : 1);
    for (const field of particleFields) field.tick(worldClock.value);
    if (flybyMode) {
        const theta = worldClock.value * 0.028;
        const beltRadius = SUN_R + 2.69 * DIST * 10;
        beltLandmark.position.set(Math.cos(theta) * beltRadius, 3, Math.sin(theta) * beltRadius);
        if (beltLandmark.visible) {
            for (let i = 0; i < nearbyRocks.length; i++) {
                nearbyRocks[i].rotation.x += dt * motion * (0.13 + i * 0.013);
                nearbyRocks[i].rotation.y += dt * motion * 0.19;
            }
        }
        flybys.update(cameraDt, reducedMotion.matches);
        if (detailedWorld) {
            const close = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(detailedWorld.mesh.getWorldPosition(worldPosition)) / detailedWorld.radius, 1.3, 3.8);
            detailedWorld.surface.setApproach(close);
        }
    } else if (rideMode) updateRideCamera(dt);
    else controls.update();
    corona.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    drawSolarHDR?.(now, worldClock.value, flybyMode && detailedWorld?.mesh === sun && modeLabel.dataset.stage !== 'Transfer');
    soundtrack.tick();
    work = performance.now() - start;
}
const initialFlyby = new URLSearchParams(location.search).get('flyby');
if (initialFlyby === 'tour' || worlds.has(initialFlyby)) beginFlyby(initialFlyby);
if (!document.hidden) frame = requestAnimationFrame(animate);
document.addEventListener('visibilitychange', () => {
    soundtrack.visibility(document.hidden);
    cancelAnimationFrame(frame);
    last = renderedAt = 0;
    quality.reset();
    if (!document.hidden && !contextLost) frame = requestAnimationFrame(animate);
});
renderer.domElement.addEventListener('webglcontextlost', () => {
    contextLost = true;
    cancelAnimationFrame(frame);
    document.body.classList.add('scene-fallback');
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    document.body.classList.remove('scene-fallback');
    last = renderedAt = 0;
    if (!document.hidden) frame = requestAnimationFrame(animate);
});

// ── Resize ───────────────────────────────────────────────────
window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});
