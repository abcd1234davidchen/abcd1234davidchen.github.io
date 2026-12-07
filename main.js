document.addEventListener('DOMContentLoaded', () => {
    const introAvatar = document.querySelector('#avatar-1');
    const sections = [...document.querySelectorAll('.info-content')];
    const [, about, work] = sections;
    const sectionLinks = document.querySelectorAll('.section-nav a');
    const canvas = document.querySelector('.laptop-model');
    const stage = introAvatar.parentElement;
    const stacked = window.matchMedia('(max-width: 768px), (max-width: 1050px) and (orientation: portrait)');
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
    let drawModel;
    let memojiAnchor;
    let scheduled = false;

    const clamp = (value) => Math.max(0, Math.min(1, value));
    const ease = (value) => {
        const t = clamp(value);
        return t * t * (3 - 2 * t);
    };

    function updateLaptop(current) {
        if (!drawModel) return;

        const height = window.innerHeight;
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
        const openingStart = aboutAnchor + (height - aboutAnchor) * .42;
        const arrival = ease((height - aboutTop) / (height - openingStart));
        const opening = animated
            ? ease((openingStart - aboutTop) / (openingStart - aboutAnchor))
            : Number(current > 0);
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
        const croppedHeight = Math.max(0, top + slot.width * .8 - clipBottom);
        introAvatar.style.opacity = 1 - turn;
        canvas.hidden = lift === 0;
        canvas.style.width = `${slot.width}px`;
        canvas.style.transform = `translate3d(${slot.left}px, ${top}px, 0)`;
        canvas.style.clipPath = `inset(0 0 ${croppedHeight}px 0)`;
        if (!canvas.hidden) drawModel(slot.width, opening, turn);
        const memojiEdge = memojiAnchor * slot.width * .8 + 16;
        const laptopAvatarEdge = slot.top + memojiEdge;
        // The existing transform anchors the image at 68%; its visible center is near 47%.
        const introAvatarEdge = height / 2 + introAvatar.offsetHeight * .21;
        const avatarEdge = stacked.matches ? laptopAvatarEdge
            : introAvatarEdge + (laptopAvatarEdge - introAvatarEdge) * lift;
        introAvatar.style.setProperty('--memoji-edge', `${avatarEdge}px`);
    }

    function update() {
        scheduled = false;
        const header = drawModel && stacked.matches ? stage.clientHeight : 0;
        const center = (window.innerHeight + header) / 2;
        const current = sections.reduce((active, section, index) => section.getBoundingClientRect().top <= center ? index : active, 0);
        introAvatar.classList.toggle('active', Boolean(drawModel) || current === 0);
        sectionLinks.forEach((link, index) => {
            if (index === current) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
        updateLaptop(current);
    }

    function scheduleUpdate() {
        if (scheduled) return;
        scheduled = true;
        window.requestAnimationFrame(update);
    }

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
});
