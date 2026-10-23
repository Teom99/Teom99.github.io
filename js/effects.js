// Landing page effects: particle background, streaming hero and section text, scroll reveal.
// (index.html adds the `js` class to <html> before first paint so .reveal content starts hidden.)

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Particle background (tsParticles slim, config in particlesjs-config.json)
(async () => {
    if (!window.tsParticles || !window.loadSlim) return;
    await loadSlim(tsParticles);
    const container = await tsParticles.load({ id: 'particles-js', url: 'particlesjs-config.json' });
    if (container && !reduceMotion && window.matchMedia('(hover: none)').matches) {
        ghostCursor(container);
    }
})();

// Touch screens have no hover, so a visible cyan "ghost" dot drives the grab links instead.
// It wanders on its own; a touching finger attracts it, and on release it wanders on from there.
function ghostCursor(container) {
    const canvas = container.canvas.element;
    if (!canvas) return;

    const dot = document.createElement('div');
    dot.className = 'ghost-dot';
    canvas.parentElement.append(dot);

    const rect = canvas.getBoundingClientRect();
    let x = rect.width * 0.5;
    let y = rect.height * 0.7;
    let heading = Math.random() * Math.PI * 2;
    let finger = null; // finger position while the screen is touched
    let last = performance.now();

    const fingerFrom = e => {
        const touch = e.touches[e.touches.length - 1];
        if (!touch) return null;
        const r = canvas.getBoundingClientRect();
        return { x: touch.clientX - r.left, y: touch.clientY - r.top };
    };
    // tsParticles moves its own pointer to the finger on touch events; these handlers run after
    // its listeners and put the pointer straight back on the dot, so the links never jump ahead of it
    const pointAtDot = () => {
        const ratio = container.retina.pixelRatio;
        container.interactivity.mouse.position = { x: x * ratio, y: y * ratio };
        container.interactivity.status = 'pointermove';
    };
    const onTouch = e => { finger = fingerFrom(e); pointAtDot(); };
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('touchend', e => { finger = e.touches.length ? fingerFrom(e) : null; pointAtDot(); }, { passive: true });
    window.addEventListener('touchcancel', () => { finger = null; pointAtDot(); }, { passive: true });

    const step = now => {
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        const { width, height } = canvas.getBoundingClientRect();

        if (finger) {
            // Pulled toward the finger: fast but eased, so it visibly glides in under it
            const pull = 1 - Math.pow(0.0005, dt);
            const dx = finger.x - x;
            const dy = finger.y - y;
            x += dx * pull;
            y += dy * pull;
            if (Math.hypot(dx, dy) > 2) heading = Math.atan2(dy, dx); // keep moving this way after release
        } else {
            // Wander: the heading turns smoothly, and steers back toward the middle near the edges
            const t = now / 1000;
            heading += (Math.sin(t * 0.7) + 0.6 * Math.sin(t * 1.9 + 1)) * 0.9 * dt;
            const margin = Math.min(width, height) * 0.12;
            if (x < margin || x > width - margin || y < margin || y > height - margin) {
                const toCenter = Math.atan2(height / 2 - y, width / 2 - x);
                const diff = Math.atan2(Math.sin(toCenter - heading), Math.cos(toCenter - heading));
                heading += diff * 2.5 * dt;
            }
            const speed = 45; // px per second
            x += Math.cos(heading) * speed * dt;
            y += Math.sin(heading) * speed * dt;
        }

        dot.style.transform = `translate(${x}px, ${y}px)`;
        pointAtDot();
        requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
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

// Same idea for a whole section: every text node is split into hidden tokens in place,
// so links, line breaks and layout stay exactly as in the HTML
function prepareSectionStream(section) {
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT, {
        acceptNode: node => node.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    section.classList.add('streamable');
    const tokens = [];
    for (const node of textNodes) {
        const fragment = document.createDocumentFragment();
        for (const token of llmTokens(node.textContent)) {
            const span = document.createElement('span');
            span.className = 'stream-token soft';
            span.textContent = token;
            fragment.append(span);
            tokens.push(span);
        }
        node.replaceWith(fragment);
    }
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
        // A list item's bullet appears together with its first token
        token.closest('li')?.classList.add('streamed');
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

    await wait(600);
    await stream(nameTokens, cursor, 70, 150);
    await wait(450);
    await stream(taglineTokens, cursor, 70, 170);
    document.documentElement.classList.add('hero-done');
    await wait(2500);
    cursor.classList.add('done');
}

// Streams a section's text at a readable pace: long sections take about 5 seconds, short ones go token by token
async function streamSection(tokens) {
    if (!tokens.length) return;
    const perToken = Math.min(90, Math.max(40, 5000 / tokens.length));
    const cursor = createCursor();
    await wait(250);
    await stream(tokens, cursor, perToken * 0.5, perToken * 1.5);
    await wait(1200);
    cursor.classList.add('done');
    setTimeout(() => cursor.remove(), 800);
}

// Sections fade in as they enter the viewport, then their text streams in
function revealOnScroll() {
    const sections = document.querySelectorAll('.reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
        sections.forEach(s => s.classList.add('is-visible'));
        return;
    }
    const sectionTokens = new Map([...sections].map(s => [s, prepareSectionStream(s)]));
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            streamSection(sectionTokens.get(entry.target));
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.15 });
    sections.forEach((s, i) => {
        s.style.setProperty('--i', i % 3);
        observer.observe(s);
    });
}

// Particle background dims and blurs as content scrolls over it; the scroll cue hides once scrolling starts
function fadeBackgroundOnScroll() {
    const bg = document.getElementById('particles-js');
    const cue = document.querySelector('.scroll-cue');
    if (!bg) return;
    let ticking = false;
    const update = () => {
        const progress = Math.min(window.scrollY / window.innerHeight, 1);
        bg.style.setProperty('--bg-progress', progress.toFixed(3));
        cue?.classList.toggle('hidden', progress > 0.05);
        ticking = false;
    };
    window.addEventListener('scroll', () => {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(update);
        }
    }, { passive: true });
    update();
}

document.addEventListener('DOMContentLoaded', () => {
    streamHero();
    revealOnScroll();
    fadeBackgroundOnScroll();
});
