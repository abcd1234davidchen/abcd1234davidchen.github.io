export function enhanceScene(staticPortrait) {
    const introAvatar = document.querySelector('#avatar-1');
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
    const pointer = { x: 0, y: 0, present: false };

    const clamp = (value) => Math.max(0, Math.min(1, value));
    const ease = (value) => {
        const t = clamp(value);
        return t * t * (3 - 2 * t);
    };

    function measureLayout() {
        const height = window.innerHeight;
        const rail = stage.getBoundingClientRect();
        const width = Math.min(rail.width, height * .84);
        layout = {
            height, width,
            left: rail.left + (rail.width - width) / 2,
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
            memoji?.setRunning(false);
            return;
        }
        const { height, aboutTop, workTop } = layout;
        const approach = clamp((height + window.scrollY - aboutTop) / height);
        const turn = ease((.85 - (workTop - window.scrollY) / height) / .48);
        memoji?.setRunning(drawModel ? turn < 1 : approach < 1);
        if (drawModel) updateLaptop(approach, turn);
        updatePointer();
    }

    function updateLaptop(approach, turn) {
        const { width, left, top, height } = layout;
        const lift = ease(approach / .8);
        const opening = ease((approach - .15) / .85);
        const laptopTop = top + height * .14 * (1 - turn);
        const anchor = laptopTop + memojiAnchor * width * .8 + 16;
        introAvatar.style.opacity = 1 - turn;
        introAvatar.style.setProperty('--decoration', 1 - ease(approach * 2));
        introAvatar.style.setProperty('--memoji-offset',
            `calc(${height / 2 + (anchor - height / 2) * lift}px - ${50 + 18 * lift}%)`);
        canvas.hidden = lift === 0;
        if (lift === 0) return;

        canvas.style.transform = `translate3d(${left}px, ${laptopTop + (height - laptopTop) * (1 - lift)}px, 0)`;
        drawModel(width, opening, turn);
    }

    function updatePointer() {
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
        if (staticPortrait.matches || !event.isPrimary || event.pointerType !== 'mouse') return;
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
    staticPortrait.addEventListener('change', measureLayout);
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
