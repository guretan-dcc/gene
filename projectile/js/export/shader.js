// 4x4 Bayer ディザのシェーダー(パーティクルと軌跡の両方で使う)
import { state, PALETTES } from '../config.js';

export function buildShader() {
  const pal = PALETTES[state.palette];
  return `Shader "MyWorld/MagicLaunchDither" {
    Properties {
        _Color ("Color", Color) = (${pal.rgb[0].toFixed(2)}, ${pal.rgb[1].toFixed(2)}, ${pal.rgb[2].toFixed(2)}, 1)
        _Opacity ("Opacity", Range(0, 1)) = ${state.density.toFixed(2)}
    }
    SubShader {
        Tags { "RenderType"="TransparentCutout" "Queue"="AlphaTest" "IgnoreProjector"="True" }
        LOD 100
        Cull Off
        ZWrite On

        Pass {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "UnityCG.cginc"

            fixed4 _Color;
            float _Opacity;

            struct appdata {
                float4 vertex : POSITION;
                fixed4 color : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct v2f {
                float4 pos : SV_POSITION;
                fixed4 color : COLOR;
                UNITY_VERTEX_OUTPUT_STEREO
            };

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
                UNITY_INITIALIZE_OUTPUT(v2f, o);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color;
                return o;
            }

            fixed4 frag(v2f i) : SV_Target {
                float alpha = saturate(_Color.a * _Opacity * i.color.a);
                clip(alpha - GetDitherThreshold(i.pos.xy));
                return fixed4(_Color.rgb * i.color.rgb, 1.0);
            }
            ENDCG
        }
    }
    FallBack Off
}
`;
}
