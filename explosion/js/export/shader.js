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
        _CenterDither ("Center Opacity", Range(0.05, 1.0)) = ${state.centerDither.toFixed(2)}
        _Dissolve ("Dissolve Progress (0 = Hold, 1 = Gone)", Range(0, 1)) = 0.0
        _Flash ("Initial Flash Boost", Range(0, 1)) = 0.0
        _Glow ("Center Glow", Range(0, 1)) = 0.0
        _LineWidth ("Rim & Floor Line Width (m)", Range(0, 0.3)) = ${state.groundLineWidth.toFixed(3)}
    }

    SubShader {
        // なめらかなグラデーションのための半透明(球1枚だけ)
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent" "IgnoreProjector" = "True" }
        LOD 200
        Cull Off
        ZWrite Off
        Blend SrcAlpha OneMinusSrcAlpha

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
                float outside    : TEXCOORD4;
                float radius     : TEXCOORD5;
                UNITY_VERTEX_INPUT_INSTANCE_ID
                UNITY_VERTEX_OUTPUT_STEREO
            };

            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(fixed4, _RimColor)
                UNITY_DEFINE_INSTANCED_PROP(fixed4, _CoreColor)
                UNITY_DEFINE_INSTANCED_PROP(float,  _CenterDither)
                UNITY_DEFINE_INSTANCED_PROP(float,  _Dissolve)
                UNITY_DEFINE_INSTANCED_PROP(float,  _Flash)
                UNITY_DEFINE_INSTANCED_PROP(float,  _Glow)
            UNITY_INSTANCING_BUFFER_END(Props)

            float _LineWidth;

            // 球の縁と床との交わりで共通の線。fromEdge は縁からの距離(m)
            float EdgeLine(float fromEdge, float width) {
                float core = 1.0 - smoothstep(width, width * 2.0, fromEdge);
                float soft = 0.3 * (1.0 - smoothstep(width, width * 6.0, fromEdge));
                return max(core, soft);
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
                // カメラが球の外なら 1(外にいるときは奥の面を描かない)
                float radius = 0.5 * length(unity_ObjectToWorld._m00_m10_m20);
                o.radius = radius;
                o.outside = step(radius, distance(_WorldSpaceCameraPos.xyz, unity_ObjectToWorld._m03_m13_m23));
                UNITY_TRANSFER_FOG(o, o.pos);
                return o;
            }

            fixed4 frag(v2f i, fixed facing : VFACE) : SV_Target {
                UNITY_SETUP_INSTANCE_ID(i);
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);

                float dissolve = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _Dissolve));
                float remain = 1.0 - dissolve;
                if (remain <= 0.002) discard;

                float flash        = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _Flash));
                float centerDither = saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _CenterDither));
                fixed3 rimCol      = UNITY_ACCESS_INSTANCED_PROP(Props, _RimColor).rgb;
                fixed3 coreCol     = UNITY_ACCESS_INSTANCED_PROP(Props, _CoreColor).rgb;

                // 球の内側から見たときだけ、内面を薄く描く
                if (facing < 0) {
                    clip(0.5 - i.outside);
                    fixed4 back = fixed4(coreCol * 0.75, 0.4 * remain);
                    UNITY_APPLY_FOG(i.fogCoord, back);
                    return back;
                }

                float3 N = normalize(i.worldNrm);
                float3 V = normalize(_WorldSpaceCameraPos.xyz - i.worldPos);
                float3 L = normalize(_WorldSpaceLightPos0.xyz);

                float ndv = saturate(dot(N, V));
                // 見た目の輪郭からの距離(m)で縁を描く
                float fromEdge = i.radius * (1.0 - sqrt(max(0.0, 1.0 - ndv * ndv)));
                float rim = EdgeLine(fromEdge, _LineWidth);
                float rimGlow = smoothstep(0.02, 0.85, 1.0 - ndv);   // 中央から縁へのグラデーション

                // 地面・壁と交わる部分にも同じ線を描く(カメラの深度テクスチャが必要)
                if (_LineWidth > 0.001) {
                    float rawDepth = SAMPLE_DEPTH_TEXTURE_PROJ(_CameraDepthTexture, UNITY_PROJ_COORD(i.screenPos));
                    float sceneDepth = LinearEyeDepth(rawDepth);
                    float fragDepth = i.screenPos.w;
                    rim = max(rim, EdgeLine(abs(sceneDepth - fragDepth), _LineWidth));
                }

                // 中央は透けて、縁に向かってなめらかに濃くなる
                float density = lerp(centerDither, 0.72, rimGlow);
                float alpha = max(density * remain, rim * pow(remain, 0.72));
                float glow = smoothstep(0.55, 1.0, ndv) * saturate(UNITY_ACCESS_INSTANCED_PROP(Props, _Glow));
                alpha = saturate(max(alpha, glow * 0.9 * remain));

                float ndl = dot(N, L) * 0.5 + 0.5;
                fixed3 warmBody = lerp(coreCol * 0.92, coreCol * 1.12, smoothstep(0.2, 0.8, ndl));
                warmBody = lerp(coreCol * 0.75, warmBody, rimGlow);
                fixed3 col = lerp(warmBody, rimCol, max(rim, rimGlow * rimGlow * 0.3));
                col = lerp(col, fixed3(1.0, 0.99, 0.94), saturate(flash * 0.65));

                col = lerp(col, fixed3(1.0, 0.96, 0.97), glow);

                UNITY_APPLY_FOG(i.fogCoord, col);
                return fixed4(col, alpha);
            }
            ENDCG
        }
    }
    FallBack Off
}
`;
}

// 中心の閃光のシェーダー
export function buildFlashShaderExport() {
  const c = new THREE.Color(getPalette().rim);
  return `Shader "MyWorld/ExplosionCenterFlash" {
    Properties {
        _Color ("Flash Color", Color) = (${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}, 1)
        _Fade ("Fade (1 = Visible)", Range(0, 1)) = 1.0
        _Width ("Ray Width (set by script)", Float) = 1
        _GroundY ("Hide Below This Height (set by script)", Float) = -100000
    }

    SubShader {
        Tags { "RenderType" = "TransparentCutout" "Queue" = "AlphaTest" "IgnoreProjector" = "True" }
        Cull Off
        ZWrite On

        Pass {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "UnityCG.cginc"

            struct appdata {
                float4 vertex : POSITION;
                float3 normal : NORMAL;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct v2f {
                float4 pos : SV_POSITION;
                float height : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
                UNITY_VERTEX_OUTPUT_STEREO
            };

            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(fixed4, _Color)
                UNITY_DEFINE_INSTANCED_PROP(float, _Fade)
            UNITY_INSTANCING_BUFFER_END(Props)

            float _GroundY;
            float _Width;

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
                // 画面上の位置は変えずに手前の奥行きにして、外殻の点に隠れないようにする
                // normal には筋の向きが入っている。向きに直交する成分だけ縮めて細くする
                float3 axis = normalize(v.normal);
                float3 along = axis * dot(v.vertex.xyz, axis);
                float3 local = along + (v.vertex.xyz - along) * _Width;
                float3 wp = mul(unity_ObjectToWorld, float4(local, 1.0)).xyz;
                float3 toCamera = _WorldSpaceCameraPos.xyz - wp;
                float distanceToCamera = length(toCamera);
                o.height = wp.y;
                float radius = length(unity_ObjectToWorld._m00_m10_m20);
                wp += toCamera / distanceToCamera * min(radius, distanceToCamera * 0.9);
                o.pos = UnityWorldToClipPos(wp);
                return o;
            }

            fixed4 frag(v2f i) : SV_Target {
                UNITY_SETUP_INSTANCE_ID(i);
                clip(i.height - _GroundY);
                clip(UNITY_ACCESS_INSTANCED_PROP(Props, _Fade) - GetDitherThreshold(i.pos.xy));
                return fixed4(UNITY_ACCESS_INSTANCED_PROP(Props, _Color).rgb, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
`;
}
