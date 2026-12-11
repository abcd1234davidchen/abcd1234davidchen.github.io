import * as THREE from 'three';
import { makeMeshGeometry } from './mesh.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const faces = {
  neutral: {},
  softSmile: { mouthSmile_L: .35, mouthSmile_R: .35, cheekSquint_L: .09, cheekSquint_R: .09 },
  smile: { mouthSmile_L: .68, mouthSmile_R: .68, cheekSquint_L: .28, cheekSquint_R: .28, jawOpen: .08 },
  surprise: { jawOpen: .79, mouthFunnel: .30, browInnerUp: .83, browOuterUp_L: .65, browOuterUp_R: .65, eyeWide_L: .69, eyeWide_R: .69 },
  pout: { mouthPucker: .82, mouthFrown_L: .32, mouthFrown_R: .32, browInnerUp: .42 },
  wink: { eyeBlink_R: 1, cheekSquint_R: .17, mouthSmile_L: .84, mouthSmile_R: .51, jawOpen: .11 },
  tongue: { jawOpen: .49, tongueOut: .85, mouthSmile_L: .55, mouthSmile_R: .55, browOuterUp_L: .27 }
};

function srgb(channels) {
  return new THREE.Color().setRGB(...channels, THREE.SRGBColorSpace);
}

function skinSurface(channels) {
  const color = srgb(channels);
  // Start from the exported palette. Correct the renderer's warmer result
  // in the skin material rather than changing the lights or the asset.
  color.r *= 1.095;
  color.g *= .994;
  color.b *= 1.045;
  color.multiplyScalar(.95);
  return { color, roughness: .63, specularIntensity: .52, specularColor: 0xffe8da };
}

function skinMaterial(palette, lips, brows, ao, lashClosure) {
  const material = new THREE.MeshPhysicalMaterial({
    ...skinSurface(palette.skin), aoMap: ao, aoMapIntensity: .77
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.lips = { value: lips };
    shader.uniforms.lashClosure = { value: lashClosure };
    shader.uniforms.brows = { value: brows };
    shader.uniforms.browTint = { value: srgb(palette.brows) };
    shader.uniforms.lipTint = { value: srgb(palette.lips) };
    shader.vertexShader = 'attribute float lidRim; varying vec2 faceUV; varying vec2 lidMark;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n lidMark = vec2(position.x, lidRim);');
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n faceUV = uv;');
    shader.fragmentShader = 'varying vec2 faceUV; varying vec2 lidMark; uniform vec2 lashClosure; uniform sampler2D lips; uniform sampler2D brows; uniform vec3 browTint; uniform vec3 lipTint;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 lipUV = (faceUV - vec2(0.25, 0.5)) * 2.0;
      vec2 mouth = texture2D(lips, lipUV).rg;
      diffuseColor.rgb = mix(diffuseColor.rgb, lipTint, mouth.r * .70);
      diffuseColor.rgb = mix(diffuseColor.rgb, lipTint * vec3(.72, .65, .7), mouth.g * .55);

      float browMask = 0.0;
      float mirroredU = min(faceUV.x, 1.0 - faceUV.x);
      vec2 browUV = vec2(mirroredU, faceUV.y) * 4.0 - 1.0;
      if (all(greaterThan(browUV, vec2(0.0))) && all(lessThan(browUV, vec2(1.0)))) {
        browMask = 1.0 - texture2D(brows, browUV).r;
        diffuseColor.rgb = mix(diffuseColor.rgb, browTint, browMask);
      }

      // Shade only the actual upper-rim vertices. The lower rim meets this
      // edge when closed, so the lash and seam cannot draw two separate arcs.
      float shut = smoothstep(.81, .985, lidMark.x < 0.0 ? lashClosure.x : lashClosure.y);
      float width = clamp(fwidth(lidMark.y) * .74, .03, .21);
      float line = smoothstep(.82 - width, .82 + width, lidMark.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .036, .026), shut * line * .86);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(mix(roughnessFactor, .50, mouth.r), .88, browMask);
    `);
  };
  return material;
}

function eyeMaterial(eyeColor, irisRotation) {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xfff7ed, roughness: .68, specularIntensity: 0
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.irisTone = { value: srgb(eyeColor) };
    shader.uniforms.irisRotation = { value: irisRotation };
    shader.vertexShader = 'varying vec3 eyePoint;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n eyePoint = position;');
    shader.fragmentShader = 'varying vec3 eyePoint; uniform vec3 irisTone; uniform mat3 irisRotation;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float catchlight = 0.0;
      vec3 irisPoint = irisRotation * eyePoint;
      if (irisPoint.z > 0.0) {
        vec2 p = (irisPoint.xy - vec2(0.0, -.035)) / 1.49;
        float radius = length(p);
        float theta = atan(p.y, p.x);
        float fiber = .52 + .13 * sin(theta * 33.0) + .09 * sin(theta * 61.0 + radius * 10.0);
        vec3 iris = mix(irisTone * mix(2.5, 4.8, fiber), vec3(.19, .135, .067), .39);
        iris = mix(iris, vec3(.047, .031, .018), smoothstep(.82, 1.0, radius));
        iris = mix(vec3(.007, .007, .006), iris, smoothstep(.60, .65, radius));
        diffuseColor.rgb = mix(iris, diffuseColor.rgb, smoothstep(.97, 1.02, radius));
        catchlight = 1.0 - smoothstep(.14, .18, length(p - vec2(-.25, .27)));
      }
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.25) * catchlight;
    `);
  };
  return material;
}

export async function loadMemoji(canvas) {
  const base = new URL('./model/', import.meta.url);
  const response = await fetch(new URL('memoji.json', base));
  if (!response.ok) throw new Error(`Memoji model returned HTTP ${response.status}`);
  const textureLoader = new THREE.TextureLoader();
  const [{ meshes: pack, palette }, lips, brows, ao, lashes, hairAO] = await Promise.all([
    response.json(),
    ...['lips', 'personal-brows', 'personal-skin-ao', 'lashes', 'personal-hair-ao'].map(async name => {
      const texture = await textureLoader.loadAsync(new URL(`${name}.png`, base).href);
      texture.flipY = false;
      texture.anisotropy = 4;
      return texture;
    })
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const cameraDistance = 94;
  const camera = new THREE.PerspectiveCamera(25, 1, 1, 220);
  camera.position.set(0, 14.0, cameraDistance);
  camera.lookAt(0, 13.5, 0);

  scene.add(new THREE.HemisphereLight(0xfff6f0, 0xbca18c, 1.05));
  // Several nearby directions approximate a broad source, with the center
  // slightly above and to the viewer's left instead of a strong edge light.
  function light(color, intensity, position) {
    const source = new THREE.DirectionalLight(color, intensity);
    source.position.set(...position);
    scene.add(source);
  }
  light(0xfff2e7, 1.15, [-8, 27, 42]);
  light(0xfff7f1, .49, [18, 16, 37]);
  light(0xffecd9, .34, [-25, 14, 32]);
  light(0xffeee1, .32, [10, 23, -18]);

  const head = new THREE.Group();
  head.position.y = 5;
  scene.add(head);
  const deformers = [];

  function addMesh(name, parent, material, origin, smooth = false) {
    const { geometry, pose } = makeMeshGeometry(pack[name], origin, smooth, name === 'head' || name === 'eyelashes', name === 'head');
    if (pose) deformers.push(pose);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  const headOrigin = [0, 5, 0];
  const lashClosure = new THREE.Vector2();
  addMesh('head', head, skinMaterial(palette, lips, brows, ao, lashClosure), headOrigin, true);
  const lashMesh = addMesh('eyelashes', head, new THREE.MeshStandardMaterial({
    color: 0x302222, alphaMap: lashes, alphaTest: .40, alphaToCoverage: true,
    side: THREE.DoubleSide, roughness: .85,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2
  }), headOrigin, true);
  lashMesh.material.onBeforeCompile = shader => {
    shader.uniforms.lashClosure = { value: lashClosure };
    shader.vertexShader = 'varying float lashSide;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n lashSide = position.x;');
    shader.fragmentShader = 'varying float lashSide; uniform vec2 lashClosure;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
      #include <alphamap_fragment>
      float shut = smoothstep(.77, .965, lashSide < 0.0 ? lashClosure.x : lashClosure.y);
      diffuseColor.a *= (1.0 - shut);
    `);
  };
  const teeth = new THREE.MeshStandardMaterial({ color: 0xfbeed5, roughness: .49 });
  addMesh('teeth_standardUpperTeeth', head, teeth, headOrigin);
  addMesh('teeth_standardLowerTeeth', head, teeth, headOrigin);
  const shadowedTongue = new THREE.Color(0x391519);
  const exposedTongue = new THREE.Color(0xc35259);
  const tongue = new THREE.MeshStandardMaterial({ color: shadowedTongue, roughness: .62 });
  addMesh('tongue', head, tongue, headOrigin);
  const eyes = [];
  for (const side of [-1, 1]) {
    const origin = [side * 3.758, 11.424, 5.111];
    const eyeCenter = new THREE.Group();
    eyeCenter.position.set(origin[0], origin[1] - headOrigin[1], origin[2]);
    head.add(eyeCenter);
    const label = side > 0 ? 'L' : 'R';
    const name = label + '_eye';
    const rotation = new THREE.Matrix3();
    addMesh(name, eyeCenter, eyeMaterial(pack[name].color, rotation), origin);
    eyes.push({ side, label, rotation, center: eyeCenter, restDepth: origin[2] });
  }

  const hair = new THREE.MeshStandardMaterial({
    color: srgb(palette.hair), roughness: .74, aoMap: hairAO, aoMapIntensity: .52
  });
  const sideburns = new THREE.MeshStandardMaterial({
    color: srgb(palette.hair), roughness: .75
  });
  for (const name of Object.keys(pack)) {
    if (name.startsWith('hair_')) addMesh(name, head, hair, headOrigin, true);
    if (name.startsWith('sideburns_')) addMesh(name, head, sideburns, headOrigin, true);
  }

  addMesh('eyewear_semirimless_wire', head, new THREE.MeshStandardMaterial({
    color: srgb(pack.eyewear_semirimless_wire.color), metalness: .42, roughness: .3
  }), headOrigin, true);
  addMesh('eyewear_semirimless_lenz', head, new THREE.MeshPhysicalMaterial({
    color: 0xf9f7ff, roughness: .14, transparent: true, opacity: .094, depthWrite: false
  }), headOrigin, true);

  const target = new THREE.Vector2();
  const gaze = new THREE.Vector2();
  const eyeGaze = new THREE.Vector2();
  const eyeAngles = new THREE.Euler(0, 0, 0, 'YXZ');
  const eyeTransform = new THREE.Matrix4();
  const selected = 'softSmile';
  const current = { ...faces[selected] };
  const faceKeys = new Set(Object.values(faces).flatMap(Object.keys));
  let blinkAt = -Infinity;
  let nextBlink = performance.now() + 4200;
  let previous = performance.now();
  let lastPose = {};

  function blink() {
    blinkAt = performance.now();
    nextBlink = blinkAt + 3700 + Math.random() * 2800;
  }

  function resize() {
    const width = canvas.offsetWidth, height = canvas.offsetHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(17.5, 12.5 / aspect);
    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight / cameraDistance));
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  let running = true;
  function render(now) {
    const dt = Math.min((now - previous) / 1000, .05);
    previous = now;
    const alpha = reducedMotion.matches ? 1 : 1 - Math.exp(-10 * dt);
    gaze.lerp(target, alpha);
    head.rotation.set(gaze.y * .19, gaze.x * .32, -gaze.x * .035, 'YXZ');
    // The eyes lead the head, while their extra rotation tapers near the
    // ends of travel so the far pupil stays visible under the eyelid.
    eyeGaze.lerp(target, reducedMotion.matches ? 1 : 1 - Math.exp(-23 * dt));
    const eyeRange = Math.max(1, eyeGaze.length());
    const pitchLimit = eyeGaze.y < 0 ? .095 : .125;
    const gazeX = eyeGaze.x / eyeRange;
    const gazeY = eyeGaze.y / eyeRange;
    const yaw = gazeX * (.175 - .035 * Math.abs(gazeX));
    for (const eye of eyes) {
      const inward = gazeX * eye.side < 0;
      eyeAngles.set(gazeY * pitchLimit, yaw * (inward ? .70 : 1), 0);
      eye.rotation.setFromMatrix4(eyeTransform.makeRotationFromEuler(eyeAngles)).transpose();
    }

    if (!reducedMotion.matches && now >= nextBlink) blink();
    // A quick close, a brief full closure, and a slower reopen. Keep the
    // scripted wink separate so blinking does not reopen an already shut eye.
    const sinceBlink = now - blinkAt;
    const closure = THREE.MathUtils.smoothstep(sinceBlink, 0, 71)
      * (1 - THREE.MathUtils.smoothstep(sinceBlink, 99, 223));
    for (const key of faceKeys) current[key] = THREE.MathUtils.lerp(current[key] ?? 0, faces[selected][key] ?? 0, alpha);
    const weights = { ...current };
    // Give the neutral gaze the native reference's narrower opening without
    // baking the lid position into the model or suppressing surprise/blink.
    for (const { side, label } of eyes) {
      const blinkKey = 'eyeBlink_' + label;
      const rest = .085 * (1 - (current['eyeWide_' + label] ?? 0));
      weights[blinkKey] = Math.max(current[blinkKey] ?? 0, rest + (1 - rest) * closure);
      // Use the exported eyelid/lash shapes as the iris moves, not just a
      // sliding texture under a fixed opening. Let blinking take precedence.
      const open = .74 * (1 - weights[blinkKey]);
      const outward = gazeX * side;
      weights['eyeLookIn_' + label] = Math.max(0, -outward) * open;
      weights['eyeLookOut_' + label] = Math.max(0, outward) * open;
      weights['eyeLookUp_' + label] = Math.max(0, -gazeY) * open;
      weights['eyeLookDown_' + label] = Math.max(0, gazeY) * open;
    }
    lashClosure.set(weights.eyeBlink_R, weights.eyeBlink_L);
    // As the lids meet, recess only that eyeball so its bright edge
    // cannot poke through the seam; the other eye keeps tracking normally.
    for (const { label, center, restDepth } of eyes) {
      center.position.z = restDepth - .32 * THREE.MathUtils.smoothstep(weights['eyeBlink_' + label], .68, 1);
    }
    if (Object.keys(weights).some(key => Math.abs(weights[key] - (lastPose[key] ?? 0)) > .002)) {
      for (const deform of deformers) deform(weights);
      tongue.color.copy(shadowedTongue).lerp(exposedTongue, weights.tongueOut ?? 0);
      lastPose = weights;
    }
    renderer.render(scene, camera);
  }
  render(performance.now());
  renderer.setAnimationLoop(render);

  return {
    // Gaze in -1..1 on each axis; positive x looks right, positive y looks down.
    setTarget(x, y) { target.set(THREE.MathUtils.clamp(x, -1, 1), THREE.MathUtils.clamp(y, -1, 1)); },
    setRunning(value) {
      if (running === value) return;
      running = value;
      previous = performance.now();
      renderer.setAnimationLoop(running ? render : null);
    },
    blink,
    resize
  };
}
