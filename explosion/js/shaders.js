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
        varying float vRadius;
        void main() {
          vRadius = length(modelMatrix[0].xyz);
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
        uniform float uCenterDither;  // 外殻中央面のディザ密度 (0.08〜0.88)
        uniform float uDitherScale;
        uniform float uGlow;          // 中央の光の強さ
        uniform vec3 uLightDir;
        uniform float uLineWidth;     // 地面との交わりの線の太さ(m)。0で非表示

        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vRadius;

        ${BAYER_GLSL}

        void main() {
          if (vWorldPos.y < -0.005) discard;
          float remain = clamp(1.0 - uDissolve, 0.0, 1.0);
          if (remain <= 0.002) discard;

          float thr = GetDitherThreshold(gl_FragCoord.xy / max(uDitherScale, 1.0));

          // 奥の面は濃い色で、手前と点がずれるように抜く
          if (!gl_FrontFacing) {
            float backThr = GetDitherThreshold(gl_FragCoord.xy / max(uDitherScale, 1.0) + vec2(2.0, 2.0));
            // 地面に近いほど薄くして、地面との境目が出ないようにする
            float soft = smoothstep(0.0, vRadius * 0.55, vWorldPos.y);
            if (0.6 * remain * soft < backThr) discard;
            gl_FragColor = vec4(uCoreColor * 0.65, 1.0);
            return;
          }

          // 地面との交わりの線(手前の面だけ。奥の面には境界を描かない)
          // 点を抜くと点線に見えるので、実線のまま色を本体寄りにして薄く見せる
          if (vWorldPos.y < uLineWidth) {
            if (pow(remain, 0.72) < thr) discard;
            gl_FragColor = vec4(mix(uCoreColor, uRimColor, 0.4), 1.0);
            return;
          }

          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uLightDir);

          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float rimSharp = smoothstep(0.56, 0.78, 1.0 - ndv);
          float rimGlow  = pow(1.0 - ndv, 2.1);

          // 中央面は uCenterDither の密度でドット抜きして内側を透かし、外周リムはくっきり維持
          float holdDensity = mix(uCenterDither, 0.99, clamp(rimSharp * 0.95 + rimGlow * 0.28, 0.0, 1.0));
          float mask = clamp(holdDensity * mix(remain, pow(remain, 0.72), rimSharp), 0.0, 1.0);

          float glow = smoothstep(0.72, 1.0, ndv) * uGlow;
          mask = max(mask, glow * 0.9);
          if (mask - thr < 0.0) discard;

          float ndl = dot(N, L) * 0.5 + 0.5;
          vec3 body = mix(uCoreColor * 0.88, uCoreColor * 1.12, smoothstep(0.32, 0.62, ndl));
          vec3 col = mix(body, uRimColor, clamp(rimSharp * 0.94 + rimGlow * 0.34, 0.0, 1.0));
          col = mix(col, vec3(1.0, 0.99, 0.94), clamp(uFlash * 0.65, 0.0, 0.7));

          col = mix(col, vec3(1.0, 0.96, 0.97), glow);

          gl_FragColor = vec4(col, 1.0);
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
          // 球と同じ順に点を打つと球の点を上書きするので、逆の順(球が空けている点から)に打つ
          if (uFade < 1.0 - GetDitherThreshold(gl_FragCoord.xy / max(uDitherScale, 1.0))) discard;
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
        uniform float uDitherScale;
        uniform float uRadius;
        uniform float uLineWidth;

        varying vec2 vUv;

        ${BAYER_GLSL}

        void main() {
          float dist = length(vUv);
          if (dist > 1.0 || uFade <= 0.002) discard;

          // 半径に依存しない実寸メートル幅で極細ラインを描画
          float rad = max(uRadius, 0.12);
          float distM = dist * rad;
          float fromOuter = rad - distM;
          float lw = max(uLineWidth, 0.008);

          // 外周の極細実線リング（実半径 r_ground を正確にマーキング）
          float outerLine = step(abs(fromOuter - lw * 0.5), lw * 0.5);
          // 予兆チャージ時のスウィープ円（ディザ密度として扱う）
          float sweepFill = step(dist, uSweep) * uFillAlpha * (0.35 + 0.65 * dist);
          float sweepFront = step(abs(distM - uSweep * rad), lw * 0.55) * step(0.03, uSweep) * step(uSweep, 0.97) * 0.95;

          float density = clamp((outerLine + sweepFill + sweepFront) * uFade, 0.0, 1.0);
          if (density <= 0.004) discard;

          if (density < 0.995) {
            float thr = GetDitherThreshold(gl_FragCoord.xy / max(uDitherScale, 1.0));
            if (density - thr < 0.0) discard;
          }

          vec3 col = mix(uFillColor, uEdgeColor, clamp(outerLine + sweepFront, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `;
