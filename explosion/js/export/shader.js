// 外殻のシェーダー(Built-in RP)
import { state, getPalette } from '../config.js';

export function buildUnityShaderExport() {
  const pal = getPalette();
  const cRim = new THREE.Color(pal.rim);
  const cCore = new THREE.Color(pal.shellCore);
  return `Shader "MyWorld/BotwReadableExplosionShell" {
    Properties {
        _RimColor ("Crisp Fresnel Rim Color", Color) = (${cRim.r.toFixed(3)}, ${cRim.g.toFixed(3)}, ${cRim.b.toFixed(3)}, 1)
        _CoreColor ("Shell Body Color", Color) = (${cCore.r.toFixed(3)}, ${cCore.g.toFixed(3)}, ${cCore.b.toFixed(3)}, 1)
        _CenterDither ("Center Bayer Dither Density", Range(0.05, 1.0)) = ${state.centerDither.toFixed(2)}
        _Dissolve ("Dissolve Progress (0 = Hold, 1 = Gone)", Range(0, 1)) = 0.0
        _Flash ("Initial Flash Boost", Range(0, 1)) = 0.0
        _IntersectWidth ("Ground/Wall Depth Intersection Line", Range(0, 0.5)) = 0.055
    }

    SubShader {
        // 完全不透明カットアウト (アルファブレンド半透明なし・MagicObjectFade.shader 準拠)
        Tags { "RenderType" = "TransparentCutout" "Queue" = "AlphaTest" "IgnoreProjector" = "True" }
        LOD 200
        Cull Back
        ZWrite On

        Pass {
            Name "FORWARD"
            Tags { "LightMode" = "ForwardBase" }

            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #pragma multi_compile_instancing
            #pragma multi_compile_fog
            #include "UnityCG.cginc"

            UNITY_DECLARE_DEPTH_TEXTURE(_CameraDepthTexture);

            struct appdata {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct v2f {
                float4 pos       : SV_POSITION;
                float3 worldNrm  : TEXCOORD0;
                float3 worldPos  : TEXCOORD1;
                float4 screenPos : TEXCOORD2;
                UNITY_FOG_COORDS(3)
                UNITY_VERTEX_INPUT_INSTANCE_ID
                UNITY_VERTEX_OUTPUT_STEREO
            };

            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(fixed4, _RimColor)
                UNITY_DEFINE_INSTANCED_PROP(fixed4, _CoreColor)
                UNITY_DEFINE_INSTANCED_PROP(float,  _CenterDither)
                UNITY_DEFINE_INSTANCED_PROP(float,  _Dissolve)
                UNITY_DEFINE_INSTANCED_PROP(float,  _Flash)
            UNITY_INSTANCING_BUFFER_END(Props)

            float _IntersectWidth;

            // myWorld MagicObjectFade.shader と完全同一の 4x4 Bayer 閾値関数
            float GetDitherThreshold(float2 screenPosition) {
                float2 pixel = floor(screenPosition);
                float2 low = fmod(pixel, 2.0);
                float2 high = floor(fmod(pixel, 4.0) / 2.0);
                float lowValue = 2.0 * low.x + 3.0 * low.y - 4.0 * low.x * low.y;
                float highValue = 2.0 * high.x + 3.0 * high.y - 4.0 * high.x * high.y;
                return (lowValue * 4.0 + highValue + 0.5) / 16.0;
            }

            v2f vert(appdata v) {
                v2f o;
                UNITY_SETUP_INSTANCE_ID(v);
                UNITY_TRANSFER_INSTANCE_ID(v, o);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                o.pos = UnityObjectToClipPos(v.vertex);
                o.worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.worldNrm = UnityObjectToWorldNormal(v.normal);
                o.screenPos = ComputeScreenPos(o.pos);
                UNITY_TRANSFER_FOG(o, o.pos);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target {
                UNITY_SETUP_INSTANCE_ID(i);
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);

                float dissolve = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _Dissolve));
                float remain = 1.0 - dissolve;
                if (remain <= 0.002) discard;

                float flash        = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _Flash));
                float centerDither = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _CenterDither));
                fixed3 rimCol      = UNITY_ACCESS_INSTANCED_PROP(Props, _RimColor).rgb;
                fixed3 coreCol     = UNITY_ACCESS_INSTANCED_PROP(Props, _CoreColor).rgb;

                float3 N = normalize(i.worldNrm);
                float3 V = normalize(_WorldSpaceCameraPos.xyz - i.worldPos);
                float3 L = normalize(_WorldSpaceLightPos0.xyz);

                float ndv = saturate(dot(N, V));
                float rimSharp = smoothstep(0.60, 0.78, 1.0 - ndv);
                float rimGlow  = pow(1.0 - ndv, 2.4);

                // 地面・壁との深度交差極細ライン
                float intersectGlow = 0.0;
                if (_IntersectWidth > 0.001) {
                    float rawDepth = SAMPLE_DEPTH_TEXTURE_PROJ(_CameraDepthTexture, UNITY_PROJ_COORD(i.screenPos));
                    float sceneDepth = LinearEyeDepth(rawDepth);
                    float fragDepth = i.screenPos.w;
                    intersectGlow = 1.0 - saturate(abs(sceneDepth - fragDepth) / _IntersectWidth);
                }

                // アルファ半透明を使わず、4x4 Bayer ディザ密度のみで抜く
                float rimWeight = saturate(rimSharp * 0.94 + rimGlow * 0.24 + intersectGlow * 0.52);
                float holdDensity = lerp(centerDither, 0.98, rimWeight);
                float mask = saturate(holdDensity * lerp(remain, pow(remain, 0.72), rimSharp));
                clip(mask - GetDitherThreshold(i.pos.xy));

                float ndl = dot(N, L) * 0.5 + 0.5;
                fixed3 warmBody = lerp(coreCol * 0.92, coreCol * 1.12, smoothstep(0.35, 0.65, ndl));
                fixed3 col = lerp(warmBody, rimCol, saturate(rimSharp * 0.92 + rimGlow * 0.32 + intersectGlow * 0.45));
                col = lerp(col, fixed3(1.0, 0.99, 0.94), saturate(flash * 0.65));

                UNITY_APPLY_FOG(i.fogCoord, col);
                return fixed4(col, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
`;
}
