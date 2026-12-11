export function enhanceScene(staticPortrait) {
    const introAvatar = document.querySelector('#avatar-1');
    const headings = document.querySelectorAll('#intro-heading, .section-heading');
    const sections = [...document.querySelectorAll('.info-content')];
    const [, about, work] = sections;
    const canvas = document.querySelector('.laptop-model');
    const stage = introAvatar.parentElement;
    const memojiCanvas = document.querySelector('.memoji-canvas');
    let drawModel;
    let memojiAnchor;
    let memoji;
    let scheduled = false;
    let layout;
    const pointer = { x: 0, y: 0, present: false, touch: false };

    const clamp = (value) => Math.max(0, Math.min(1, value));
    const ease = (value) => {
        const t = clamp(value);
        return t * t * (3 - 2 * t);
    };

    function measureLayout() {
        const height = window.innerHeight;
        const rail = stage.getBoundingClientRect();
        const poster = stage.parentElement.getBoundingClientRect();
        const startY = poster.top + window.scrollY + poster.height / 2;
        const width = Math.min(window.innerWidth * .4, 600, height * .84);
        const center = about.getBoundingClientRect().right - Math.min(window.innerWidth * .2, 300);
        const shift = center - (rail.left + rail.width / 2);
        layout = {
            height, width, startY,
            left: center - width / 2, shift,
            top: (height - width * .8) / 2,
            aboutTop: about.getBoundingClientRect().top + window.scrollY,
            workTop: work.getBoundingClientRect().top + window.scrollY,
        };
        canvas.style.width = `${width}px`;
        scheduleUpdate();
    }

    function update() {
        scheduled = false;
        if (staticPortrait.matches) {
            for (const heading of headings) heading.style.scale = '';
            pointer.present = false;
            memoji?.setRunning(false);
            return;
        }
        const { height, aboutTop, workTop } = layout;
        const approach = clamp((height + window.scrollY - aboutTop) / height);
        const turn = ease((.85 - (workTop - window.scrollY) / height) / .48);
        memoji?.setRunning(drawModel ? turn < 1 : approach < 1);
        if (drawModel) updateLaptop(approach, turn);
        updatePointer(approach);
    }

    function updateLaptop(approach, turn) {
        const { width, left, top, height, startY } = layout;
        const lift = ease(approach / .8);
        const opening = ease((approach - .15) / .85);
        const laptopTop = top + height * .14 * (1 - turn);
        const anchor = laptopTop + memojiAnchor * width * .8 + 16;
        introAvatar.style.opacity = 1 - turn;
        introAvatar.style.setProperty('--shift', layout.shift * lift + 'px');
        introAvatar.style.setProperty('--tilt', 12 * (1 - lift) + 'deg');
        introAvatar.style.setProperty('--memoji-offset',
            `calc(${startY + (anchor - startY) * lift}px - ${50 + 18 * lift}%)`);
        canvas.hidden = lift === 0;
        if (lift === 0) return;

        canvas.style.transform = `translate3d(${left}px, ${laptopTop + (height - laptopTop) * (1 - lift)}px, 0)`;
        drawModel(width, opening, turn);
    }

    function updatePointer(approach) {
        const stretch = clamp(pointer.x / innerWidth) * .18;
        const lift = (1 - 2 * clamp(pointer.y / innerHeight)) * .24;
        for (const heading of headings) {
            // Only the name returns to its resting shape during the split.
            const strength = heading.id === 'intro-heading' ? 1 - ease(approach) : 1;
            heading.style.scale = pointer.present && strength
                ? `${1 + stretch * strength} ${1 + lift * strength}`
                : '';
        }

        if (memoji) {
            const box = introAvatar.getBoundingClientRect();
            // Give a finger room to travel across the tablet before the gaze saturates.
            const rangeX = pointer.touch ? innerWidth * .75 : box.width * .39;
            const rangeY = pointer.touch ? innerHeight * .55 : box.height * .47;
            const x = pointer.present ? (pointer.x - (box.left + box.width / 2)) / rangeX : 0;
            const y = pointer.present ? (pointer.y - (box.top + box.height / 2)) / rangeY : 0;
            memoji.setTarget(x, y);
        }
    }

    function scheduleUpdate() {
        if (scheduled) return;
        scheduled = true;
        window.requestAnimationFrame(update);
    }

    function track(point, touch) {
        pointer.x = point.clientX;
        pointer.y = point.clientY;
        pointer.touch = touch;
        pointer.present = true;
        scheduleUpdate();
    }

    const leave = () => { pointer.present = false; scheduleUpdate(); };
    window.addEventListener('pointermove', (event) => {
        if (!staticPortrait.matches && event.isPrimary && event.pointerType === 'mouse') {
            track(event, false);
        }
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', (event) => {
        if (event.pointerType === 'mouse') leave();
    });

    // Native scrolling can cancel pointer events. Passive touch listeners
    // keep following one finger without taking over scrolling or pinch zoom.
    function followTouch(event) {
        if (staticPortrait.matches) return;
        if (event.touches.length !== 1) return leave();
        track(event.touches[0], true);
    }
    window.addEventListener('touchstart', followTouch, { passive: true });
    window.addEventListener('touchmove', followTouch, { passive: true });
    window.addEventListener('touchend', leave, { passive: true });
    window.addEventListener('touchcancel', leave, { passive: true });
    window.addEventListener('blur', leave);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', measureLayout);
    staticPortrait.addEventListener('change', measureLayout);
    const resize = new ResizeObserver(measureLayout);
    for (const element of [...sections, stage, introAvatar]) resize.observe(element);
    measureLayout();

    // Fetch geometry while the browser resolves Three.js and its loader.
    Promise.all([
        import('./macbook.js'),
        fetch(new URL('./src/macbook.glb', import.meta.url)).then(response => {
            if (!response.ok) throw new Error(`MacBook model returned HTTP ${response.status}`);
            return response.arrayBuffer();
        }),
    ])
        .then(([{ loadMacBook }, data]) => loadMacBook(canvas, data))
        .then((model) => {
            drawModel = model.draw;
            memojiAnchor = model.memojiAnchor;
            // Upload geometry and textures while the canvas is still hidden
            // so the first visible scroll frame can reuse them.
            drawModel(layout.width, 0, 0);
            document.body.classList.add('has-macbook');
            scheduleUpdate();
        })
        .catch((error) => {
            document.body.classList.add('static-scene');
            console.warn('Unable to display the MacBook model:', error);
        });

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
