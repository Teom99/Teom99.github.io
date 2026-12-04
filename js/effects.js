// Landing page effects: dithered sphere background, streaming hero text, scroll reveal.
// (index.html adds the `js` class to <html> before first paint so .reveal content starts hidden.)

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Hero background: a 1-bit dithered sphere, the same look as the favicon, lit from the mouse pointer.
// The canvas holds one pixel per dither cell and CSS scales it up with crisp edges.
function ditherSphere() {
    const canvas = document.getElementById('sphere');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const CELL = 4; // CSS px per dither pixel
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(b => (b + 0.5) / 16);
    let w, h, img, px, cx, cy, r;

    const resize = () => {
        w = canvas.width = Math.ceil(innerWidth / CELL);
        h = canvas.height = Math.ceil(innerHeight / CELL);
        // Exact multiple of the cell size: a fractional scale would make some dither pixels 3px and others 4px
        canvas.style.width = `${w * CELL}px`;
        canvas.style.height = `${h * CELL}px`;
        img = ctx.createImageData(w, h);
        px = new Uint32Array(img.data.buffer);
        const wide = innerWidth >= 900; // name on the left, sphere on the right; on phones the sphere sits above the name
        cx = wide ? w * 0.7 : w / 2;
        cy = wide ? h / 2 : h * 0.27;
        r = wide ? Math.min(w * 0.19, h * 0.34) : Math.min(w * 0.36, h * 0.16);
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

    const render = gain => {
        px.fill(0);
        const len = Math.hypot(...light);
        const [lx, ly, lz] = light.map(c => c / len);
        const rim = 1 + 1.2 / r; // one-cell outline so the dark side still reads as round
        for (let y = Math.max(0, Math.floor(cy - r - 2)); y < Math.min(h, cy + r + 2); y++) {
            for (let x = Math.max(0, Math.floor(cx - r - 2)); x < Math.min(w, cx + r + 2); x++) {
                const nx = (x + 0.5 - cx) / r;
                const ny = (y + 0.5 - cy) / r;
                const d2 = nx * nx + ny * ny;
                let shade;
                if (d2 <= 1) shade = Math.max(0, nx * lx + ny * ly + Math.sqrt(1 - d2) * lz) ** 1.3;
                else if (d2 <= rim * rim) shade = 0.6;
                else continue;
                if (shade * gain > BAYER[(y & 3) * 4 + (x & 3)]) px[y * w + x] = 0xffffffff;
            }
        }
        ctx.putImageData(img, 0, 0);
    };

    resize();
    window.addEventListener('resize', () => { resize(); if (reduceMotion) render(1); });
    if (reduceMotion) return render(1);

    const start = performance.now();
    let last = start;
    const frame = now => {
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const goal = target((now - start) / 1000);
        const ease = 1 - Math.pow(0.02, dt);
        for (let i = 0; i < 3; i++) light[i] += (goal[i] - light[i]) * ease;
        // Fades in from sparse to dense pixels on load, and thins out again as the page scrolls
        const intro = Math.min((now - start) / 2200, 1);
        const scroll = Math.min(scrollY / innerHeight, 1);
        render((1 - (1 - intro) ** 3) * (1 - scroll * 0.75));
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}

// Name and tagline "stream" in like an LLM response, sharing one blinking cursor
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Rough imitation of LLM sub-word tokens: words split into 2-4 character chunks, spaces kept with the next word
// (trailing whitespace is kept too, so text nodes that sit next to links don't lose their spacing)
function llmTokens(text) {
    const tokens = [];
    for (const word of text.match(/\s*\S+/g) || []) {
        let rest = word;
        while (rest.length > 4) {
            const size = rest.startsWith(' ') ? 4 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 3);
            tokens.push(rest.slice(0, size));
            rest = rest.slice(size);
        }
        if (rest) tokens.push(rest);
    }
    const trailing = text.match(/\s+$/);
    if (trailing && tokens.length) tokens.push(trailing[0]);
    return tokens;
}

// Wraps the element's text in hidden token spans so the final layout is fixed from the start
function prepareStream(el, tokenize) {
    const text = el.textContent.trim();
    el.textContent = '';

    // Screen readers get the full text at once; the animated copy is hidden from them
    const srText = document.createElement('span');
    srText.className = 'sr-only';
    srText.textContent = text;

    const output = document.createElement('span');
    output.setAttribute('aria-hidden', 'true');
    const tokens = tokenize(text).map(token => {
        const span = document.createElement('span');
        span.className = 'stream-token';
        span.textContent = token;
        output.append(span);
        return span;
    });
    el.append(srText, output);
    return tokens;
}

function createCursor() {
    const cursor = document.createElement('span');
    cursor.className = 'stream-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    return cursor;
}

async function stream(tokens, cursor, minDelay, maxDelay) {
    tokens[0].before(cursor);
    for (const token of tokens) {
        token.classList.add('shown');
        token.after(cursor);
        await wait(minDelay + Math.random() * (maxDelay - minDelay));
    }
}

async function streamHero() {
    const name = document.querySelector('header h1');
    const tagline = document.getElementById('tagline');
    if (!name || !tagline || reduceMotion) {
        document.documentElement.classList.add('hero-done');
        return;
    }

    const nameTokens = prepareStream(name, text => [...text]);
    const taglineTokens = prepareStream(tagline, llmTokens);
    const cursor = createCursor();

    await wait(300);
    await stream(nameTokens, cursor, 35, 75);
    await wait(200);
    await stream(taglineTokens, cursor, 30, 70);
    document.documentElement.classList.add('hero-done');
    await wait(2500);
    cursor.classList.add('done');
}

// Sections fade in as they enter the viewport
function revealOnScroll() {
    const sections = document.querySelectorAll('.reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
        sections.forEach(s => s.classList.add('is-visible'));
        return;
    }
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.15 });
    sections.forEach((s, i) => {
        s.style.setProperty('--i', i % 3);
        observer.observe(s);
    });
}

// The scroll cue hides once scrolling starts
function hideCueOnScroll() {
    const cue = document.querySelector('.scroll-cue');
    if (!cue) return;
    const update = () => cue.classList.toggle('hidden', scrollY > innerHeight * 0.05);
    window.addEventListener('scroll', update, { passive: true });
    update();
}

document.addEventListener('DOMContentLoaded', () => {
    ditherSphere();
    streamHero();
    revealOnScroll();
    hideCueOnScroll();
});
