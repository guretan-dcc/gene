// 4x4 Bayer ディザのシェーダー(半透明を使わず、点を抜いて表現する)

const BAYER_GLSL = `
        float GetDitherThreshold(vec2 screenPosition) {
          vec2 pixel = floor(screenPosition);
          vec2 low = mod(pixel, 2.0);
          vec2 high = floor(mod(pixel, 4.0) / 2.0);
          float lowValue = 2.0 * low.x + 3.0 * low.y - 4.0 * low.x * low.y;
          float highValue = 2.0 * high.x + 3.0 * high.y - 4.0 * high.x * high.y;
          return (lowValue * 4.0 + highValue + 0.5) / 16.0;
        }
      `;

// A) ブレワイ風外殻ブラストドーム（完全不透明＋4x4 Bayerディザ Cutout・半透明なし）
// 中央面は uCenterDither の密度でドット抜きして内側コアを透かし、
// 外周フレネルリムはくっきり不透明寄りに維持。消散フェーズでそのままドット抜き消滅する
export const BOTW_SHELL_VERT = `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vOutside;
        void main() {
          // カメラが球の外なら 1(外にいるときは奥の面を描かない)
          vOutside = step(length(modelMatrix[0].xyz), distance(cameraPosition, modelMatrix[3].xyz));
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `;

export const BOTW_SHELL_FRAG = `
        uniform vec3 uRimColor;
        uniform vec3 uCoreColor;
        uniform float uDissolve;      // 0.0 = EXPAND/HOLD, 0.0 -> 1.0 = DISSOLVE消散
        uniform float uFlash;         // 起爆直後の白フラッシュ強度
        uniform float uCenterDither;  // 外殻の中央の濃さ (0.08〜0.88)
        uniform float uGlow;          // 中央の光の強さ
        uniform vec3 uLightDir;

        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vOutside;

        void main() {
          if (vWorldPos.y < -0.005) discard;
          float remain = clamp(1.0 - uDissolve, 0.0, 1.0);
          if (remain <= 0.002) discard;

          // 球の内側から見たときだけ、内面を薄く描く
          if (!gl_FrontFacing) {
            if (vOutside > 0.5) discard;
            gl_FragColor = vec4(uCoreColor * 0.75, 0.4 * remain);
            return;
          }

          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uLightDir);

          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float rimSharp = smoothstep(0.62, 0.92, 1.0 - ndv);   // 外周の明るい縁
          float rimGlow  = smoothstep(0.02, 0.85, 1.0 - ndv);   // 中央から縁へのグラデーション

          // 中央は透けて、縁に向かってなめらかに濃くなる
          float density = mix(uCenterDither, 0.97, clamp(rimSharp * 0.6 + rimGlow * 0.55, 0.0, 1.0));
          float alpha = density * mix(remain, pow(remain, 0.72), rimSharp);

          float glow = smoothstep(0.55, 1.0, ndv) * uGlow;
          alpha = clamp(max(alpha, glow * 0.9 * remain), 0.0, 1.0);

          float ndl = dot(N, L) * 0.5 + 0.5;
          vec3 body = mix(uCoreColor * 0.88, uCoreColor * 1.12, smoothstep(0.2, 0.8, ndl));
          body = mix(uCoreColor * 0.75, body, rimGlow);
          vec3 col = mix(body, uRimColor, clamp(rimSharp * 0.65 + rimGlow * rimGlow * 0.55, 0.0, 1.0));
          col = mix(col, vec3(1.0, 0.99, 0.94), clamp(uFlash * 0.65, 0.0, 0.7));

          col = mix(col, vec3(1.0, 0.96, 0.97), glow);

          gl_FragColor = vec4(col, alpha);
        }
      `;

// B) 魔法オブジェクト＆破片用 2トーンセル＋4x4 Bayer Cutout シェーダー（半透明なし）
export const CEL_CLOUD_VERT = `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vLocalY;
        void main() {
          vLocalY = position.y;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `;

export const CEL_CLOUD_FRAG = `
        uniform vec3 uLitColor;
        uniform vec3 uShadeColor;
        uniform vec3 uEmissive;
        uniform float uFade;
        uniform float uDitherScale;
        uniform float uHeightReveal; // > -0.9 のとき下から上へのBayer実体化
        uniform vec3 uLightDir;

        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vLocalY;

        ${BAYER_GLSL}

        void main() {
          float fade = clamp(uFade, 0.0, 1.0);
          if (uHeightReveal > -0.9) {
            float band = smoothstep(uHeightReveal + 0.30, uHeightReveal - 0.16, vLocalY);
            fade *= band;
          }
          if (fade <= 0.002) discard;

          if (fade < 0.995) {
            float thr = GetDitherThreshold(gl_FragCoord.xy / max(uDitherScale, 1.0));
            if (fade - thr < 0.0) discard;
          }

          vec3 N = normalize(vWorldNormal);
          vec3 L = normalize(uLightDir);
          vec3 V = normalize(cameraPosition - vWorldPos);

          float ndl = dot(N, L) * 0.5 + 0.5;
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float cel = smoothstep(0.36, 0.44, ndl);
          float softRim = pow(1.0 - ndv, 2.5) * 0.16;
          vec3 col = mix(uShadeColor, uLitColor, cel) + uEmissive + vec3(softRim);

          gl_FragColor = vec4(col, 1.0);
        }
      `;

// 光の筋用: 画面上の位置は変えずに手前の奥行きにして、外殻の点に隠れないようにする
export const RAY_VERT = `
        uniform float uWidth;
        varying vec3 vWorldPos;
        void main() {
          // normal には筋の向きが入っている。向きに直交する成分だけ縮めて細くする
          vec3 along = normal * dot(position, normal);
          vec4 wp = modelMatrix * vec4(along + (position - along) * uWidth, 1.0);
          vWorldPos = wp.xyz;
          vec3 toCamera = cameraPosition - wp.xyz;
          float distanceToCamera = length(toCamera);
          float pull = min(length(modelMatrix[0].xyz), distanceToCamera * 0.9);
          wp.xyz += toCamera / distanceToCamera * pull;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `;

export const RAY_FRAG = `
        uniform vec3 uColor;
        uniform float uFade;
        uniform float uDitherScale;
        varying vec3 vWorldPos;

        ${BAYER_GLSL}

        void main() {
          if (vWorldPos.y < 0.0) discard;
          if (uFade < GetDitherThreshold(gl_FragCoord.xy / max(uDitherScale, 1.0))) discard;
          gl_FragColor = vec4(uColor, 1.0);
        }
      `;

// C) 極細でシャープな平面地面交差リング (y = 0.025, 完全不透明＋4x4 Bayer Cutout)
export const GROUND_RING_VERT = `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `;

export const GROUND_RING_FRAG = `
        uniform vec3 uEdgeColor;
        uniform vec3 uFillColor;
        uniform float uFade;
        uniform float uFillAlpha;
        uniform float uSweep;
        uniform float uRadius;
        uniform float uLineWidth;

        varying vec2 vUv;

        void main() {
          float dist = length(vUv);
          if (dist > 1.0 || uFade <= 0.002) discard;

          // 半径に依存しない実寸メートル幅で縁を描画
          float rad = max(uRadius, 0.12);
          float distM = dist * rad;
          float fromOuter = rad - distM;
          float lw = max(uLineWidth, 0.008);

          // 外周の縁(実半径 r_ground を示す。内側はぼかして点線に見えないようにする)
          float outerLine = 1.0 - smoothstep(lw, lw * 4.0, fromOuter);
          // 外周から内側へなめらかに薄れる光
          float gradient = 0.7 * pow(smoothstep(0.3, 1.0, dist), 1.8);

          // 予兆チャージ時のスウィープ円
          float sweepFill = step(dist, uSweep) * uFillAlpha * (0.35 + 0.65 * dist);
          float sweepFront = (1.0 - smoothstep(lw * 0.5, lw * 2.0, abs(distM - uSweep * rad)))
            * step(0.03, uSweep) * step(uSweep, 0.97) * 0.95;

          float line = max(outerLine, sweepFront);
          float alpha = clamp(max(line, gradient + sweepFill) * uFade, 0.0, 1.0);
          if (alpha <= 0.004) discard;

          vec3 col = mix(uFillColor, uEdgeColor, clamp(max(line, pow(dist, 4.0) * 0.8), 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `;
