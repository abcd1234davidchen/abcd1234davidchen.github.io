import * as THREE from 'three';
import { USDLoader } from 'three/addons/loaders/USDLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const baseAnchor = .73;

async function loadContributionTexture() {
    const endpoint = 'https://github-contributions-api.jogruber.de/v4/abcd1234davidchen?y=last';
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(3500) });
    if (!response.ok) throw new Error(`Contribution API returned ${response.status}`);
    const { contributions } = await response.json();
    const dates = contributions.map(({ date, level }) => [Date.parse(date), level]);
    const latest = Math.max(...dates.map(([date]) => date));
    if (!Number.isFinite(latest)) throw new Error('Missing contribution dates');

    const levels = new Map(dates);
    const dayMs = 86400000;
    const start = latest - (new Date(latest).getUTCDay() + 70) * dayMs;
    const colors = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'];
    const image = document.createElement('canvas');
    image.width = 1100;
    image.height = 700;
    const context = image.getContext('2d');
    context.fillStyle = '#0d1117';
    context.fillRect(0, 0, image.width, image.height);

    for (let day = 0; day < 77; day++) {
        const color = colors[levels.get(start + day * dayMs)];
        if (!color) continue;
        context.fillStyle = color;
        context.beginPath();
        context.roundRect(Math.floor(day / 7) * 100 + 2, (day % 7) * 100 + 2, 96, 96, 6);
        context.fill();
    }
    return new THREE.CanvasTexture(image);
}

export async function loadMacBook(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const environment = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(environment).texture;
    environment.dispose();
    pmrem.dispose();

    const source = new URL('./src/macbook-pro-14-in-silver-variant.usdz', import.meta.url);
    const liveTexture = loadContributionTexture().catch(() => null);
    let display;
    let hinge;
    try {
        const model = await new USDLoader().loadAsync(source.href);
        // The USDZ's lid pivot is a separate transform from the keyboard chassis.
        hinge = model.getObjectByName('OcueMWjNdolatpO');
        if (!hinge) throw new Error('The MacBook model is missing its lid pivot');
        display = hinge.getObjectByName('TqWsnNZeaiebqoe');
        const bounds = new THREE.Box3().setFromObject(model);
        model.scale.multiplyScalar(31.214 / bounds.getSize(new THREE.Vector3()).x);
        scene.add(model);
    } catch (error) {
        scene.environment.dispose();
        renderer.dispose();
        throw error;
    }

    const openAngle = hinge.rotation.x;
    const camera = new THREE.OrthographicCamera(-24, 24, 19.2, -19.2, .1, 220);
    const base = new THREE.Vector3();
    const up = new THREE.Vector3();
    let lastWidth;
    let lastOpening;
    let lastTurn;

    function positionCamera(opening, turn) {
        hinge.rotation.x = openAngle * opening;
        const azimuth = THREE.MathUtils.degToRad(180 + 146 * turn);
        const elevation = THREE.MathUtils.degToRad(1 + 3 * opening + 5 * turn);
        const targetY = 1 + 7 * opening;
        const distance = 95 * Math.cos(elevation);
        camera.position.set(distance * Math.sin(azimuth), targetY + 95 * Math.sin(elevation), -3 + distance * Math.cos(azimuth));
        camera.lookAt(0, targetY, -3);
        camera.updateMatrixWorld();
        // Pin the bottom of the hinge-side chassis to the same row during opening.
        base.set(0, -.94, -10.78).project(camera);
        const baseOffset = (1 - base.y) / 2 - baseAnchor;
        up.setFromMatrixColumn(camera.matrixWorld, 1);
        camera.position.addScaledVector(up, -baseOffset * (camera.top - camera.bottom));
        camera.updateMatrixWorld();
    }

    // Measure the open lid once so this anchor stays fixed throughout scrolling.
    positionCamera(1, 0);
    const lidEdge = hinge.localToWorld(new THREE.Vector3(0, .51, 21.67)).project(camera);
    const memojiAnchor = (1 - lidEdge.y) / 2;

    function draw(width, opening, turn) {
        const pixelWidth = Math.max(1, Math.round(width));
        if (lastWidth === pixelWidth && lastOpening === opening && lastTurn === turn) return;
        if (lastWidth !== pixelWidth) renderer.setSize(pixelWidth, Math.round(pixelWidth * .8), false);

        positionCamera(opening, turn);
        renderer.render(scene, camera);

        lastWidth = pixelWidth;
        lastOpening = opening;
        lastTurn = turn;
    }

    if (display?.isMesh) {
        const material = new THREE.MeshBasicMaterial({ toneMapped: false });
        display.material = material;
        const applyTexture = (texture) => {
            if (!texture) return;
            texture.colorSpace = THREE.SRGBColorSpace;
            material.map?.dispose();
            material.map = texture;
            material.needsUpdate = true;
            if (lastWidth !== undefined) renderer.render(scene, camera);
        };

        const snapshot = new URL('./src/contributions.png', import.meta.url);
        const fallback = new THREE.TextureLoader().loadAsync(snapshot.href).catch(() => null);
        let liveApplied = false;
        fallback.then((texture) => {
            if (liveApplied) texture?.dispose();
            else applyTexture(texture);
        });
        liveTexture.then((texture) => {
            if (!texture) return;
            liveApplied = true;
            applyTexture(texture);
        });
    }

    // Compile shaders during model loading, before the first scroll-driven frame.
    await renderer.compileAsync(scene, camera);
    return { draw, memojiAnchor };
}
