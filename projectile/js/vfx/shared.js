// 表示中の部品の一覧と、素材

export const activeProjectiles = [];
export const activeRings = [];
export const activeFlashes = [];
export const activeParticles = [];

export const tmpPerpA = new THREE.Vector3();
export const tmpPerpB = new THREE.Vector3();

export const UP_AXIS = new THREE.Vector3(0, 1, 0);
export const X_AXIS = new THREE.Vector3(1, 0, 0);

export function createVfxMaterial(colorHex, opacity, useDither, doubleSide) {
  const clampedOpacity = Math.max(0, Math.min(1, opacity));
  const side = doubleSide ? THREE.DoubleSide : THREE.FrontSide;
  if (!useDither) {
    return new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: clampedOpacity,
      depthWrite: false,
      side
    });
  }

  const c = new THREE.Color(colorHex);
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(c.r, c.g, c.b) },
      uOpacity: { value: clampedOpacity }
    },
    vertexShader: `
            varying vec4 vClipPos;
            void main() {
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              vClipPos = projectionMatrix * mvPosition;
              gl_Position = vClipPos;
            }
          `,
    fragmentShader: `
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec4 vClipPos;

            float bayer4x4(vec2 pos) {
              vec2 p = floor(mod(pos, 4.0));
              int x = int(p.x);
              int y = int(p.y);
              int idx = y * 4 + x;
              if (idx == 0)  return 0.5 / 16.0;
              if (idx == 1)  return 8.5 / 16.0;
              if (idx == 2)  return 2.5 / 16.0;
              if (idx == 3)  return 10.5 / 16.0;
              if (idx == 4)  return 12.5 / 16.0;
              if (idx == 5)  return 4.5 / 16.0;
              if (idx == 6)  return 14.5 / 16.0;
              if (idx == 7)  return 6.5 / 16.0;
              if (idx == 8)  return 3.5 / 16.0;
              if (idx == 9)  return 11.5 / 16.0;
              if (idx == 10) return 1.5 / 16.0;
              if (idx == 11) return 9.5 / 16.0;
              if (idx == 12) return 15.5 / 16.0;
              if (idx == 13) return 7.5 / 16.0;
              if (idx == 14) return 13.5 / 16.0;
              return 5.5 / 16.0;
            }

            void main() {
              vec2 ndc = vClipPos.xy / max(vClipPos.w, 0.0001);
              vec2 screenPx = (ndc * 0.5 + 0.5) * vec2(1280.0, 720.0);
              #ifdef GL_FRAGMENT_PRECISION_HIGH
                screenPx = gl_FragCoord.xy;
              #endif
              if (uOpacity - bayer4x4(screenPx) < 0.0) discard;
              gl_FragColor = vec4(uColor, 1.0);
            }
          `,
    side
  });
}

// マテリアルの不透明度・ディザ閾値を更新する
export function setMaterialAlpha(mat, alpha) {
  if (!mat) return;
  const clamped = Math.max(0, Math.min(1, alpha));
  if (mat.uniforms && mat.uniforms.uOpacity) {
    mat.uniforms.uOpacity.value = clamped;
  } else {
    mat.opacity = clamped;
  }
}

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
