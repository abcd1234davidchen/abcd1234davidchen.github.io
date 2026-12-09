export function enhanceScene(staticPortrait) {
    const stacked = matchMedia('(max-width: 768px), (max-width: 1050px) and (orientation: portrait)');
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    const mouse = matchMedia('(hover: hover)');
    const introAvatar = document.querySelector('#avatar-1');
    const sections = [...document.querySelectorAll('.info-content')];
    const [, about, work] = sections;
    const canvas = document.querySelector('.laptop-model');
    const stage = introAvatar.parentElement;
    const circle = document.querySelector('.pointer-circle');
    const memojiCanvas = document.querySelector('.memoji-canvas');
    let drawModel;
    let memojiAnchor;
    let memoji;
    let scheduled = false;
    let layout;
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
    const elements = [...inked, ...cards];

    const clamp = (value) => Math.max(0, Math.min(1, value));
    const ease = (value) => {
        const t = clamp(value);
        return t * t * (3 - 2 * t);
    };

    function measureLayout() {
        const viewportWidth = window.innerWidth;
        const height = window.innerHeight;
        const railWidth = stage.clientWidth;
        const avatarHeight = introAvatar.offsetHeight;
        const scrollTop = window.scrollY;
        const stageHeight = stacked.matches ? stage.clientHeight : 0;
        const width = stacked.matches
            ? Math.min(viewportWidth * .9, stageHeight * .98)
            : Math.min(railWidth + viewportWidth * .02, height * .84);
        const clipBottom = stageHeight || height;
        layout = {
            height,
            stageHeight,
            clipBottom,
            width,
            left: ((stacked.matches ? viewportWidth : railWidth) - width) / 2,
            top: stacked.matches ? stageHeight - width * .8 : (height - width * .8) / 2,
            avatarEdge: clipBottom / 2 + avatarHeight * .21,
            aboutTop: about.getBoundingClientRect().top + scrollTop,
            workTop: work.getBoundingClientRect().top + scrollTop,
        };
        canvas.style.width = `${width}px`;
        scheduleUpdate();
    }

    function update() {
        scheduled = false;
        if (staticPortrait.matches) {
            memoji?.setRunning(false);
            return;
        }
        const { height, stageHeight, aboutTop, workTop } = layout;
        const scrollTop = window.scrollY;
        const approach = clamp((height + scrollTop - aboutTop) / (height - stageHeight));
        const turn = ease((.85 - (workTop - scrollTop) / height) / (stageHeight ? .43 : .48));
        const center = scrollTop + (height + stageHeight) / 2;
        const activeTurn = motion.matches ? turn : Number(workTop <= center);
        introAvatar.classList.toggle('active', Boolean(drawModel) || aboutTop > center);
        memoji?.setRunning(drawModel ? activeTurn < 1 : aboutTop > center);
        if (drawModel) updateLaptop(approach, activeTurn, aboutTop <= center);
        updatePointer();
    }

    function updateLaptop(approach, turn, aboutActive) {
        const { width, left, top, clipBottom, avatarEdge } = layout;
        const lift = motion.matches ? ease(approach / .8) : Number(aboutActive);
        const opening = motion.matches ? ease((approach - .15) / .85) : Number(aboutActive);
        const laptopAvatarEdge = top + memojiAnchor * width * .8 + 16;
        introAvatar.style.opacity = 1 - turn;
        introAvatar.style.setProperty('--memoji-offset',
            `calc(${avatarEdge + (laptopAvatarEdge - avatarEdge) * lift}px - 68%)`);
        canvas.hidden = lift === 0;
        if (lift === 0) return;

        canvas.style.transform = `translate3d(${left}px, ${top + (clipBottom - top) * (1 - lift)}px, 0)`;
        drawModel(width, opening, turn);
    }

    // The white circle follows the mouse; text inside it turns black.
    function updatePointer() {
        const active = mouse.matches && pointer.present;
        if (!active) {
            if (!circle.classList.contains('is-visible')) return;
            circle.classList.remove('is-visible');
            for (const element of elements) element.style.backgroundImage = '';
            memoji?.setTarget(0, 0);
            return;
        }

        const radius = Math.min(window.innerWidth * .075, 120);
        const boxes = elements.map((element) => element.getBoundingClientRect());
        circle.style.width = circle.style.height = `${radius * 2}px`;
        circle.style.transform = `translate3d(${pointer.x - radius}px, ${pointer.y - radius}px, 0)`;
        circle.classList.add('is-visible');
        elements.forEach((element, index) => {
            const box = boxes[index];
            const near = pointer.x + radius > box.left && pointer.x - radius < box.right
                && pointer.y + radius > box.top && pointer.y - radius < box.bottom;
            if (!near) {
                if (element.style.backgroundImage) element.style.backgroundImage = '';
                return;
            }
            const stops = index < inked.length ? '#000 99.5%, currentColor 100%' : '#fff 98%, transparent 100%';
            element.style.backgroundImage = `radial-gradient(circle ${radius}px at ${pointer.x - box.left}px ${pointer.y - box.top}px, ${stops})`;
        });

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

    window.addEventListener('pointermove', (event) => {
        if (!mouse.matches || !event.isPrimary || event.pointerType !== 'mouse') return;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.present = true;
        scheduleUpdate();
    }, { passive: true });
    const leave = () => { pointer.present = false; scheduleUpdate(); };
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', measureLayout);
    stacked.addEventListener('change', measureLayout);
    staticPortrait.addEventListener('change', measureLayout);
    motion.addEventListener('change', scheduleUpdate);
    mouse.addEventListener('change', leave);
    const resize = new ResizeObserver(measureLayout);
    for (const element of [...sections, stage, introAvatar]) resize.observe(element);
    measureLayout();

    import('./macbook.js')
        .then(({ loadMacBook }) => loadMacBook(canvas))
        .then((model) => {
            drawModel = model.draw;
            memojiAnchor = model.memojiAnchor;
            // Upload geometry and textures while the canvas is still hidden
            // so the first visible scroll frame can reuse them.
            drawModel(layout.width, 0, 0);
            document.body.classList.add('has-macbook');
            scheduleUpdate();
        })
        .catch((error) => console.warn('Unable to display the MacBook model:', error));

    import('./memoji/memoji.js')
        .then(({ loadMemoji }) => {
            memojiCanvas.hidden = false;
            return loadMemoji(memojiCanvas);
        })
        .then((model) => {
            memoji = model;
            introAvatar.classList.add('has-memoji');
            scheduleUpdate();
        })
        .catch((error) => {
            memojiCanvas.hidden = true;
            console.warn('Unable to display the 3D Memoji:', error);
        });
}
