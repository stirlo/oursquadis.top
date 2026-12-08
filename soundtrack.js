const TONES = {
    Earth: [48, [0, 2, 4, 7, 9]], Moon: [45, [0, 3, 5, 7, 10]],
    Mars: [43, [0, 3, 5, 7, 10]], Jupiter: [41, [0, 2, 5, 7, 9]],
    Saturn: [46, [0, 2, 4, 7, 11]], Uranus: [47, [0, 2, 5, 7, 10]],
    Neptune: [44, [0, 3, 5, 7, 10]], Sun: [50, [0, 2, 4, 7, 11]],
    Mercury: [47, [0, 2, 4, 7, 9]], Venus: [48, [0, 2, 4, 7, 11]],
    'Asteroid belt': [42, [0, 2, 5, 7, 10]], Halley: [45, [0, 2, 5, 7, 9]],
};

/** Keep a numerically identical plain JavaScript motif for every browser. */
export function motifCode(seed, step) {
    let x = (seed + Math.imul(step, 0x9e3779b9)) | 0;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return (x ^ (x >>> 16)) & 15;
}

function bodySeed(body) {
    let seed = 2166136261;
    for (const character of body) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
    return seed;
}

const hz = midi => 440 * 2 ** ((midi - 69) / 12);

/** Score each body with low-volume, bounded Web Audio voices after opt-in. */
export function createSoundtrack(button) {
    let audio;
    let out;
    let enabled = false;
    let body = 'Halley';
    let next = 0;
    let index = 0;
    let synth = motifCode;
    let loading = false;
    let toggleCount = 0;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    button.hidden = !Audio;

    async function loadMotif() {
        if (loading) return;
        loading = true;
        try {
            const response = await fetch(new URL('./motif.wasm', import.meta.url));
            if (!response.ok) return;
            const source = response.clone();
            const { instance } = await WebAssembly.instantiateStreaming(response)
                .catch(async () => WebAssembly.instantiate(await source.arrayBuffer()));
            const note = instance.exports.note;
            for (let i = 0; i < 32; i++) if (note(0xab319e79, i) !== motifCode(0xab319e79, i)) return;
            synth = note;
            button.dataset.motif = 'wasm';
        } catch {
            // Optional module; the JavaScript motif is already available.
        }
    }

    function voice(note, when, level, length, type = 'sine') {
        const oscillator = audio.createOscillator();
        const envelope = audio.createGain();
        oscillator.frequency.value = hz(note);
        oscillator.type = type;
        envelope.gain.setValueAtTime(0.0001, when);
        envelope.gain.exponentialRampToValueAtTime(level, when + Math.min(0.34, length * 0.31));
        envelope.gain.exponentialRampToValueAtTime(0.0001, when + length);
        oscillator.connect(envelope).connect(out);
        oscillator.start(when);
        oscillator.stop(when + length + 0.01);
        oscillator.addEventListener('ended', () => { oscillator.disconnect(); envelope.disconnect(); }, { once: true });
    }

    button.addEventListener('click', async () => {
        enabled = !enabled;
        const toggle = ++toggleCount;
        button.setAttribute('aria-pressed', String(enabled));
        if (!enabled) {
            if (out) out.gain.setTargetAtTime(0, audio.currentTime, 0.035);
            return;
        }
        try {
            if (!audio) {
                audio = new Audio();
                out = audio.createGain();
                out.gain.value = 0;
                out.connect(audio.destination);
                button.dataset.motif = 'js';
            }
            await audio.resume();
            if (toggle !== toggleCount || !enabled) return;
            out.gain.setTargetAtTime(0.68, audio.currentTime, 0.18);
            next = audio.currentTime + 0.04;
            void loadMotif();
        } catch {
            enabled = false;
            button.setAttribute('aria-pressed', 'false');
        }
    });

    return {
        destination(nextBody) {
            const choice = TONES[nextBody] ? nextBody : 'Halley';
            if (body === choice) return;
            body = choice;
            index = 0;
            if (audio) next = audio.currentTime + 0.1;
        },
        visibility(hidden) {
            if (!audio || !enabled) return;
            if (hidden) audio.suspend().catch(() => {});
            else audio.resume().then(() => { next = audio.currentTime + 0.04; }).catch(() => {});
        },
        tick() {
            if (!enabled || audio?.state !== 'running') return;
            const now = audio.currentTime;
            if (next < now - 0.15) next = now + 0.02;
            if (next > now + 0.085) return;
            const [root, scale] = TONES[body];
            const step = index % 12;
            const code = synth(bodySeed(body), step);
            if (step % 4 === 0) {
                voice(root - 12, next, 0.051, 2.9);
                voice(root + scale[2], next + 0.12, 0.027, 2.6, 'triangle');
                voice(root + scale[3] + 12, next + 0.24, 0.018, 2.35);
            }
            if (code < 12) voice(root + 12 + scale[code % scale.length] + (code > 8 ? 12 : 0), next, 0.021, 1.16);
            index += 1;
            next += 0.68;
        },
    };
}
