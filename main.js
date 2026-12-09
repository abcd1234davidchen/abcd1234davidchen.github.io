document.addEventListener('DOMContentLoaded', () => {
    const introAvatar = document.querySelector('#avatar-1');
    const sections = [...document.querySelectorAll('.info-content')];
    const [, about, work] = sections;
    const sectionLinks = document.querySelectorAll('.section-nav a');
    const canvas = document.querySelector('.laptop-model');
    const stage = introAvatar.parentElement;
    const stacked = window.matchMedia('(max-width: 768px), (max-width: 1050px) and (orientation: portrait)');
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    const circle = document.querySelector('.pointer-circle');
    const memojiCanvas = document.querySelector('.memoji-canvas');
    let drawModel;
    let memojiAnchor;
    let memoji;
    let scheduled = false;
    const pointer = { x: 0, y: 0, present: false };

    // Text and icons on every page: black inside the white pointer circle, normal colour elsewhere.
    // Each icon gets a span masked by its SVG so it can be coloured like text.
    const icons = [...document.querySelectorAll('.social-links .clickable-icon')].map((link) => {
        link.style.setProperty('--icon', `url("${link.querySelector('img').src}")`);
        link.classList.add('inkable');
        const span = Object.assign(document.createElement('span'), { className: 'ink-icon' });
        link.append(span);
        return span;
    });
    const text = [...document.querySelectorAll('.info-section :is(h1, h2, h3, h4, p, dt, dd, .scroll)')];
    text.forEach((element) => element.classList.add('ink'));
    const inked = [...text, ...icons];
    // Project cards paint over the circle, so each card also draws its part of it.
    const cards = [...document.querySelectorAll('.project-content')];

    const clamp = (value) => Math.max(0, Math.min(1, value));
    const ease = (value) => {
        const t = clamp(value);
        return t * t * (3 - 2 * t);
    };

    function updateLaptop(current) {
        if (!drawModel) return;

        const height = window.innerHeight;
        const avatarHeight = introAvatar.offsetHeight;
        const railFraction = window.innerWidth <= 1050 ? .30 : .35;
        const railWidth = Math.min(window.innerWidth * (railFraction + .02), height * .84);
        const rail = {
            left: (window.innerWidth * railFraction - railWidth) / 2,
            top: (height - railWidth * .8) / 2,
            width: railWidth,
        };
        const animated = motion.matches;
        const aboutTop = about.getBoundingClientRect().top;
        const aboutAnchor = stacked.matches ? stage.clientHeight : 0;
        // 0 when the About section starts to enter, 1 when it reaches its resting place.
        const approach = clamp((height - aboutTop) / (height - aboutAnchor));
        // The MacBook floats up and opens at the same time; the lid finishes as it settles.
        const arrival = ease(approach / .8);
        const opening = animated ? ease((approach - .15) / .85) : Number(current > 0);
        const turn = animated
            ? ease((.85 - work.getBoundingClientRect().top / height) / (stacked.matches ? .43 : .48))
            : Number(current === 2);
        let slot = rail;
        if (stacked.matches) {
            const stageHeight = stage.clientHeight;
            const width = Math.min(window.innerWidth * .9, stageHeight * .98);
            slot = { left: (window.innerWidth - width) / 2, top: stageHeight - width * .8, width };
        }
        const lift = animated ? arrival : Number(current > 0);
        const clipBottom = stacked.matches ? stage.clientHeight : height;
        const top = slot.top + (clipBottom - slot.top) * (1 - lift);
        introAvatar.style.opacity = 1 - turn;
        memoji?.setRunning(turn < 1);
        canvas.hidden = lift === 0;
        canvas.style.width = `${slot.width}px`;
        canvas.style.transform = `translate3d(${slot.left}px, ${top}px, 0)`;
        drawModel(slot.width, opening, turn);
        const memojiEdge = memojiAnchor * slot.width * .8 + 16;
        const laptopAvatarEdge = slot.top + memojiEdge;
        // The existing transform anchors the image at 68%; its visible center is near 47%.
        const introAvatarEdge = clipBottom / 2 + avatarHeight * .21;
        const avatarEdge = introAvatarEdge + (laptopAvatarEdge - introAvatarEdge) * lift;
        introAvatar.style.setProperty('--memoji-offset', `calc(${avatarEdge}px - 68%)`);
    }

    function update() {
        scheduled = false;
        const header = stacked.matches ? stage.clientHeight : 0;
        const center = (window.innerHeight + header) / 2;
        const current = sections.reduce((active, section, index) => section.getBoundingClientRect().top <= center ? index : active, 0);
        introAvatar.classList.toggle('active', Boolean(drawModel) || current === 0);
        sectionLinks.forEach((link, index) => {
            if (index === current) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
        updateLaptop(current);
        updatePointer();
    }

    // The white circle follows the mouse; text inside it turns black.
    function updatePointer() {
        const radius = Math.min(window.innerWidth * .075, 120);
        const active = pointer.present;
        root.style.setProperty('--px', `${pointer.x}px`);
        root.style.setProperty('--py', `${pointer.y}px`);
        root.style.setProperty('--circle-r', `${radius}px`);
        circle.classList.toggle('is-visible', active);
        // Written inline each frame: Safari does not repaint background-clip:text
        // when only a custom property changes.
        for (const element of inked) {
            const box = element.getBoundingClientRect();
            const near = active
                && pointer.x + radius > box.left && pointer.x - radius < box.right
                && pointer.y + radius > box.top && pointer.y - radius < box.bottom;
            if (!near) {
                if (element.style.backgroundImage) element.style.backgroundImage = '';
                continue;
            }
            element.style.backgroundImage = `radial-gradient(circle ${radius}px at ${pointer.x - box.left}px ${pointer.y - box.top}px, #000 99.5%, currentColor 100%)`;
        }
        for (const card of cards) {
            const box = card.getBoundingClientRect();
            const near = active
                && pointer.x + radius > box.left && pointer.x - radius < box.right
                && pointer.y + radius > box.top && pointer.y - radius < box.bottom;
            card.style.backgroundImage = near
                ? `radial-gradient(circle ${radius}px at ${pointer.x - box.left}px ${pointer.y - box.top}px, #fff 98%, transparent 100%)`
                : '';
        }

        // The Memoji looks toward the pointer.
        if (memoji) {
            const box = introAvatar.getBoundingClientRect();
            const x = pointer.present ? (pointer.x - (box.left + box.width / 2)) / (box.width * .39) : 0;
            const y = pointer.present ? (pointer.y - (box.top + box.height / 2)) / (box.height * .47) : 0;
            memoji.setTarget(x, y);
        }
    }

    function scheduleUpdate() {
        if (scheduled) return;
        scheduled = true;
        window.requestAnimationFrame(update);
    }

    const root = document.documentElement;
    window.addEventListener('pointermove', (event) => {
        if (!event.isPrimary) return;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.present = event.pointerType === 'mouse';
        scheduleUpdate();
    }, { passive: true });
    const leave = () => { pointer.present = false; scheduleUpdate(); };
    root.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    stacked.addEventListener('change', scheduleUpdate);
    motion.addEventListener('change', scheduleUpdate);
    update();

    import('./macbook.js')
        .then(({ loadMacBook }) => loadMacBook(canvas))
        .then((model) => {
            drawModel = model.draw;
            memojiAnchor = model.memojiAnchor;
            document.body.classList.add('has-macbook');
            scheduleUpdate();
        })
        .catch((error) => console.warn('Unable to display the MacBook model:', error));

    memojiCanvas.hidden = false;
    import('./memoji/memoji.js')
        .then(({ loadMemoji }) => loadMemoji(memojiCanvas))
        .then((model) => {
            memoji = model;
            introAvatar.classList.add('has-memoji');
            scheduleUpdate();
        })
        .catch((error) => {
            memojiCanvas.hidden = true;
            console.warn('Unable to display the 3D Memoji:', error);
        });
});
