// Courses page background: dithered sphere in 3D air currents. Loaded with `defer`, so the DOM is ready.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Background of the courses page: a 1-bit dithered sphere (its dark side has no outline: the currents trace it), the same look as the favicon,
// lit from the mouse pointer and immersed in 3D air currents seen from a three-quarter view.
// The canvas holds one pixel per dither cell and CSS scales it up with crisp edges.
function ditherSphere() {
    const canvas = document.getElementById('sphere');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const CELL = 2; // CSS px per dither pixel
    // 8x8 Bayer matrix: 65 grey levels from pure black and white pixels
    const BAYER = [
        0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26,
        12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
        3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
        15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
    ].map(b => (b + 0.5) / 64);
    const threshold = (x, y) => BAYER[(y & 7) * 8 + (x & 7)];
    let w, h, img, px, trail, cx, cy, r;

    // Height of the viewport with the phone's address bar hidden (100lvh), so the canvas still covers
    // the whole screen after the bar slides away; browsers without lvh fall back to innerHeight
    const largeViewportHeight = () => {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;top:0;height:100lvh;visibility:hidden;pointer-events:none';
        document.body.append(probe);
        const height = probe.offsetHeight;
        probe.remove();
        return Math.max(innerHeight, height);
    };

    const resize = () => {
        w = canvas.width = Math.ceil(innerWidth / CELL);
        h = canvas.height = Math.ceil(largeViewportHeight() / CELL);
        // Exact multiple of the cell size: a fractional scale would make some dither pixels bigger than others
        canvas.style.width = `${w * CELL}px`;
        canvas.style.height = `${h * CELL}px`;
        img = ctx.createImageData(w, h);
        px = new Uint32Array(img.data.buffer);
        trail = new Float32Array(w * h);
        const wide = innerWidth >= 900; // the course list on the left, the sphere in the empty right half; on phones it sits dimmed behind the list
        cx = wide ? w * 0.8 : w / 2;
        cy = h / 2;
        r = wide ? Math.min(w * 0.12, h * 0.28) : Math.min(w * 0.36, h * 0.2);
    };

    // Air currents in 3D, seen from a three-quarter view above (orthographic, so it reads as isometric).
    // World units: the sphere has radius 1 at the origin and the air flows along +x.
    // Potential flow around a sphere: streamlines split around it, speed up over its sides and close again behind it.
    const SPEED = 1.2; // free-stream speed, sphere radii per second
    const yaw = -0.55, pitch = 0.55; // about 32° around the vertical (the air comes toward the viewer, top left to bottom right), then about 32° looking down
    const [cy0, sy0, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    const view = (x, y, z) => {
        const x1 = x * cy0 + z * sy0;
        const z1 = -x * sy0 + z * cy0;
        return [x1, y * cp - z1 * sp, y * sp + z1 * cp]; // screen right, screen up, toward the viewer
    };
    const velocity = (x, y, z) => {
        const d2 = x * x + y * y + z * z;
        const d3 = d2 * Math.sqrt(d2);
        const m = (3 * x) / (2 * d3 * d2);
        return [SPEED * (1 + 1 / (2 * d3) - m * x), -SPEED * m * y, -SPEED * m * z];
    };
    // Particles travel in a few horizontal sheets, like smoke layers in a wind tunnel, so the split around the sphere reads clearly
    const SHEETS = [0];
    const spawn = (x = -7 - Math.random()) => ({
        x,
        y: SHEETS[(Math.random() * SHEETS.length) | 0] + (Math.random() - 0.5) * 0.5,
        z: (Math.random() * 2 - 1) * 3.2,
        phase: Math.random() * 6.28,
    });
    const particles = Array.from({ length: 300 }, () => spawn(Math.random() * 15 - 7));

    const moveParticles = (dt, t) => {
        for (const p of particles) {
            const [u, v, q] = velocity(p.x, p.y, p.z);
            // Sub-steps of at most one cell on screen, so each trail is drawn as a continuous line
            const steps = Math.max(1, Math.ceil(Math.hypot(u, v, q) * r * dt));
            const h0 = dt / steps;
            for (let s = 0; s < steps; s++) {
                const [su, sv, sq] = velocity(p.x, p.y, p.z);
                // Turbulent wake: behind the sphere the air slows down and curls, each line with its own phase
                const wake = p.x > 0 ? Math.min(p.x / 1.2, 1) * Math.exp(-(p.y * p.y + p.z * p.z) / 1.1 - p.x / 7) : 0;
                const swirl = 2.2 * p.x - 2.5 * t + p.phase;
                p.x += su * (1 - 0.35 * wake) * h0;
                p.y += (sv + SPEED * (0.03 * Math.sin(p.x * 2 + p.phase + t) + 0.9 * wake * Math.sin(swirl))) * h0; // plus a slight breath, so lines aren't ruler-straight
                p.z += (sq + SPEED * 0.9 * wake * Math.cos(swirl * 1.3)) * h0;
                const [X, Y, Z] = view(p.x, p.y, p.z);
                if (X * X + Y * Y < 1 && Z < 0) continue; // hidden behind the sphere
                const ix = (cx + X * r) | 0;
                const iy = (cy - Y * r) | 0;
                if (ix < 0 || ix >= w || iy < 0 || iy >= h) continue;
                const i = iy * w + ix;
                trail[i] = Math.max(trail[i], Math.min(1, Math.max(0, 0.45 + Z * 0.2))); // nearer is brighter, the far side fades out
            }
            if (p.x > 8 || p.x * p.x + p.y * p.y + p.z * p.z < 1.05) Object.assign(p, spawn());
        }
    };

    // Light direction, eased toward a target: the pointer, or a slow orbit until the mouse moves (always on touch screens)
    const light = [0.85, -0.3, 0.45];
    let pointer = null;
    window.addEventListener('pointermove', e => {
        if (e.pointerType === 'mouse') pointer = [e.clientX / CELL, e.clientY / CELL];
    }, { passive: true });
    const target = t => {
        if (pointer) return [(pointer[0] - cx) / r, (pointer[1] - cy) / r, 0.9];
        const a = t * 0.35;
        return [Math.cos(a) * 1.6, -0.5 + Math.sin(a * 0.7) * 0.3, 0.8];
    };

    const render = (gain, decay) => {
        px.fill(0);
        // Trails fade over time and are dithered like the sphere: strongest close to it, dissolving farther away
        // (so they wrap the sphere and stay out from behind the name)
        if (decay) {
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const i = y * w + x;
                    const t = trail[i] *= decay;
                    if (t < 0.01) continue;
                    const near = Math.max(0, 1 - (Math.hypot(x - cx, y - cy) - r) / (1.6 * r));
                    if (t * 1.4 * near * near * gain > threshold(x, y)) px[i] = 0xffffffff;
                }
            }
        }
        const len = Math.hypot(...light);
        const [lx, ly, lz] = light.map(c => c / len);
        for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(h, cy + r + 1); y++) {
            for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(w, cx + r + 1); x++) {
                const nx = (x + 0.5 - cx) / r;
                const ny = (y + 0.5 - cy) / r;
                const d2 = nx * nx + ny * ny;
                if (d2 > 1) continue;
                const shade = Math.max(0, nx * lx + ny * ly + Math.sqrt(1 - d2) * lz) ** 1.3;
                if (shade * gain > threshold(x, y)) px[y * w + x] = 0xffffffff;
            }
        }
        ctx.putImageData(img, 0, 0);
    };

    resize();
    // Phones fire resize whenever the address bar shows or hides while scrolling: rebuilding then would wipe the trails
    // and move the sphere, so only a width change (rotation, desktop window resize) rebuilds the canvas
    let width = innerWidth;
    window.addEventListener('resize', () => {
        if (innerWidth === width) return;
        width = innerWidth;
        resize();
        if (reduceMotion) render(1, 0);
    });
    if (reduceMotion) return render(1, 0); // static sphere, no currents

    const start = performance.now();
    let last = start;
    const frame = now => {
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const t = (now - start) / 1000;
        const goal = target(t);
        const ease = 1 - Math.pow(0.02, dt);
        for (let i = 0; i < 3; i++) light[i] += (goal[i] - light[i]) * ease;
        moveParticles(dt, t);
        // Fades in from sparse to dense pixels on load
        const intro = Math.min(t / 2.2, 1);
        render(1 - (1 - intro) ** 3, Math.exp(-dt / 3)); // long trails: the currents read as continuous threads
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}

ditherSphere();
