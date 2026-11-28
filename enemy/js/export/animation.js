// 動きを Unity の AnimationClip(.anim)と AnimatorController にする
import { HEADER, COMMON } from '../../../shared/unity-yaml.js';
import { sampleClip } from '../motion/clip.js';

export const CLIP_FILE_ID = 7400000;
export const CONTROLLER_FILE_ID = 9100000;
const FPS = 30;

const number = v => (Math.abs(v) < 1e-6 ? 0 : Number(v.toFixed(5)));
const value = v => `{${v.map((n, i) => `${'xyzw'[i]}: ${number(n)}`).join(', ')}}`;

function curve(path, times, values) {
  const slope = (i, k) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(values.length - 1, i + 1);
    return times[b] > times[a] ? (values[b][k] - values[a][k]) / (times[b] - times[a]) : 0;
  };
  const weight = values[0].length === 4 ? '{x: 0.33333334, y: 0.33333334, z: 0.33333334, w: 0.33333334}'
    : '{x: 0.33333334, y: 0.33333334, z: 0.33333334}';
  const keys = values.map((v, i) => {
    const tangent = value(v.map((_, k) => slope(i, k)));
    return `      - serializedVersion: 3
        time: ${number(times[i])}
        value: ${value(v)}
        inSlope: ${tangent}
        outSlope: ${tangent}
        tangentMode: 0
        weightedMode: 0
        inWeight: ${weight}
        outWeight: ${weight}`;
  });
  return `  - curve:
      serializedVersion: 2
      m_Curve:
${keys.join('\n')}
      m_PreInfinity: 2
      m_PostInfinity: 2
      m_RotationOrder: 4
    path: ${path}`;
}

// paths: Map<部品名, ルートからのパス> / parts: Map<部品名, 部品>(反転前の座標)
export function createAnimationClip(name, clip, { body, parts, paths }) {
  const frames = Math.max(1, Math.round(clip.duration * FPS));
  const times = Array.from({ length: frames + 1 }, (_, i) => clip.duration * i / frames);
  // ループは最後のコマを最初と同じ姿勢にする
  const samples = times.map((t, i) => sampleClip(clip, clip.loop && i === frames ? 0 : t, body));

  const rotations = [...paths].map(([part, path]) => {
    let last = null;
    const values = samples.map(sample => {
      // 左右を反転した座標系なので、回転の y と z の向きが逆になる
      const [x, y, z, w] = sample.rotations.get(part) || [0, 0, 0, 1];
      let q = [x, -y, -z, w];
      // 同じ回転を表す符号のうち、直前に近い方を選ぶ(補間が遠回りしないように)
      if (last && q.reduce((sum, v, k) => sum + v * last[k], 0) < 0) q = q.map(v => -v);
      last = q;
      return q;
    });
    return curve(path, times, values);
  });
  const rest = parts.get('Hips').position;
  const positions = samples.map(({ hips }) => [-(rest[0] + hips[0]), rest[1] + hips[1], rest[2] + hips[2]]);

  return `${HEADER}--- !u!74 &${CLIP_FILE_ID}
AnimationClip:
${COMMON}
  m_Name: ${name}
  serializedVersion: 6
  m_Legacy: 0
  m_Compressed: 0
  m_UseHighQualityCurve: 1
  m_RotationCurves:
${rotations.join('\n')}
  m_CompressedRotationCurves: []
  m_EulerCurves: []
  m_PositionCurves:
${curve(paths.get('Hips'), times, positions)}
  m_ScaleCurves: []
  m_FloatCurves: []
  m_PPtrCurves: []
  m_SampleRate: ${FPS}
  m_WrapMode: 0
  m_Bounds:
    m_Center: {x: 0, y: 0, z: 0}
    m_Extent: {x: 0, y: 0, z: 0}
  m_ClipBindingConstant:
    genericBindings: []
    pptrCurveMapping: []
  m_AnimationClipSettings:
    serializedVersion: 2
    m_AdditiveReferencePoseClip: {fileID: 0}
    m_AdditiveReferencePoseTime: 0
    m_StartTime: 0
    m_StopTime: ${number(clip.duration)}
    m_OrientationOffsetY: 0
    m_Level: 0
    m_CycleOffset: 0
    m_HasAdditiveReferencePose: 0
    m_LoopTime: ${clip.loop ? 1 : 0}
    m_LoopBlend: 0
    m_LoopBlendOrientation: 0
    m_LoopBlendPositionY: 0
    m_LoopBlendPositionXZ: 0
    m_KeepOriginalOrientation: 0
    m_KeepOriginalPositionY: 1
    m_KeepOriginalPositionXZ: 0
    m_HeightFromFeet: 0
    m_Mirror: 0
  m_EditorCurves: []
  m_EulerEditorCurves: []
  m_HasGenericRootTransform: 0
  m_HasMotionFloatCurves: 0
  m_Events: []
`;
}

// 状態: Idle(初期) ⇔ Walk は bool の Walk で切り替え、trigger の Attack でどこからでも攻撃して Idle に戻る
export function createAnimatorController(name, clipGuids) {
  const STATES = { Idle: 110200001, Walk: 110200002, Attack: 110200003 };
  const MACHINE = 110700000;

  const transition = (id, to, { condition, exitTime, duration = 0.15 }) => `--- !u!1101 &${id}
AnimatorStateTransition:
${COMMON}
  m_Name: 
  m_Conditions:${condition ? `
  - m_ConditionMode: ${condition[1]}
    m_ConditionEvent: ${condition[0]}
    m_EventTreshold: 0` : ' []'}
  m_DstStateMachine: {fileID: 0}
  m_DstState: {fileID: ${STATES[to]}}
  m_Solo: 0
  m_Mute: 0
  m_IsExit: 0
  serializedVersion: 3
  m_TransitionDuration: ${duration}
  m_TransitionOffset: 0
  m_ExitTime: ${exitTime ?? 0}
  m_HasExitTime: ${exitTime === undefined ? 0 : 1}
  m_HasFixedDuration: 1
  m_InterruptionSource: 0
  m_OrderedInterruption: 1
  m_CanTransitionToSelf: 0`;

  const state = (stateName, transitions) => `--- !u!1102 &${STATES[stateName]}
AnimatorState:
${COMMON}
  serializedVersion: 6
  m_Name: ${stateName}
  m_Speed: 1
  m_CycleOffset: 0
  m_Transitions:${transitions.length ? transitions.map(id => `\n  - {fileID: ${id}}`).join('') : ' []'}
  m_StateMachineBehaviours: []
  m_Position: {x: 50, y: 50, z: 0}
  m_IKOnFeet: 0
  m_WriteDefaultValues: 1
  m_Mirror: 0
  m_SpeedParameterActive: 0
  m_MirrorParameterActive: 0
  m_CycleOffsetParameterActive: 0
  m_TimeParameterActive: 0
  m_Motion: {fileID: ${CLIP_FILE_ID}, guid: ${clipGuids[stateName]}, type: 2}
  m_Tag: 
  m_SpeedParameter: 
  m_MirrorParameter: 
  m_CycleOffsetParameter: 
  m_TimeParameter: `;

  // m_ConditionMode: 1 = true(trigger を含む)、2 = false
  const parameter = (paramName, type) => `  - m_Name: ${paramName}
    m_Type: ${type}
    m_DefaultFloat: 0
    m_DefaultInt: 0
    m_DefaultBool: 0
    m_Controller: {fileID: ${CONTROLLER_FILE_ID}}`;

  const children = Object.values(STATES).map((id, i) => `  - serializedVersion: 1
    m_State: {fileID: ${id}}
    m_Position: {x: 300, y: ${i * 90}, z: 0}`);

  return `${HEADER}--- !u!91 &${CONTROLLER_FILE_ID}
AnimatorController:
${COMMON}
  m_Name: ${name}
  serializedVersion: 5
  m_AnimatorParameters:
${parameter('Walk', 4)}
${parameter('Attack', 9)}
  m_AnimatorLayers:
  - serializedVersion: 5
    m_Name: Base Layer
    m_StateMachine: {fileID: ${MACHINE}}
    m_Mask: {fileID: 0}
    m_Motions: []
    m_Behaviours: []
    m_BlendingMode: 0
    m_SyncedLayerIndex: -1
    m_DefaultWeight: 0
    m_IKPass: 0
    m_SyncedLayerAffectsTiming: 0
    m_Controller: {fileID: ${CONTROLLER_FILE_ID}}
--- !u!1107 &${MACHINE}
AnimatorStateMachine:
${COMMON}
  serializedVersion: 6
  m_Name: Base Layer
  m_ChildStates:
${children.join('\n')}
  m_ChildStateMachines: []
  m_AnyStateTransitions:
  - {fileID: 110100001}
  m_EntryTransitions: []
  m_StateMachineTransitions: {}
  m_StateMachineBehaviours: []
  m_AnyStatePosition: {x: 50, y: 20, z: 0}
  m_EntryPosition: {x: 50, y: 120, z: 0}
  m_ExitPosition: {x: 800, y: 120, z: 0}
  m_ParentStateMachinePosition: {x: 800, y: 20, z: 0}
  m_DefaultState: {fileID: ${STATES.Idle}}
${state('Idle', [110100002])}
${state('Walk', [110100003])}
${state('Attack', [110100004])}
${transition(110100001, 'Attack', { condition: ['Attack', 1], duration: 0.1 })}
${transition(110100002, 'Walk', { condition: ['Walk', 1] })}
${transition(110100003, 'Idle', { condition: ['Walk', 2] })}
${transition(110100004, 'Idle', { exitTime: 0.95 })}
`;
}
