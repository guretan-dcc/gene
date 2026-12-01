// Unity 上で Particle System の Prefab を作るエディタースクリプト(今の設定値を埋め込む)
import { state, getPalette, getEffectiveRadius } from '../config.js';
import { burstMotion, shellMotion, glowAmount, SPARK_SCALE } from '../vfx/flash.js';

const SAMPLES = 40;
const num = v => `${Number(v.toFixed(4))}f`;

// 寿命 life の間を等間隔＋切り替わりの時刻で調べて、曲線のキー(時刻は 0〜1)にする
function sample(life, breaks, evaluate) {
  const times = Array.from({ length: SAMPLES + 1 }, (_, i) => (i / SAMPLES) * life)
    .concat(breaks.filter(t => t > 0 && t < life))
    .sort((a, b) => a - b)
    .filter((t, i, all) => i === 0 || t - all[i - 1] > 0.002);
  const values = times.map(t => evaluate(Math.min(t, life - 0.0001)));
  return { times: times.map(t => t / life), values };
}

const curve = (keys, pick) =>
  `Curve(new[] { ${keys.times.map(num).join(', ')} }, new[] { ${keys.values.map(v => num(pick(v))).join(', ')} })`;

// 1つのパーティクルの設定(大きさ・寿命・大きさの曲線・Custom Data の曲線)
function layer(variable, mesh, material, radius, life, keys, custom) {
  const max = Math.max(...keys.values.map(v => v.scale));
  return `                Setup(${variable}, ${mesh}, ${material}, ${num(radius * max)}, ${num(life)},
                    ${curve(keys, v => v.scale / max)},
                    ${custom.map(pick => curve(keys, pick)).join(',\n                    ')});`;
}

function color(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return `new Color(${c.map(num).join(', ')}, 1f)`;
}

export function buildGenerator() {
  const pal = getPalette();
  const R = getEffectiveRadius();
  const { expandDuration: expand, holdDuration: hold, dissolveDuration: dissolve } = state;

  const shellLife = expand + hold + dissolve;
  const shellKeys = sample(shellLife, [expand, expand + hold], t => ({
    ...shellMotion(t, expand, hold, dissolve),
    glow: state.layers.core ? state.centerGlow * glowAmount(t, expand) : 0
  }));

  // 閃光の長さは burstMotion が見えなくなる時刻まで
  let burstLife = 0.1;
  while (burstMotion(burstLife, expand).visible) burstLife += 0.001;
  const grow = Math.max(0.2, expand * 0.8);
  const burstKeys = size => sample(burstLife, [grow * 0.6, grow, grow + 0.08], t => {
    const m = burstMotion(t, expand);
    return { ...m, scale: m.reach * size };
  });
  const flashCustom = [v => v.width, v => v.fade];
  const rays = [['Rays', 'rays', 1], ['GroundRays', 'groundRays', 1], ['Sparks', 'sparks', SPARK_SCALE]];

  return `using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace MyWorld.Vfx.Editor {
    public static class ExplosionVfxPrefabGenerator {
        private const string BaseFolder = "Assets/MyAssets/VFX/Explosion";

        [MenuItem("Tools/MyWorld/爆発VFX生成")]
        public static void Generate() {
            Shader shellShader = Shader.Find("MyWorld/BotwReadableExplosionShell");
            Shader flashShader = Shader.Find("MyWorld/ExplosionCenterFlash");
            Mesh shell = LoadMesh("ExplosionShell");
            Mesh rays = LoadMesh("ExplosionRays");
            Mesh groundRays = LoadMesh("ExplosionGroundRays");
            Mesh sparks = LoadMesh("ExplosionSparks");
            if (shellShader == null || flashShader == null || shell == null || rays == null || groundRays == null || sparks == null) {
                Debug.LogError("[MyWorld VFX] 爆発のシェーダーかメッシュが見つかりません。unitypackage を入れ直してください。");
                return;
            }

            Material shellMat = LoadMaterial("Explosion_Shell", shellShader);
            shellMat.SetColor("_RimColor", ${color(pal.rim)});
            shellMat.SetColor("_CoreColor", ${color(pal.shellCore)});
            shellMat.SetFloat("_CenterDither", ${num(state.centerDither)});
            shellMat.SetFloat("_LineWidth", ${num(state.layers.ground ? state.groundLineWidth : 0)});
            Material flashMat = LoadMaterial("Explosion_Flash", flashShader);
            flashMat.SetColor("_Color", ${color(pal.rim)});
            flashMat.SetFloat("_GroundDistance", ${num(state.height)});

            GameObject root = new GameObject("ExplosionVFX");
            try {
                // 外殻(親)を再生すると、子の閃光もいっしょに再生される
${layer('root', 'shell', 'shellMat', R, shellLife, shellKeys, [v => v.dissolve, v => v.flash, v => v.glow])}

${rays.map(([name, mesh, size]) => layer(`Child(root, "${name}")`, mesh, 'flashMat', R, burstLife, burstKeys(size), flashCustom)).join('\n\n')}

                PrefabUtility.SaveAsPrefabAsset(root, BaseFolder + "/ExplosionVFX.prefab");
            } finally {
                Object.DestroyImmediate(root);
            }
            AssetDatabase.SaveAssets();
            Debug.Log("[MyWorld VFX] " + BaseFolder + "/ExplosionVFX.prefab を作りました。");
        }

        private static Mesh LoadMesh(string name) {
            return AssetDatabase.LoadAssetAtPath<Mesh>(BaseFolder + "/" + name + ".asset");
        }

        private static Material LoadMaterial(string name, Shader shader) {
            string path = BaseFolder + "/" + name + ".mat";
            Material mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (mat == null) {
                mat = new Material(shader);
                AssetDatabase.CreateAsset(mat, path);
            } else {
                mat.shader = shader;
            }
            EditorUtility.SetDirty(mat);
            return mat;
        }

        private static GameObject Child(GameObject parent, string name) {
            GameObject child = new GameObject(name);
            child.transform.SetParent(parent.transform, false);
            return child;
        }

        private static AnimationCurve Curve(float[] times, float[] values) {
            Keyframe[] keys = new Keyframe[times.Length];
            for (int i = 0; i < keys.Length; i++) {
                // 点の間は直線でつなぐ
                float slopeIn = i > 0 ? (values[i] - values[i - 1]) / (times[i] - times[i - 1]) : 0f;
                float slopeOut = i < keys.Length - 1 ? (values[i + 1] - values[i]) / (times[i + 1] - times[i]) : 0f;
                keys[i] = new Keyframe(times[i], values[i], slopeIn, slopeOut);
            }
            return new AnimationCurve(keys);
        }

        // 大きさ size のメッシュを1個だけ出すパーティクル
        private static void Setup(GameObject go, Mesh mesh, Material mat, float size, float lifetime,
                                  AnimationCurve sizeCurve, params AnimationCurve[] custom) {
            ParticleSystem ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

            var main = ps.main;
            main.duration = lifetime;
            main.loop = false;
            main.playOnAwake = true;
            main.startLifetime = lifetime;
            main.startSpeed = 0f;
            main.startSize = size;
            main.startColor = Color.white;
            main.maxParticles = 1;
            main.simulationSpace = ParticleSystemSimulationSpace.World;

            var emission = ps.emission;
            emission.rateOverTime = 0f;
            emission.SetBursts(new[] { new ParticleSystem.Burst(0f, 1) });

            var shape = ps.shape;
            shape.enabled = false;

            var sizeOverLifetime = ps.sizeOverLifetime;
            sizeOverLifetime.enabled = true;
            sizeOverLifetime.size = new ParticleSystem.MinMaxCurve(1f, sizeCurve);

            var data = ps.customData;
            data.enabled = true;
            data.SetMode(ParticleSystemCustomData.Custom1, ParticleSystemCustomDataMode.Vector);
            data.SetVectorComponentCount(ParticleSystemCustomData.Custom1, custom.Length);
            for (int i = 0; i < custom.Length; i++) {
                data.SetVector(ParticleSystemCustomData.Custom1, i, new ParticleSystem.MinMaxCurve(1f, custom[i]));
            }

            ParticleSystemRenderer psr = go.GetComponent<ParticleSystemRenderer>();
            psr.renderMode = ParticleSystemRenderMode.Mesh;
            psr.mesh = mesh;
            psr.sharedMaterial = mat;
            psr.alignment = ParticleSystemRenderSpace.World;
            psr.enableGPUInstancing = false;
            psr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            psr.receiveShadows = false;
            // シェーダーの TEXCOORD の並び: 0 = UV と UV2, 1 = 中心と大きさ, 2 = Custom Data
            psr.SetActiveVertexStreams(new List<ParticleSystemVertexStream> {
                ParticleSystemVertexStream.Position,
                ParticleSystemVertexStream.Normal,
                ParticleSystemVertexStream.Color,
                ParticleSystemVertexStream.UV,
                ParticleSystemVertexStream.UV2,
                ParticleSystemVertexStream.Center,
                ParticleSystemVertexStream.SizeX,
                ParticleSystemVertexStream.Custom1XYZW
            });
        }
    }
}
`;
}
