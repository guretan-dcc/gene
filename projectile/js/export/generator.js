// Unity 上で Prefab を作るエディタースクリプト(今の設定値を埋め込む)
import { state, PALETTES } from '../config.js';

export function buildGenerator() {
  const pal = PALETTES[state.palette];
  const headDia = (state.headRadius * 2).toFixed(3);
  const dampenVal = Math.min(0.45, Math.max(0.08, state.decel * 0.045)).toFixed(2);
  const isBounce = state.impactMode === 'bounce';
  return `using UnityEditor;
using UnityEngine;

namespace MyWorld.Vfx.Editor {
    public static class MagicLaunchVfxPrefabGenerator {
        private const string BaseFolder = "Assets/MyWorld_MagicLaunchVFX";

        [MenuItem("Tools/MyWorld/魔法射出＆減速反射VFX生成")]
        public static void GenerateAll() {
            if (!AssetDatabase.IsValidFolder(BaseFolder)) {
                AssetDatabase.CreateFolder("Assets", "MyWorld_MagicLaunchVFX");
            }

            Shader ditherShader = Shader.Find("MyWorld/MagicLaunchDither");
            if (ditherShader == null) {
                Debug.LogError("[MyWorld VFX] Shader 'MyWorld/MagicLaunchDither' が見つかりません。");
                return;
            }

            Material coreMat = CreateOrUpdateMat(BaseFolder + "/MagicLaunch_Core.mat", ditherShader, new Color(${pal.rgb[0].toFixed(2)}f, ${pal.rgb[1].toFixed(2)}f, ${pal.rgb[2].toFixed(2)}f, 1f), 0.92f);
            Material subMat  = CreateOrUpdateMat(BaseFolder + "/MagicLaunch_Sub.mat",  ditherShader, new Color(${pal.subRgb[0].toFixed(2)}f, ${pal.subRgb[1].toFixed(2)}f, ${pal.subRgb[2].toFixed(2)}f, 1f), 0.80f);

            CreateProjectilePrefab(coreMat, subMat);
            CreateMuzzlePrefab(coreMat);
            CreateImpactPrefab(coreMat, subMat);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[MyWorld VFX] 魔法射出＆減速反射VFX Prefab 一式を生成しました: " + BaseFolder);
        }

        private static Material CreateOrUpdateMat(string path, Shader shader, Color col, float opacity) {
            Material mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (mat == null) {
                mat = new Material(shader);
                AssetDatabase.CreateAsset(mat, path);
            } else {
                mat.shader = shader;
            }
            mat.SetColor("_Color", col);
            mat.SetFloat("_Opacity", opacity);
            mat.enableInstancing = true;
            EditorUtility.SetDirty(mat);
            return mat;
        }

        private static void CreateProjectilePrefab(Material coreMat, Material subMat) {
            GameObject root = new GameObject("MagicLaunchProjectileVFX");
            try {
                float dia = ${headDia}f;

                // 1. 丸い先端球
                GameObject head = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                head.name = "RoundedHead";
                Object.DestroyImmediate(head.GetComponent<Collider>());
                head.transform.SetParent(root.transform, false);
                head.transform.localScale = Vector3.one * dia;
                head.GetComponent<MeshRenderer>().sharedMaterial = coreMat;

                // 2. 滑らかな細い射線 (TrailRenderer)
                var tr = root.AddComponent<TrailRenderer>();
                tr.time = 0.16f;
                tr.startWidth = dia * 0.52f;
                tr.endWidth = 0f;
                tr.sharedMaterial = coreMat;
                tr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                tr.receiveShadows = false;

                // 3. ばらまく減速キューブ
                GameObject psGo = new GameObject("TrailDecelCubes");
                psGo.transform.SetParent(root.transform, false);
                var ps = psGo.AddComponent<ParticleSystem>();
                var main = ps.main;
                main.simulationSpace = ParticleSystemSimulationSpace.World;
                main.startLifetime = new ParticleSystem.MinMaxCurve(0.24f, 0.38f);
                main.startSpeed = new ParticleSystem.MinMaxCurve(1.8f, 3.2f);
                main.startSize = new ParticleSystem.MinMaxCurve(0.055f, 0.090f);
                main.maxParticles = 16;

                var em = ps.emission;
                em.rateOverTime = 0f;
                em.rateOverDistance = 2.4f;

                var sh = ps.shape;
                sh.shapeType = ParticleSystemShapeType.Sphere;
                sh.radius = dia * 0.65f;

                var lim = ps.limitVelocityOverLifetime;
                lim.enabled = true;
                lim.limit = 0.05f;
                lim.dampen = ${dampenVal}f;

                var sz = ps.sizeOverLifetime;
                sz.enabled = true;
                sz.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.EaseInOut(0f, 1f, 1f, 0f));

                var colLife = ps.colorOverLifetime;
                colLife.enabled = true;
                Gradient grad = new Gradient();
                grad.SetKeys(
                    new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                    new[] { new GradientAlphaKey(0.9f, 0f), new GradientAlphaKey(0f, 1f) }
                );
                colLife.color = grad;

                var psr = psGo.GetComponent<ParticleSystemRenderer>();
                psr.renderMode = ParticleSystemRenderMode.Mesh;
                psr.mesh = Resources.GetBuiltinResource<Mesh>("Cube.fbx");
                psr.sharedMaterial = subMat;

                PrefabUtility.SaveAsPrefabAsset(root, BaseFolder + "/MagicLaunchProjectileVFX.prefab");
            } finally {
                Object.DestroyImmediate(root);
            }
        }

        private static void CreateMuzzlePrefab(Material coreMat) {
            GameObject root = new GameObject("MagicLaunchMuzzleVFX");
            try {
                var ps = root.AddComponent<ParticleSystem>();
                var main = ps.main;
                main.loop = false;
                main.duration = 0.25f;
                main.startLifetime = 0.20f;
                main.startSpeed = 2.0f;
                main.startSize = 0.036f;

                var em = ps.emission;
                em.rateOverTime = 0f;
                em.SetBursts(new[] { new ParticleSystem.Burst(0f, 6) });

                var sh = ps.shape;
                sh.shapeType = ParticleSystemShapeType.Circle;
                sh.radius = 0.09f;
                sh.arcMode = ParticleSystemShapeMultiModeValue.BurstSpread;

                var lim = ps.limitVelocityOverLifetime;
                lim.enabled = true;
                lim.limit = 0.05f;
                lim.dampen = 0.28f;

                var sz = ps.sizeOverLifetime;
                sz.enabled = true;
                sz.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 1f, 1f, 0f));

                var psr = root.GetComponent<ParticleSystemRenderer>();
                psr.renderMode = ParticleSystemRenderMode.Stretch;
                psr.lengthScale = 2.6f;
                psr.sharedMaterial = coreMat;

                PrefabUtility.SaveAsPrefabAsset(root, BaseFolder + "/MagicLaunchMuzzleVFX.prefab");
            } finally {
                Object.DestroyImmediate(root);
            }
        }

        private static void CreateImpactPrefab(Material coreMat, Material subMat) {
            GameObject root = new GameObject("MagicImpactReflectVFX");
            try {
                // 1. 大きめ減速反射ストリーク（3本）
                GameObject streakGo = new GameObject("DecelReflectStreaks");
                streakGo.transform.SetParent(root.transform, false);
                var psS = streakGo.AddComponent<ParticleSystem>();
                var mainS = psS.main;
                mainS.loop = false;
                mainS.duration = 0.65f;
                mainS.simulationSpace = ParticleSystemSimulationSpace.World;
                mainS.startLifetime = new ParticleSystem.MinMaxCurve(0.40f, 0.58f);
                mainS.startSpeed = new ParticleSystem.MinMaxCurve(5.0f, 8.2f);
                mainS.startSize = new ParticleSystem.MinMaxCurve(0.036f, 0.055f);
                mainS.gravityModifier = ${isBounce ? '0.58f' : '0.05f'};

                var emS = psS.emission;
                emS.rateOverTime = 0f;
                emS.SetBursts(new[] { new ParticleSystem.Burst(0f, 3) });

                var shS = psS.shape;
                shS.shapeType = ParticleSystemShapeType.Cone;
                shS.angle = 18f;
                shS.radius = 0.02f;

                var limS = psS.limitVelocityOverLifetime;
                limS.enabled = true;
                limS.limit = 0.05f;
                limS.dampen = ${dampenVal}f;

                var colS = psS.collision;
                colS.enabled = ${isBounce ? 'true' : 'false'};
                colS.type = ParticleSystemCollisionType.World;
                colS.mode = ParticleSystemCollisionMode.Collision3D;
                colS.bounce = 0.65f;
                colS.dampen = 0.15f;

                var szS = psS.sizeOverLifetime;
                szS.enabled = true;
                szS.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.EaseInOut(0f, 1f, 1f, 0f));

                var cLifeS = psS.colorOverLifetime;
                cLifeS.enabled = true;
                Gradient gS = new Gradient();
                gS.SetKeys(
                    new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                    new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(0f, 1f) }
                );
                cLifeS.color = gS;

                var psrS = streakGo.GetComponent<ParticleSystemRenderer>();
                psrS.renderMode = ParticleSystemRenderMode.Mesh;
                psrS.mesh = Resources.GetBuiltinResource<Mesh>("Cube.fbx");
                psrS.sharedMaterial = coreMat;

                // 2. ばらまく減速キューブ（5個）
                GameObject dotGo = new GameObject("DecelReflectCubes");
                dotGo.transform.SetParent(root.transform, false);
                var psD = dotGo.AddComponent<ParticleSystem>();
                var mainD = psD.main;
                mainD.loop = false;
                mainD.duration = 0.80f;
                mainD.simulationSpace = ParticleSystemSimulationSpace.World;
                mainD.startLifetime = new ParticleSystem.MinMaxCurve(0.50f, 0.74f);
                mainD.startSpeed = new ParticleSystem.MinMaxCurve(4.4f, 7.6f);
                mainD.startSize = new ParticleSystem.MinMaxCurve(0.075f, 0.115f);
                mainD.gravityModifier = ${isBounce ? '0.72f' : '0.07f'};

                var emD = psD.emission;
                emD.rateOverTime = 0f;
                emD.SetBursts(new[] { new ParticleSystem.Burst(0f, 5) });

                var shD = psD.shape;
                shD.shapeType = ParticleSystemShapeType.Cone;
                shD.angle = 32f;
                shD.radius = 0.04f;

                var limD = psD.limitVelocityOverLifetime;
                limD.enabled = true;
                limD.limit = 0.05f;
                limD.dampen = ${dampenVal}f;

                var colD = psD.collision;
                colD.enabled = ${isBounce ? 'true' : 'false'};
                colD.type = ParticleSystemCollisionType.World;
                colD.mode = ParticleSystemCollisionMode.Collision3D;
                colD.bounce = 0.72f;
                colD.dampen = 0.12f;

                var szD = psD.sizeOverLifetime;
                szD.enabled = true;
                szD.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.EaseInOut(0f, 1f, 1f, 0f));

                var cLifeD = psD.colorOverLifetime;
                cLifeD.enabled = true;
                cLifeD.color = gS;

                var psrD = dotGo.GetComponent<ParticleSystemRenderer>();
                psrD.renderMode = ParticleSystemRenderMode.Mesh;
                psrD.mesh = Resources.GetBuiltinResource<Mesh>("Cube.fbx");
                psrD.sharedMaterial = subMat;

                PrefabUtility.SaveAsPrefabAsset(root, BaseFolder + "/MagicImpactReflectVFX.prefab");
            } finally {
                Object.DestroyImmediate(root);
            }
        }
    }
}
`;
}
