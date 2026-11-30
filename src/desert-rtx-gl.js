(() => {
  'use strict';

  const MOD = window.__ARRAS_MOD__;
  if (!MOD) return;

  /* ========================================================================
     1. UPGRADE ARRAS.IO+ FRAGMENT SHADER `We` FOR 3D METALLIC ENTITIES
     ======================================================================== */
  const SHADER_HELPERS = `
vec4 desertMetallicEntity(uint k, uint f, vec2 p, vec4 c) {
  if (c.a < 0.01) return c;
  if (k == 1u) {
    float R = max(v_p.z, 1.0);
    float d = length(p - v_p.xy);
    vec2 q = clamp((p - v_p.xy) / R, -1.0, 1.0);
    float r2 = dot(q, q);
    if (r2 >= 1.0) return c;
    float z = sqrt(max(0.0, 1.0 - r2));
    vec3 N = normalize(vec3(q.x, q.y, z));
    vec3 L = normalize(vec3(-0.38, -0.52, 0.76));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float diff = max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, H), 0.0), 26.0);
    float fresnel = pow(1.0 - max(N.z, 0.0), 2.1);
    float innerMask = smoothstep(R + 0.5, max(R - max(v_p.w * 1.15, 2.0), 0.0), d);
    vec3 baseCol = c.rgb / max(c.a, 0.001);
    vec3 lit = baseCol * (0.48 + 0.65 * diff) + vec3(1.0, 0.96, 0.90) * (spec * 0.78) - vec3(0.14) * fresnel;
    lit = clamp(lit, 0.0, 1.0);
    vec3 darkRim = mix(baseCol * 0.35, vec3(0.10, 0.07, 0.06), 0.65);
    vec3 finalRgb = mix(darkRim, lit, innerMask);
    return vec4(finalRgb * c.a, c.a);
  }
  if (k == 10u) {
    vec2 u = v_p.zw;
    vec2 w = p - v_p.xy;
    float along = clamp(dot(w, u) / max(2.0 * v_q.y, 1.0) + 0.5, 0.0, 1.0);
    float hw = max(mix(v_q.z, v_q.w, along), 1.0);
    float t = clamp(dot(w, vec2(-u.y, u.x)) / hw, -1.0, 1.0);
    float cyl = sqrt(max(0.0, 1.0 - t * t));
    float sheen = clamp(0.62 + 0.48 * cyl - 0.25 * (t + 0.25), 0.35, 1.25);
    vec3 baseCol = c.rgb / max(c.a, 0.001);
    float tipRim = smoothstep(0.88, 0.98, abs(t));
    vec3 lit = mix(baseCol * sheen + vec3(0.12) * pow(cyl, 6.0), baseCol * 0.35, tipRim);
    return vec4(clamp(lit, 0.0, 1.0) * c.a, c.a);
  }
  if (k == 4u) {
    vec3 baseCol = c.rgb / max(c.a, 0.001);
    return vec4(clamp(baseCol * 1.04 + vec3(0.05), 0.0, 1.0) * c.a, c.a);
  }
  return c;
}
`;

  MOD.patchFragmentShader = function (weSrc) {
    if (typeof weSrc !== 'string' || weSrc.includes('desertMetallicEntity')) return weSrc;
    let out = weSrc.replace('void main(){', SHADER_HELPERS + '\nvoid main(){');
    out = out.replace(
      'o=c*v_alpha;}',
      'if((v_kind&32768u)!=0u)discard;if((v_kind&4096u)!=0u)c=desertMetallicEntity(k,f,p,c);\no=c*v_alpha;}'
    );
    return out;
  };

  /* ========================================================================
     2. CUSTOM WEBGL2 DESERT SHADERS & NATIVE UI QUAD SHADER
     ======================================================================== */
  const GLSL_NOISE = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
`;

  const FULLSCREEN_VERT = `#version 300 es
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}`;

  const DESERT_FLOOR_FRAG = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform vec2 u_cam;
uniform float u_px;
uniform float u_time;
uniform float u_clouds;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
${GLSL_NOISE}

void main() {
  vec2 w = vec2(
    u_cam.x + (gl_FragCoord.x - 0.5 * u_res.x) / u_px,
    u_cam.y + (0.5 * u_res.y - gl_FragCoord.y) / u_px
  );

  // 1. Diagonal wind-rippled sand dunes (broad painterly sweeps)
  float macro = fbm(w * 0.0012);
  float warp = fbm(w * 0.0032 + vec2(macro * 2.2, -macro * 1.7));
  float ripplePhase = (w.x * 0.72 + w.y * 0.69) * 0.048 + warp * 3.8;
  float swell = sin((w.x * 0.45 - w.y * 0.89) * 0.015 + macro * 2.6) * 0.5 + 0.5;
  float ripple = mix(sin(ripplePhase) * 0.5 + 0.5, swell, 0.35);
  float fineGrain = (hash12(floor(w * 0.55)) - 0.5) * 0.022;

  vec3 sandLight = vec3(0.930, 0.832, 0.638);
  vec3 sandMid   = vec3(0.862, 0.726, 0.495);
  vec3 sandShade = vec3(0.775, 0.618, 0.382);
  vec3 col = mix(sandShade, sandLight, smoothstep(0.18, 0.84, ripple * 0.68 + macro * 0.32));
  col = mix(col, sandMid, 0.28);

  // 2. Terracotta sandstone ridges & canyon dirt patches
  float ridgeNoise = fbm(w * 0.00085 + vec2(8.3, 19.4));
  float ridgeDetail = fbm(w * 0.0036 - vec2(warp * 1.4, macro * 1.4));
  float dirtMask = smoothstep(0.52, 0.73, ridgeNoise + (ridgeDetail - 0.5) * 0.24);
  float terrace = smoothstep(0.32, 0.68, fract(ridgeNoise * 6.5 + ridgeDetail * 1.1));
  vec3 dirtBase = vec3(0.745, 0.460, 0.268);
  vec3 dirtDark = vec3(0.575, 0.320, 0.175);
  col = mix(col, mix(dirtDark, dirtBase, terrace), dirtMask * 0.82);

  // 3. Desert oasis water pools
  float basin = fbm(w * 0.00055 + vec2(33.1, 12.7)) + 0.11 * (ridgeDetail - 0.5);
  float wetShore = smoothstep(0.642, 0.672, basin);
  float waterMask = smoothstep(0.668, 0.684, basin);
  col = mix(col, col * 0.72, wetShore * (1.0 - waterMask) * 0.72);
  vec3 waterDeep = vec3(0.30, 0.52, 0.64);
  vec3 waterSky  = vec3(0.56, 0.76, 0.86);
  float waterWave = vnoise(w * 0.016 + vec2(u_time * 0.28, u_time * 0.14));
  col = mix(col, mix(waterDeep, waterSky, waterWave * 0.58 + 0.34), waterMask * 0.92);

  // 4. World-pinned desert succulents & pebbles
  if (waterMask < 0.35) {
    float cell = 148.0;
    vec2 gid = floor(w / cell);
    vec3 rnd = vec3(hash22(gid), hash12(gid + 19.7));
    if (rnd.z > 0.60) {
      vec2 center = (gid + 0.24 + 0.52 * rnd.xy) * cell;
      vec2 rel = w - center;
      float radius = 6.5 + fract(rnd.z * 17.3) * 11.5;
      float d = length(rel);
      if (d < radius * 1.45) {
        float ang = atan(rel.y, rel.x) + rnd.x * 6.283;
        float petals = 7.0 + floor(fract(rnd.y * 13.1) * 6.0);
        float star = 0.60 + 0.40 * cos(ang * petals);
        float shD = length(rel - vec2(-2.4, 3.2));
        float shMask = smoothstep(radius * 0.95, radius * 0.45, shD);
        col *= 1.0 - shMask * 0.24;

        float leafR = radius * star;
        float plantMask = smoothstep(leafR + 0.9, leafR - 0.8, d);
        float kindSel = fract(rnd.z * 31.9);
        vec3 leafCol = kindSel < 0.45
          ? vec3(0.60, 0.74, 0.60)
          : kindSel < 0.80
            ? vec3(0.40, 0.58, 0.33)
            : vec3(0.74, 0.61, 0.37);
        float innerCore = smoothstep(radius * 0.5, 0.0, d);
        leafCol = mix(leafCol * 0.82, leafCol * 1.16, smoothstep(0.0, 1.0, -rel.y / radius * 0.5 + 0.5) + innerCore * 0.28);
        col = mix(col, leafCol, plantMask * (1.0 - waterMask * 2.0));
      }
    }

    float pcell = 68.0;
    vec2 pgid = floor(w / pcell);
    vec3 prnd = vec3(hash22(pgid + 51.2), hash12(pgid + 73.1));
    if (prnd.z > 0.66) {
      vec2 pcen = (pgid + 0.2 + 0.6 * prnd.xy) * pcell;
      vec2 prel = w - pcen;
      float pr = 1.6 + fract(prnd.z * 23.0) * 2.8;
      float psh = smoothstep(pr * 1.25, pr * 0.6, length(prel - vec2(-1.4, 2.0)));
      col *= 1.0 - psh * 0.20;
      float pd = length(prel);
      float pm = smoothstep(pr + 0.6, pr - 0.5, pd);
      vec3 rock = mix(vec3(0.56, 0.42, 0.27), vec3(0.80, 0.66, 0.46), clamp(-prel.y / pr * 0.5 + 0.5, 0.0, 1.0));
      col = mix(col, rock, pm);
    }
  }

  // 5. Drifting ambient cloud shadows
  if (u_clouds > 0.5) {
    float c1 = fbm(w * 0.00038 - vec2(u_time * 0.014, u_time * 0.008));
    float cMask = smoothstep(0.52, 0.72, c1);
    col *= mix(1.0, 0.78, cMask);
  }

  col = clamp(col + fineGrain, 0.0, 1.0);
  o = vec4(col, 1.0);
  o1 = vec4(0.0, 0.0, 0.0, 1.0);
}`;

  const SOLID_VERT = `#version 300 es
layout(location=0) in vec4 a_rect;
layout(location=1) in vec4 a_col;
layout(location=2) in vec4 a_meta;
uniform vec2 u_res;
out vec2 v_pos;
flat out vec4 v_rect;
flat out vec4 v_col;
flat out vec4 v_meta;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  if (a_meta.x > 1.5 && a_meta.x < 2.5) {
    vec2 p0 = a_rect.xy, p1 = a_rect.zw;
    vec2 diff = p1 - p0;
    float segLen = length(diff);
    vec2 dir = segLen > 1e-4 ? diff / segLen : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x) * (a_meta.y + 1.0);
    vec2 ext = dir * (a_meta.y + 1.0);
    v_pos = (p0 - ext) + c.x * (p1 - p0 + 2.0 * ext) + (c.y * 2.0 - 1.0) * nrm;
  } else {
    v_pos = mix(a_rect.xy, a_rect.zw, c);
  }
  v_rect = a_rect;
  v_col = a_col;
  v_meta = a_meta;
  gl_Position = vec4(v_pos / u_res * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

  const SOLID_FRAG = `#version 300 es
precision highp float;
in vec2 v_pos;
flat in vec4 v_rect;
flat in vec4 v_col;
flat in vec4 v_meta;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;

void main() {
  float mode = v_meta.x;
  float alpha = v_col.a;
  if (mode < 0.5) {
    vec2 cen = 0.5 * (v_rect.xy + v_rect.zw);
    vec2 he = 0.5 * (v_rect.zw - v_rect.xy);
    float blur = max(v_meta.y, 1.0);
    vec2 q = abs(v_pos - cen) - (he - blur * 0.5);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    alpha *= smoothstep(blur * 0.75, -blur * 0.5, d);
  } else if (mode < 1.5) {
    vec2 dEdge = min(v_pos - v_rect.xy, v_rect.zw - v_pos);
    float aa = clamp(min(dEdge.x, dEdge.y) + 0.5, 0.0, 1.0);
    alpha *= aa;
  } else if (mode < 2.5) {
    vec2 p0 = v_rect.xy, p1 = v_rect.zw;
    vec2 ba = p1 - p0;
    float len = max(length(ba), 1e-4);
    vec2 u = ba / len;
    vec2 pa = v_pos - p0;
    float proj = dot(pa, u);
    float dist = length(pa - u * clamp(proj, 0.0, len));
    float aa = clamp(v_meta.y - dist + 0.5, 0.0, 1.0);
    alpha *= aa;
    if (v_meta.z > 0.5) {
      float ph = fract(proj / v_meta.z);
      if (ph > v_meta.w) alpha = 0.0;
    }
  } else {
    vec2 cen = 0.5 * (v_rect.xy + v_rect.zw);
    vec2 rad = max(0.5 * (v_rect.zw - v_rect.xy), 1.0);
    float d = length((v_pos - cen) / rad);
    alpha *= smoothstep(1.0, 0.25, d);
  }
  o = vec4(v_col.rgb * alpha, alpha);
  o1 = vec4(0.0, 0.0, 0.0, alpha);
}`;

  const CLIFF_VERT = `#version 300 es
layout(location=0) in vec4 a_ab;
layout(location=1) in vec4 a_cd;
layout(location=2) in vec4 a_info;
uniform vec2 u_res;
uniform vec2 u_cam;
uniform float u_px;
out vec2 v_world;
out vec2 v_uv;
flat out float v_side;
void main() {
  int id = gl_VertexID;
  vec2 pos = id == 0 ? a_ab.xy : id == 1 ? a_ab.zw : id == 2 ? a_cd.xy : a_cd.zw;
  v_uv = vec2((id & 1) == 1 ? 1.0 : 0.0, id >= 2 ? 1.0 : 0.0);
  v_world = vec2(
    u_cam.x + (pos.x - 0.5 * u_res.x) / u_px,
    u_cam.y + (pos.y - 0.5 * u_res.y) / u_px
  );
  v_side = a_info.x;
  gl_Position = vec4(pos / u_res * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

  const CLIFF_FRAG = `#version 300 es
precision highp float;
in vec2 v_world;
in vec2 v_uv;
flat in float v_side;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
${GLSL_NOISE}

void main() {
  float along = (v_side < 1.5) ? v_world.y : v_world.x;
  float n1 = fbm(vec2(along * 0.032, v_uv.y * 4.2));
  float strata = sin(v_uv.y * 15.0 + n1 * 4.8) * 0.5 + 0.5;
  float cracks = smoothstep(0.66, 0.88, vnoise(vec2(along * 0.08, v_uv.y * 2.0)));

  vec3 cliffColor;
  if (v_side > 1.5 && v_side < 2.5) {
    vec3 c1 = vec3(0.90, 0.67, 0.42);
    vec3 c2 = vec3(0.69, 0.43, 0.22);
    cliffColor = mix(c2, c1, strata * 0.62 + 0.28);
    cliffColor *= mix(0.80, 1.08, v_uv.y);
  } else if (v_side > 2.5) {
    vec3 c1 = vec3(0.44, 0.24, 0.13);
    vec3 c2 = vec3(0.22, 0.12, 0.06);
    cliffColor = mix(c2, c1, strata * 0.65 + 0.12);
  } else {
    vec3 c1 = vec3(0.64, 0.39, 0.21);
    vec3 c2 = vec3(0.32, 0.18, 0.09);
    cliffColor = mix(c2, c1, strata * 0.68 + n1 * 0.22);
    if (v_side > 0.5) cliffColor *= 0.90;
  }
  cliffColor *= (1.0 - cracks * 0.28);
  cliffColor *= smoothstep(-0.22, 0.32, v_uv.y);
  if (v_uv.y > 0.91) {
    cliffColor = mix(cliffColor, vec3(0.30, 0.17, 0.09), 0.30);
  }
  o = vec4(cliffColor, 1.0);
  o1 = vec4(0.0, 0.0, 0.0, 1.0);
}`;

  const MESA_VERT = `#version 300 es
layout(location=0) in vec4 a_rect;
layout(location=1) in vec4 a_adj;
uniform vec2 u_res;
uniform vec2 u_cam;
uniform float u_px;
out vec2 v_pos;
out vec2 v_world;
flat out vec4 v_rect;
flat out vec4 v_adj;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  v_pos = mix(a_rect.xy, a_rect.zw, c);
  v_world = vec2(
    u_cam.x + (v_pos.x - 0.5 * u_res.x) / u_px,
    u_cam.y + (v_pos.y - 0.5 * u_res.y) / u_px
  );
  v_rect = a_rect;
  v_adj = a_adj;
  gl_Position = vec4(v_pos / u_res * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

  const MESA_FRAG = `#version 300 es
precision highp float;
in vec2 v_pos;
in vec2 v_world;
flat in vec4 v_rect;
flat in vec4 v_adj;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
${GLSL_NOISE}

void main() {
  float n1 = fbm(v_world * 0.008);
  float n2 = fbm(v_world * 0.025 + vec2(4.1, 7.9));
  vec3 mesaLight = vec3(0.945, 0.847, 0.647);
  vec3 mesaMid   = vec3(0.865, 0.725, 0.495);
  vec3 mesaPatch = vec3(0.765, 0.600, 0.390);
  vec3 col = mix(mesaPatch, mesaLight, smoothstep(0.22, 0.78, n1 * 0.65 + n2 * 0.35));
  col = mix(col, mesaMid, 0.32);

  float cell = 132.0;
  vec2 gid = floor(v_world / cell);
  vec3 rnd = vec3(hash22(gid + 5.1), hash12(gid + 9.3));
  if (rnd.z > 0.66) {
    vec2 cen = (gid + 0.25 + 0.5 * rnd.xy) * cell;
    vec2 rel = v_world - cen;
    float r = 4.5 + fract(rnd.z * 19.0) * 6.5;
    float d = length(rel);
    if (d < r * 1.3) {
      float ang = atan(rel.y, rel.x) + rnd.x * 6.283;
      float star = 0.62 + 0.38 * cos(ang * 9.0);
      float m = smoothstep(r * star + 0.7, r * star - 0.7, d);
      vec3 plant = rnd.x > 0.5 ? vec3(0.58, 0.73, 0.61) : vec3(0.50, 0.65, 0.38);
      col = mix(col, plant, m * 0.9);
    }
  }

  float dLeft = v_pos.x - v_rect.x;
  float dRight = v_rect.z - v_pos.x;
  float dTop = v_pos.y - v_rect.y;
  float dBot = v_rect.w - v_pos.y;
  float minEdge = 1e6;
  if (v_adj.x < 0.5) minEdge = min(minEdge, dLeft);
  if (v_adj.y < 0.5) minEdge = min(minEdge, dRight);
  if (v_adj.z < 0.5) minEdge = min(minEdge, dTop);
  if (v_adj.w < 0.5) minEdge = min(minEdge, dBot);
  float edgeNoise = (n2 - 0.5) * 3.8;
  float rimD = minEdge + edgeNoise;
  if (rimD < 3.4) {
    float rimFade = smoothstep(0.0, 3.4, rimD);
    bool isLit = (v_adj.z < 0.5 && dTop < 5.5) || (v_adj.y < 0.5 && dRight < 5.5);
    vec3 rimCol = isLit ? vec3(0.98, 0.90, 0.74) : vec3(0.32, 0.18, 0.09);
    col = mix(rimCol, col, rimFade * 0.75 + 0.25);
  }
  o = vec4(col, 1.0);
  o1 = vec4(0.0, 0.0, 0.0, 1.0);
}`;

  const BIRD_VERT = `#version 300 es
layout(location=0) in vec4 a_posSpan;
layout(location=1) in vec4 a_state;
uniform vec2 u_res;
out vec2 v_uv;
flat out float v_flap;
flat out float v_isShadow;
flat out float v_alpha;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float span = a_posSpan.z * 1.45;
  float ang = a_posSpan.w;
  float cs = cos(ang), sn = sin(ang);
  vec2 local = c * span;
  vec2 rot = vec2(local.x * cs - local.y * sn, local.x * sn + local.y * cs);
  vec2 pos = a_posSpan.xy + rot;
  v_uv = c * 1.45;
  v_flap = a_state.x;
  v_isShadow = a_state.y;
  v_alpha = a_state.z;
  gl_Position = vec4(pos / u_res * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

  const BIRD_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
flat in float v_flap;
flat in float v_isShadow;
flat in float v_alpha;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;

void main() {
  float x = v_uv.x;
  float ay = abs(v_uv.y);
  float wingSweep = -0.35 * ay + 0.22 * v_flap * ay * ay;
  float wingThick = max(0.0, (1.0 - smoothstep(0.0, 0.96, ay)) * 0.14 + 0.03);
  float inWing = (ay < 0.98) ? smoothstep(wingThick + 0.04, wingThick - 0.02, abs(x - wingSweep)) : 0.0;
  float inBody = smoothstep(0.09, 0.03, ay) * smoothstep(0.45, 0.20, abs(x + 0.06));
  float inTail = (x < -0.18 && x > -0.42) ? smoothstep(0.18 * (-x - 0.12) * 3.0 + 0.03, 0.02, ay) : 0.0;
  float shape = clamp(max(max(inWing, inBody), inTail), 0.0, 1.0);
  if (shape < 0.02) discard;
  vec3 col = v_isShadow > 0.5 ? vec3(0.08, 0.05, 0.03) : vec3(0.16, 0.11, 0.08);
  float a = shape * v_alpha;
  o = vec4(col * a, a);
  o1 = vec4(0.0, 0.0, 0.0, a);
}`;

  // Textured quad shader for native WebGL2 Canvas UI overlay (zero HTML!)
  const UI_QUAD_VERT = `#version 300 es
uniform vec4 u_rect; // x0, y0, x1, y1 in screen px (top-left origin)
uniform vec2 u_res;
out vec2 v_uv;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 pos = mix(u_rect.xy, u_rect.zw, c);
  v_uv = c;
  gl_Position = vec4(pos / u_res * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

  const UI_QUAD_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
in vec2 v_uv;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
void main() {
  vec4 c = texture(u_tex, v_uv);
  o = vec4(c.rgb * c.a, c.a);
  o1 = vec4(0.0, 0.0, 0.0, c.a);
}`;

  /* ========================================================================
     3. DESERT GL CONTEXT MANAGER (NON-DESTRUCTIVE VAO & STATE ISOLATION)
     ======================================================================== */
  const ctxMap = new WeakMap();

  function compileProgram(gl, vSrc, fSrc, label) {
    const p = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      console.warn(`[arras-mod] ${label} VS:`, gl.getShaderInfoLog(vs));
      return null;
    }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      console.warn(`[arras-mod] ${label} FS:`, gl.getShaderInfoLog(fs));
      return null;
    }
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn(`[arras-mod] ${label} link:`, gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  function ensureGLState(gl) {
    let g = ctxMap.get(gl);
    if (g) return g;

    // CRITICAL: Preserve Ce's active VAO, ARRAY_BUFFER, ACTIVE_TEXTURE, and TEXTURE4 glyph binding!
    const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const prevBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const prevActive = gl.getParameter(gl.ACTIVE_TEXTURE);

    const floorProg = compileProgram(gl, FULLSCREEN_VERT, DESERT_FLOOR_FRAG, 'DesertFloor');
    const solidProg = compileProgram(gl, SOLID_VERT, SOLID_FRAG, 'SolidOverlay');
    const cliffProg = compileProgram(gl, CLIFF_VERT, CLIFF_FRAG, 'CliffWalls');
    const mesaProg = compileProgram(gl, MESA_VERT, MESA_FRAG, 'MesaTops');
    const birdProg = compileProgram(gl, BIRD_VERT, BIRD_FRAG, 'DesertBirds');
    const uiProg = compileProgram(gl, UI_QUAD_VERT, UI_QUAD_FRAG, 'NativeUIQuad');

    const emptyVao = gl.createVertexArray();
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, 65536, gl.DYNAMIC_DRAW);

    gl.activeTexture(gl.TEXTURE12);
    const prevTex12 = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const uiTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, uiTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, prevTex12);
    gl.activeTexture(prevActive);

    // Restore exact original VAO and ARRAY_BUFFER!
    gl.bindVertexArray(prevVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, prevBuf);

    const birds = [];
    for (let i = 0; i < 12; i++) {
      birds.push({
        wx: (Math.random() - 0.5) * 4000,
        wy: (Math.random() - 0.5) * 4000,
        heading: -0.4 + (Math.random() - 0.5) * 1.4,
        speed: 140 + Math.random() * 90,
        phase: Math.random() * Math.PI * 2,
        flapSpeed: 5.0 + Math.random() * 2.5,
        span: 13 + Math.random() * 6,
        alt: 55 + Math.random() * 45
      });
    }

    g = {
      emptyVao, vao, vbo, vboBytes: 65536,
      uiTex, uiTexW: 0, uiTexH: 0, uiVersion: -1,
      floor: floorProg && {
        p: floorProg,
        uRes: gl.getUniformLocation(floorProg, 'u_res'),
        uCam: gl.getUniformLocation(floorProg, 'u_cam'),
        uPx: gl.getUniformLocation(floorProg, 'u_px'),
        uTime: gl.getUniformLocation(floorProg, 'u_time'),
        uClouds: gl.getUniformLocation(floorProg, 'u_clouds')
      },
      solid: solidProg && {
        p: solidProg,
        uRes: gl.getUniformLocation(solidProg, 'u_res')
      },
      cliff: cliffProg && {
        p: cliffProg,
        uRes: gl.getUniformLocation(cliffProg, 'u_res'),
        uCam: gl.getUniformLocation(cliffProg, 'u_cam'),
        uPx: gl.getUniformLocation(cliffProg, 'u_px')
      },
      mesa: mesaProg && {
        p: mesaProg,
        uRes: gl.getUniformLocation(mesaProg, 'u_res'),
        uCam: gl.getUniformLocation(mesaProg, 'u_cam'),
        uPx: gl.getUniformLocation(mesaProg, 'u_px')
      },
      bird: birdProg && {
        p: birdProg,
        uRes: gl.getUniformLocation(birdProg, 'u_res')
      },
      ui: uiProg && {
        p: uiProg,
        uRect: gl.getUniformLocation(uiProg, 'u_rect'),
        uRes: gl.getUniformLocation(uiProg, 'u_res'),
        uTex: gl.getUniformLocation(uiProg, 'u_tex')
      },
      birds,
      lastT: performance.now(),
      scratch: new Float32Array(16384),
      ready: !!(floorProg && solidProg && cliffProg && mesaProg && birdProg)
    };
    ctxMap.set(gl, g);
    return g;
  }

  function saveGLState(gl) {
    const activeTex = gl.getParameter(gl.ACTIVE_TEXTURE);
    const wasScissor = gl.isEnabled(gl.SCISSOR_TEST);
    return {
      vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
      abuf: gl.getParameter(gl.ARRAY_BUFFER_BINDING),
      prog: gl.getParameter(gl.CURRENT_PROGRAM),
      activeTex,
      tex2d: gl.getParameter(gl.TEXTURE_BINDING_2D),
      wasBlend: gl.isEnabled(gl.BLEND),
      wasScissor,
      scissorBox: wasScissor ? gl.getParameter(gl.SCISSOR_BOX) : null
    };
  }

  function restoreGLState(gl, _, st) {
    if (st.wasScissor && st.scissorBox) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(st.scissorBox[0], st.scissorBox[1], st.scissorBox[2], st.scissorBox[3]);
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }
    if (!st.wasBlend) gl.disable(gl.BLEND);
    gl.bindVertexArray(st.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.abuf);
    gl.useProgram(st.prog);
    gl.activeTexture(st.activeTex);
    gl.bindTexture(gl.TEXTURE_2D, st.tex2d);
    if (_) _.used = null;
  }

  function uploadAndDrawInstanced(gl, g, prog, floatsData, strideFloats, attribCounts, instanceCount) {
    if (!instanceCount || !prog) return;
    const byteLen = instanceCount * strideFloats * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
    if (byteLen > g.vboBytes) {
      g.vboBytes = Math.max(byteLen, g.vboBytes * 2);
      gl.bufferData(gl.ARRAY_BUFFER, g.vboBytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, floatsData.subarray(0, instanceCount * strideFloats));
    let off = 0;
    for (let i = 0; i < 3; i++) {
      if (i < attribCounts.length) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, attribCounts[i], gl.FLOAT, false, strideFloats * 4, off);
        gl.vertexAttribDivisor(i, 1);
        off += attribCounts[i] * 4;
      } else {
        gl.disableVertexAttribArray(i);
      }
    }
    gl.useProgram(prog);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instanceCount);
  }

  MOD.drawCanvasQuad = function (gl, g, canvasEl, x0, y0, x1, y1, W, H, needsUpload) {
    if (!g || !g.ui || !canvasEl) return;
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, g.uiTex);
    if (needsUpload || g.uiTexW !== canvasEl.width || g.uiTexH !== canvasEl.height) {
      g.uiTexW = canvasEl.width;
      g.uiTexH = canvasEl.height;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl);
    }
    gl.bindVertexArray(g.emptyVao);
    gl.useProgram(g.ui.p);
    gl.uniform4f(g.ui.uRect, x0, y0, x1, y1);
    gl.uniform2f(g.ui.uRes, W, H);
    gl.uniform1i(g.ui.uTex, 12);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, null);
  };

  /* ========================================================================
     4. FRAME INSTANCE & NATIVE WASM UI ANALYZER
     ======================================================================== */
  function analyzeFrame(m, u8, f32, instBase, instCount, W, H) {
    let cam = null;
    let roomClear = null;
    let bloomCmdIdx = -1;

    // Collect active drawn non-text ranges from command buffer `m`
    const activeRanges = [];
    let inTextGroup = false;
    for (let e = 0; e < m.length; e += 5) {
      const op = m[e];
      if (op === 5 && !roomClear) {
        const x0 = 65535 & m[e + 2], y0 = m[e + 2] >>> 16;
        const x1 = 65535 & m[e + 3], y1 = m[e + 3] >>> 16;
        if ((x1 - x0) > W * 0.15 && (y1 - y0) > H * 0.15) {
          roomClear = [x0, y0, x1, y1];
        }
      } else if (op === 7) {
        const fl = new Float32Array(m.buffer, m.byteOffset + 4 * (e + 1), 4);
        const fovH = m[e + 3];
        if (fovH > 0) cam = { x: fl[0], y: fl[1], fovH, px: H / fovH, valid: true };
      } else if (op === 10) {
        const fl = new Float32Array(m.buffer, m.byteOffset + 4 * (e + 1), 4);
        const fovF = fl[2];
        if (fovF > 0) cam = { x: fl[0], y: fl[1], fovH: fovF, px: H / fovF, valid: true };
        e += 5;
      } else if (op === 1) {
        inTextGroup = true;
      } else if (op === 2) {
        inTextGroup = false;
      } else if (op === 6 && bloomCmdIdx === -1) {
        bloomCmdIdx = e;
      } else if (op === 0 && !inTextGroup) {
        activeRanges.push([m[e + 1], m[e + 1] + m[e + 2], e]);
      } else if (op === 4 && !inTextGroup) {
        activeRanges.push([m[e + 1], m[e + 1] + 1, e]);
      }
    }

    const hasWorldCam = !!(cam && cam.valid);
    if (!cam) {
      const fovEst = Math.max(200, (MOD.serverFov || 1386) * (MOD.zoomScale || 1.0));
      cam = { x: MOD.bodyX || 0, y: MOD.bodyY || 0, fovH: fovEst, px: H / fovEst, valid: false };
    }
    MOD.cam = cam;
    MOD.roomPx = roomClear;

    // Detect WASM Open Options Side Menu & sample exact active Theme colors (Light / Dark / Custom!)
    const tabGroups = new Map();
    const greenTabs = [];
    let optPanel = null;
    let optPanelRgb = null;
    let optClose = null;
    let optCloseRgb = null;
    let minimapRect = null;

    for (const [rs, re] of activeRanges) {
      for (let i = rs; i < re; i++) {
        const bi = instBase + 64 * i;
        const fi = bi >> 2;
        const k = u8[bi + 56] & 15;
        const flags = u8[bi + 56] >> 4;
        const rC = u8[bi + 48], gC = u8[bi + 49], bC = u8[bi + 50];
        const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
        const rw = x1 - x0, rh = y1 - y0;

        // Top-left green arrow tabs (full or collapsed arrows): x0 <= 2
        if (k === 3 && (flags & 1) !== 0 && x0 <= 2 && x1 >= 8 && x1 <= 240 && y0 >= 0 && y1 < H * 0.45 && rh >= 12 && rh <= 48 && gC > rC + 25 && gC > bC + 40) {
          greenTabs.push({ x0, y0, x1, y1, rw, rh });
        }
        // Theme-agnostic Options left column tab candidates: stacked left-side rects (2..70, w=50..220, h=18..56)
        if (k === 3 && (flags & 1) !== 0 && x0 >= 2 && x0 <= 70 && rw >= 50 && rw <= 220 && rh >= 18 && rh <= 56 && y0 >= 2 && y1 <= H * 0.92) {
          const gKey = `${Math.round(x0 / 4) * 4}_${Math.round(x1 / 4) * 4}`;
          let grp = tabGroups.get(gKey);
          if (!grp) { grp = []; tabGroups.set(gKey, grp); }
          grp.push({ x0, y0, x1, y1, rw, rh, rgb: [rC, gC, bC], key: `${rC},${gC},${bC}` });
        }
        // Open Options main backdrop (k === 4 filled panel on left, any theme color)
        if (k === 4 && (flags & 1) !== 0 && x0 >= 2 && x0 <= 70 && y0 >= 2 && y0 <= 60 && rw >= 220 && rw <= W * 0.70 && rh >= H * 0.30) {
          if (!optPanel || rw * rh > (optPanel.x1 - optPanel.x0) * (optPanel.y1 - optPanel.y0)) {
            optPanel = { x0, y0, x1, y1 };
            optPanelRgb = [rC, gC, bC];
          }
        }
        // Red [X] close button inside Options
        if (k === 3 && (flags & 1) !== 0 && rC > 170 && gC < 105 && bC < 105 && rw >= 14 && rw <= 40 && Math.abs(rw - rh) < 4 && y0 < H * 0.22 && x1 < W * 0.72) {
          optClose = { x0, y0, x1, y1, cx: 0.5 * (x0 + x1), cy: 0.5 * (y0 + y1) };
          optCloseRgb = [rC, gC, bC];
        }
      }
    }

    // Pick largest vertically aligned column group (>= 6 stacked tabs = Options Game..Presets)
    let optTabs = [];
    for (const grp of tabGroups.values()) {
      if (grp.length >= 6 && grp.length > optTabs.length) {
        optTabs = grp;
      }
    }

    // Sample active theme palette from live WASM panel/tabs/checkboxes
    let theme = null;
    if (optPanel && optTabs.length >= 6) {
      const counts = new Map();
      for (const t of optTabs) counts.set(t.key, (counts.get(t.key) || 0) + 1);
      let tabRgb = optTabs[0].rgb, maxCnt = 0;
      for (const t of optTabs) {
        const c = counts.get(t.key);
        if (c > maxCnt) { maxCnt = c; tabRgb = t.rgb; }
      }
      // Look for any checked green checkbox/slider & stroke border inside optPanel
      let accentGreen = null;
      let borderRgb = [17, 17, 17];
      for (const [rs, re] of activeRanges) {
        for (let i = rs; i < re; i++) {
          const bi = instBase + 64 * i, fi = bi >> 2;
          const k = u8[bi + 56] & 15, flags = u8[bi + 56] >> 4;
          const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
          if (x0 < optPanel.x0 - 3 || x1 > optPanel.x1 + 3 || y0 < optPanel.y0 - 3 || y1 > optPanel.y1 + 3) continue;
          const rC = u8[bi + 48], gC = u8[bi + 49], bC = u8[bi + 50];
          const rw = x1 - x0, rh = y1 - y0;
          if (k === 3 && (flags & 1) !== 0 && !accentGreen && gC > rC + 25 && gC > bC + 25 && rw >= 10 && rw <= 160 && rh >= 8 && rh <= 28) {
            accentGreen = [rC, gC, bC];
          }
          if (k === 3 && (flags & 2) !== 0 && Math.abs(x0 - optTabs[0].x0) < 3 && Math.abs(x1 - optTabs[0].x1) < 3) {
            borderRgb = [rC, gC, bC];
          }
        }
      }
      const lum = 0.299 * optPanelRgb[0] + 0.587 * optPanelRgb[1] + 0.114 * optPanelRgb[2];
      const toCss = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
      theme = {
        panelBg: toCss(optPanelRgb),
        tabBg: toCss(tabRgb),
        border: toCss(borderRgb),
        accent: accentGreen ? toCss(accentGreen) : (lum < 128 ? '#18c918' : '#8abc3f'),
        closeRed: optCloseRgb ? toCss(optCloseRgb) : '#e03e41',
        textCol: lum > 210 ? '#18181a' : '#ffffff',
        isDark: lum < 128
      };
      MOD._lastTheme = theme;
    }

    let ui = {
      greenTabs,
      optionsOpen: !!(optPanel && optTabs.length >= 6),
      optPanel,
      optTabs,
      optClose,
      theme: theme || MOD._lastTheme || null,
      desertTab: null
    };

    if (ui.optionsOpen) {
      optTabs.sort((a, b) => a.y0 - b.y0);
      const last = optTabs[optTabs.length - 1];
      const first = optTabs[0];
      const stride = optTabs.length > 1 ? (last.y0 - first.y0) / (optTabs.length - 1) : (last.rh + 1.4);
      const gap = Math.max(0.5, stride - last.rh);
      const tabY0 = last.y1 + gap;
      if (tabY0 + last.rh <= optPanel.y1 + 2) {
        ui.desertTab = {
          x0: last.x0,
          y0: tabY0,
          x1: last.x1,
          y1: tabY0 + last.rh,
          tabsX0: first.x0,
          tabsX1: first.x1,
          tabsTopY0: first.y0,
          tabsBotY1: last.y1
        };
      }
    }
    MOD.detectedUI = ui;

    // Determine worldEndInst strictly from active draw ranges
    let worldEndInst = instCount;
    if (bloomCmdIdx !== -1) {
      let maxIdx = 0;
      for (const [rs, re, cmdIdx] of activeRanges) {
        if (cmdIdx < bloomCmdIdx && re > maxIdx) maxIdx = re;
      }
      worldEndInst = Math.min(instCount, maxIdx);
    } else if (hasWorldCam) {
      for (const [rs, re] of activeRanges) {
        for (let i = rs; i < re; i++) {
          const bi = instBase + 64 * i;
          const fi = bi >> 2;
          const k = u8[bi + 56] & 15;
          const flags = u8[bi + 56] >> 4;
          if (k === 3) {
            const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
            const rw = x1 - x0, rh = y1 - y0;
            const cx = 0.5 * (x0 + x1);
            const rC = u8[bi + 48], gC = u8[bi + 49], bC = u8[bi + 50];
            const isBottomBar = y0 > H * 0.88 && rh < 54 && rw > W * 0.14 && Math.abs(cx - W * 0.5) < W * 0.22 && (flags & 8) !== 0;
            const isLeaderboardBar = x0 > W * 0.78 && x1 > W * 0.92 && y0 < H * 0.35 && rw > 80 && rh < 34 && (flags & 8) !== 0;
            const isMinimapFrame = x0 > W * 0.70 && y0 > H * 0.65 && x1 > W * 0.90 && y1 > H * 0.88 && rw >= 100 && rh >= 100 && Math.abs(rw - rh) < 40;
            const isGreenSideBtn = (x0 <= 2 || x1 >= W - 2) && y1 < H * 0.45 && rh >= 12 && rh <= 48 && gC > rC + 25 && gC > bC + 40;
            const isOptTabBtn = ui.optionsOpen && x0 >= optPanel.x0 - 2 && x1 <= optPanel.x1 + 2 && y0 >= optPanel.y0 - 2 && y1 <= optPanel.y1 + 2;
            if (isBottomBar || isLeaderboardBar || isMinimapFrame || isGreenSideBtn || isOptTabBtn) {
              worldEndInst = i;
              break;
            }
          } else if (k === 4 && ui.optionsOpen) {
            const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
            if (x0 >= optPanel.x0 - 2 && x1 <= optPanel.x1 + 2 && y0 >= optPanel.y0 - 2 && y1 <= optPanel.y1 + 2) {
              worldEndInst = i;
              break;
            }
          }
        }
        if (worldEndInst < instCount) break;
      }
    }

    // Minimap detection inside HUD [worldEndInst .. instCount)
    if (hasWorldCam) {
      for (const [rs, re] of activeRanges) {
        for (let i = Math.max(rs, worldEndInst); i < re; i++) {
          const bi = instBase + 64 * i;
          const fi = bi >> 2;
          const k = u8[bi + 56] & 15;
          if (k === 3) {
            const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
            const rw = x1 - x0, rh = y1 - y0;
            if (x0 > W * 0.70 && y0 > H * 0.62 && x1 > W * 0.88 && y1 > H * 0.85 && rw >= 95 && rh >= 95 && rw <= W * 0.4 && Math.abs(rw - rh) < 45) {
              if (!minimapRect || rw * rh > (minimapRect[2] - minimapRect[0]) * (minimapRect[3] - minimapRect[1])) {
                minimapRect = [x0, y0, x1, y1];
              }
            }
          }
        }
      }
    }

    const wallCandidates = [];
    const entityIndices = [];
    const entityShadows = [];

    // ONLY classify walls & 3D entities during active world rendering (`hasWorldCam === true`)!
    if (hasWorldCam) {
      const worldUnitsMin = 34;
      const minWallPx = Math.max(18, worldUnitsMin * cam.px);
      const halfW = W * 0.5, halfH = H * 0.5;

      for (const [rs, re] of activeRanges) {
        if (rs >= worldEndInst) continue;
        const limit = Math.min(re, worldEndInst);
        for (let i = rs; i < limit; i++) {
          const bi = instBase + 64 * i;
          const fi = bi >> 2;
          const k = u8[bi + 56] & 15;
          const flags = u8[bi + 56] >> 4;
          const alpha = f32[fi + 15];

          if (k === 3 && (flags & 1) !== 0 && alpha > 0.85 && (flags & 8) === 0) {
            const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
            const rw = x1 - x0, rh = y1 - y0;
            if (rw >= minWallPx && rh >= minWallPx && rw < W * 0.85 && rh < H * 0.85) {
              const rC = u8[bi + 48], gC = u8[bi + 49], bC = u8[bi + 50];
              const sat = Math.max(rC, gC, bC) - Math.min(rC, gC, bC);
              // Ignore saturated UI buttons/bases, open Options grey panels, and edge tabs
              const inOptPanel = ui.optionsOpen && x0 >= optPanel.x0 - 2 && x1 <= optPanel.x1 + 2 && y0 >= optPanel.y0 - 2 && y1 <= optPanel.y1 + 2;
              const isEdgeTab = (x0 <= 2 || x1 >= W - 2) && rh < 55 && rw > rh * 1.8;
              if (!inOptPanel && !isEdgeTab && sat <= 24 && rC >= 40 && rC <= 222) {
                const colorKey = (rC << 16) | (gC << 8) | bC;
                wallCandidates.push({ idx: i, bi, fi, x0, y0, x1, y1, halfW, halfH, rw, rh, colorKey });
              }
            }
          } else if ((k === 1 || k === 10 || k === 4) && alpha > 0.15) {
            const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
            const rw = x1 - x0, rh = y1 - y0;
            const inOptPanel = ui.optionsOpen && x0 >= optPanel.x0 - 2 && x1 <= optPanel.x1 + 2 && y0 >= optPanel.y0 - 2 && y1 <= optPanel.y1 + 2;
            const isTinyUiArrow = rw < 14 && rh < 14 && (x0 < 100 || x0 > W - 100) && y0 < 100;
            if (!inOptPanel && !isTinyUiArrow && rw > 3 && rw < W * 0.6) {
              entityIndices.push({ idx: i, bi, fi, k, x0, y0, x1, y1, rw, rh, alpha });
              if (k === 1 && rw > 5 && alpha > 0.45) {
                entityShadows.push({ cx: f32[fi + 4], cy: f32[fi + 5], rad: f32[fi + 6], alpha });
              }
            }
          }
        }
      }
    }

    let walls = wallCandidates;
    if (wallCandidates.length >= 2) {
      const counts = new Map();
      for (const wc of wallCandidates) counts.set(wc.colorKey, (counts.get(wc.colorKey) || 0) + 1);
      let bestColor = wallCandidates[0].colorKey, bestCount = 0;
      for (const [ck, cnt] of counts) {
        if (cnt > bestCount) { bestCount = cnt; bestColor = ck; }
      }
      if (bestCount >= 2) walls = wallCandidates.filter(w => w.colorKey === bestColor);
    }

    return { cam, hasWorldCam, roomClear, worldEndInst, minimapRect, walls, entityIndices, entityShadows, ui };
  }

  /* ========================================================================
     5. MAIN RENDER HOOK EXECUTED INSIDE `Ro`
     ======================================================================== */
  MOD.renderRoPre = function (gl, _, W, H, instPtr, instCount, m, u8, f32) {
    const cfg = MOD.cfg;
    const g = ensureGLState(gl);

    // ALWAYS clear our custom bit flags first so retained static WASM UI/wall instances reset cleanly!
    for (let i = 0; i < instCount; i++) {
      u8[instPtr + 64 * i + 57] &= ~(128 | 16);
    }

    const info = analyzeFrame(m, u8, f32, instPtr, instCount, W, H);
    info.g = g;

    if (info.hasWorldCam && info.walls.length > 0) {
      MOD.updateDynamicMazeFromWalls(info.walls, info.cam.x, info.cam.y, info.cam.px);
    }

    if (info.hasWorldCam && cfg.desertRtx) {
      if (cfg.desertWalls3d) {
        for (const w of info.walls) u8[w.bi + 57] |= 128;
      }
      if (cfg.desertMetallic) {
        for (const ent of info.entityIndices) u8[ent.bi + 57] |= 16;
      }
    }

    return info;
  };

  MOD.renderRoWorldFloor = function (gl, _, info, W, H) {
    const cfg = MOD.cfg;
    const g = info && info.g;
    if (!g || !g.ready || !info.hasWorldCam) return;

    const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
    const wantFloor = cfg.desertRtx && cfg.desertDunes && g.floor;
    const wantDeadEnds = cfg.deadEnds && maze && maze.cells.length > 0;
    const wantWalls = cfg.desertRtx && cfg.desertWalls3d && info.walls.length > 0;
    const wantShadows = cfg.desertRtx && cfg.desertMetallic && info.entityShadows.length > 0;

    if (!wantFloor && !wantDeadEnds && !wantWalls && !wantShadows) return;

    const st = saveGLState(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 1. Desert Canyon Terrain Floor
    if (wantFloor) {
      let scissored = false;
      if (info.roomClear) {
        const [rx0, ry0, rx1, ry1] = info.roomClear;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(rx0, H - ry1, rx1 - rx0, ry1 - ry0);
        scissored = true;
      }
      gl.bindVertexArray(g.emptyVao);
      gl.useProgram(g.floor.p);
      gl.uniform2f(g.floor.uRes, W, H);
      gl.uniform2f(g.floor.uCam, info.cam.x, info.cam.y);
      gl.uniform1f(g.floor.uPx, info.cam.px);
      gl.uniform1f(g.floor.uTime, performance.now() * 0.001);
      gl.uniform1f(g.floor.uClouds, cfg.desertClouds ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (scissored) {
        if (st.wasScissor && st.scissorBox) gl.scissor(st.scissorBox[0], st.scissorBox[1], st.scissorBox[2], st.scissorBox[3]);
        else gl.disable(gl.SCISSOR_TEST);
      }
    }

    gl.bindVertexArray(g.vao);

    // 2. Highlight Dead Ends in Red on Arena Floor
    if (wantDeadEnds) {
      const buf = ensureScratch(g, maze.cells.length * 12);
      const halfW = W * 0.5, halfH = H * 0.5;
      const px = info.cam.px;
      let count = 0;
      for (let i = 0; i < maze.cells.length; i++) {
        const [cx, cy] = maze.cells[i];
        const wx0 = maze.x1 + cx * maze.cellW;
        const wy0 = maze.y1 + cy * maze.cellH;
        const sx0 = (wx0 - info.cam.x) * px + halfW;
        const sy0 = (wy0 - info.cam.y) * px + halfH;
        const sx1 = sx0 + maze.cellW * px;
        const sy1 = sy0 + maze.cellH * px;
        if (sx1 < -10 || sy1 < -10 || sx0 > W + 10 || sy0 > H + 10) continue;
        const k = count * 12;
        buf[k] = sx0; buf[k + 1] = sy0; buf[k + 2] = sx1; buf[k + 3] = sy1;
        buf[k + 4] = 0.88; buf[k + 5] = 0.22; buf[k + 6] = 0.16; buf[k + 7] = 0.34;
        buf[k + 8] = 1.0; buf[k + 9] = 0.0; buf[k + 10] = 0.0; buf[k + 11] = 0.0;
        count++;
      }
      if (count > 0) {
        gl.useProgram(g.solid.p);
        gl.uniform2f(g.solid.uRes, W, H);
        uploadAndDrawInstanced(gl, g, g.solid.p, buf, 12, [4, 4, 4], count);
      }
    }

    // 3. 2.5D Sandstone Mesa Walls
    if (wantWalls) {
      const walls = info.walls;
      const nW = walls.length;
      const adj = new Uint8Array(nW * 4);
      for (let i = 0; i < nW; i++) {
        const a = walls[i];
        for (let j = i + 1; j < nW; j++) {
          const b = walls[j];
          const ovY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          if (ovY > 6) {
            if (Math.abs(a.x0 - b.x1) <= 3.0) { adj[i * 4] = 1; adj[j * 4 + 1] = 1; }
            if (Math.abs(a.x1 - b.x0) <= 3.0) { adj[i * 4 + 1] = 1; adj[j * 4] = 1; }
          }
          const ovX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          if (ovX > 6) {
            if (Math.abs(a.y0 - b.y1) <= 3.0) { adj[i * 4 + 2] = 1; adj[j * 4 + 3] = 1; }
            if (Math.abs(a.y1 - b.y0) <= 3.0) { adj[i * 4 + 3] = 1; adj[j * 4 + 2] = 1; }
          }
        }
      }

      const shadowScale = cfg.shadowIntensity;
      const shadowDy = Math.max(8, 22 * Math.max(0.45, Math.min(1.6, info.cam.px * 1.15)));

      const shBuf = ensureScratch(g, nW * 12);
      for (let i = 0; i < nW; i++) {
        const w = walls[i];
        const hasL = adj[i * 4], hasR = adj[i * 4 + 1], hasT = adj[i * 4 + 2];
        const k = i * 12;
        const blur = shadowDy * 0.45;
        shBuf[k] = w.x0 - (hasL ? 0 : blur * 0.35);
        shBuf[k + 1] = w.y0 + (hasT ? 0 : shadowDy * 0.25);
        shBuf[k + 2] = w.x1 + (hasR ? 0 : blur * 0.35);
        shBuf[k + 3] = w.y1 + shadowDy;
        shBuf[k + 4] = 0.09; shBuf[k + 5] = 0.055; shBuf[k + 6] = 0.03; shBuf[k + 7] = shadowScale;
        shBuf[k + 8] = 0.0; shBuf[k + 9] = blur; shBuf[k + 10] = 0.0; shBuf[k + 11] = 0.0;
      }
      gl.useProgram(g.solid.p);
      gl.uniform2f(g.solid.uRes, W, H);
      uploadAndDrawInstanced(gl, g, g.solid.p, shBuf, 12, [4, 4, 4], nW);

      const extrude = 1.0 + (cfg.cliffHeight || 0.048);
      const Cx = W * 0.5, Cy = H * 0.5;
      const cliffBuf = ensureScratch(g, nW * 4 * 12);
      let cliffCount = 0;

      for (let i = 0; i < nW; i++) {
        const w = walls[i];
        const hasL = adj[i * 4], hasR = adj[i * 4 + 1], hasT = adj[i * 4 + 2], hasB = adj[i * 4 + 3];
        const tx0 = Cx + (w.x0 - Cx) * extrude;
        const ty0 = Cy + (w.y0 - Cy) * extrude;
        const tx1 = Cx + (w.x1 - Cx) * extrude;
        const ty1 = Cy + (w.y1 - Cy) * extrude;

        const addCliff = (ax, ay, bx, by, cx, cy, dx, dy, sideId) => {
          const k = cliffCount * 12;
          cliffBuf[k] = ax; cliffBuf[k + 1] = ay; cliffBuf[k + 2] = bx; cliffBuf[k + 3] = by;
          cliffBuf[k + 4] = cx; cliffBuf[k + 5] = cy; cliffBuf[k + 6] = dx; cliffBuf[k + 7] = dy;
          cliffBuf[k + 8] = sideId; cliffBuf[k + 9] = 1.0; cliffBuf[k + 10] = 0.0; cliffBuf[k + 11] = 0.0;
          cliffCount++;
        };

        if (!hasL && tx0 > w.x0 + 0.4) addCliff(w.x0, w.y0, w.x0, w.y1, tx0, ty0, tx0, ty1, 0.0);
        if (!hasR && tx1 < w.x1 - 0.4) addCliff(w.x1, w.y0, w.x1, w.y1, tx1, ty0, tx1, ty1, 1.0);
        if (!hasT && ty0 > w.y0 + 0.4) addCliff(w.x0, w.y0, w.x1, w.y0, tx0, ty0, tx1, ty0, 2.0);
        if (!hasB && ty1 < w.y1 - 0.4) addCliff(w.x0, w.y1, w.x1, w.y1, tx0, ty1, tx1, ty1, 3.0);
      }

      if (cliffCount > 0) {
        gl.useProgram(g.cliff.p);
        gl.uniform2f(g.cliff.uRes, W, H);
        gl.uniform2f(g.cliff.uCam, info.cam.x, info.cam.y);
        gl.uniform1f(g.cliff.uPx, info.cam.px);
        uploadAndDrawInstanced(gl, g, g.cliff.p, cliffBuf, 12, [4, 4, 4], cliffCount);
      }

      const mesaBuf = ensureScratch(g, nW * 8);
      for (let i = 0; i < nW; i++) {
        const w = walls[i];
        const hasL = adj[i * 4], hasR = adj[i * 4 + 1], hasT = adj[i * 4 + 2], hasB = adj[i * 4 + 3];
        const k = i * 8;
        mesaBuf[k]     = Cx + (w.x0 - Cx) * extrude - (hasL ? 0.6 : 0);
        mesaBuf[k + 1] = Cy + (w.y0 - Cy) * extrude - (hasT ? 0.6 : 0);
        mesaBuf[k + 2] = Cx + (w.x1 - Cx) * extrude + (hasR ? 0.6 : 0);
        mesaBuf[k + 3] = Cy + (w.y1 - Cy) * extrude + (hasB ? 0.6 : 0);
        mesaBuf[k + 4] = hasL;
        mesaBuf[k + 5] = hasR;
        mesaBuf[k + 6] = hasT;
        mesaBuf[k + 7] = hasB;
      }
      gl.useProgram(g.mesa.p);
      gl.uniform2f(g.mesa.uRes, W, H);
      gl.uniform2f(g.mesa.uCam, info.cam.x, info.cam.y);
      gl.uniform1f(g.mesa.uPx, info.cam.px);
      uploadAndDrawInstanced(gl, g, g.mesa.p, mesaBuf, 8, [4, 4], nW);
    }

    // 4. Soft Entity Ground Drop Shadows
    if (wantShadows) {
      const sh = info.entityShadows;
      const esBuf = ensureScratch(g, sh.length * 12);
      for (let i = 0; i < sh.length; i++) {
        const s = sh[i];
        const offX = -Math.max(1.5, s.rad * 0.14);
        const offY = Math.max(2.5, s.rad * 0.32);
        const rx = s.rad * 1.12, ry = s.rad * 0.72;
        const k = i * 12;
        esBuf[k] = s.cx + offX - rx;
        esBuf[k + 1] = s.cy + offY - ry;
        esBuf[k + 2] = s.cx + offX + rx;
        esBuf[k + 3] = s.cy + offY + ry;
        esBuf[k + 4] = 0.08; esBuf[k + 5] = 0.05; esBuf[k + 6] = 0.03; esBuf[k + 7] = 0.38 * s.alpha;
        esBuf[k + 8] = 3.0; esBuf[k + 9] = 0.0; esBuf[k + 10] = 0.0; esBuf[k + 11] = 0.0;
      }
      gl.useProgram(g.solid.p);
      gl.uniform2f(g.solid.uRes, W, H);
      uploadAndDrawInstanced(gl, g, g.solid.p, esBuf, 12, [4, 4, 4], sh.length);
    }

    restoreGLState(gl, _, st);
  };

  MOD.renderRoPreHud = function (gl, _, info, W, H) {
    const cfg = MOD.cfg;
    const g = info && info.g;
    if (!g || !g.ready || !info.hasWorldCam) return;

    const wantBirds = cfg.desertRtx && cfg.desertBirds && g.bird;
    const wantFovBox = MOD.alive && cfg.fovEnabled && cfg.fovBox && MOD.zoomScale > 1.05;
    const wantAim = MOD.alive && cfg.aimLine;
    if (!wantBirds && !wantFovBox && !wantAim) return;

    const st = saveGLState(gl);
    gl.bindVertexArray(g.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - g.lastT) * 0.001));
    g.lastT = now;

    // 5. Soaring Desert Birds + Ground Shadows
    if (wantBirds) {
      const count = Math.max(1, Math.min(12, cfg.birdCount || 7));
      const bBuf = ensureScratch(g, count * 2 * 8);
      const halfW = W * 0.5, halfH = H * 0.5;
      const px = info.cam.px;
      const wrapSpan = Math.max(2200, (W / px) * 1.15);

      let drawCount = 0;
      for (let i = 0; i < count; i++) {
        const b = g.birds[i];
        b.phase += b.flapSpeed * dt;
        b.heading += Math.sin(now * 0.0003 + i * 2.1) * 0.12 * dt;
        b.wx += Math.cos(b.heading) * b.speed * dt;
        b.wy += Math.sin(b.heading) * b.speed * dt;
        if (b.wx - info.cam.x > wrapSpan * 0.55) b.wx -= wrapSpan;
        if (b.wx - info.cam.x < -wrapSpan * 0.55) b.wx += wrapSpan;
        if (b.wy - info.cam.y > wrapSpan * 0.55) b.wy -= wrapSpan;
        if (b.wy - info.cam.y < -wrapSpan * 0.55) b.wy += wrapSpan;

        const sx = (b.wx - info.cam.x) * px + halfW;
        const sy = (b.wy - info.cam.y) * px + halfH;
        const spanPx = Math.max(7, b.span * Math.max(0.55, Math.min(1.4, px * 1.1)));
        const flap = Math.sin(b.phase);

        let k = drawCount * 8;
        bBuf[k] = sx - b.alt * 0.25 * Math.max(0.45, px);
        bBuf[k + 1] = sy + b.alt * 0.52 * Math.max(0.45, px);
        bBuf[k + 2] = spanPx * 0.92;
        bBuf[k + 3] = b.heading;
        bBuf[k + 4] = flap; bBuf[k + 5] = 1.0; bBuf[k + 6] = 0.28; bBuf[k + 7] = 1.0;
        drawCount++;

        k = drawCount * 8;
        bBuf[k] = sx; bBuf[k + 1] = sy; bBuf[k + 2] = spanPx; bBuf[k + 3] = b.heading;
        bBuf[k + 4] = flap; bBuf[k + 5] = 0.0; bBuf[k + 6] = 0.88; bBuf[k + 7] = 1.0;
        drawCount++;
      }
      gl.useProgram(g.bird.p);
      gl.uniform2f(g.bird.uRes, W, H);
      uploadAndDrawInstanced(gl, g, g.bird.p, bBuf, 8, [4, 4], drawCount);
    }

    // 6. Server FOV Box + Red Aim Line + White Crosshair
    if (wantFovBox || wantAim) {
      const lines = [];
      const addLine = (x0, y0, x1, y1, r, gc, b, a, hw, dashP, dashD) => {
        lines.push(x0, y0, x1, y1, r, gc, b, a, 2.0, hw, dashP, dashD);
      };

      if (wantFovBox) {
        const invZoom = 1.0 / MOD.zoomScale;
        const bw = W * invZoom, bh = H * invZoom;
        const x0 = W * 0.5 - bw * 0.5, y0 = H * 0.5 - bh * 0.5;
        const x1 = x0 + bw, y1 = y0 + bh;
        addLine(x0, y0, x1, y0, 1, 1, 1, 0.58, 0.95, 18, 0.5);
        addLine(x0, y1, x1, y1, 1, 1, 1, 0.58, 0.95, 18, 0.5);
        addLine(x0, y0, x0, y1, 1, 1, 1, 0.58, 0.95, 18, 0.5);
        addLine(x1, y0, x1, y1, 1, 1, 1, 0.58, 0.95, 18, 0.5);

        const ox0 = W * 0.5 - bw * 0.55, oy0 = H * 0.5 - bh * 0.58;
        const ox1 = W * 0.5 + bw * 0.55, oy1 = H * 0.5 + bh * 0.58;
        addLine(ox0, oy0, ox1, oy0, 1, 1, 1, 0.34, 0.75, 22, 0.45);
        addLine(ox0, oy1, ox1, oy1, 1, 1, 1, 0.34, 0.75, 22, 0.45);
        addLine(ox0, oy0, ox0, oy1, 1, 1, 1, 0.34, 0.75, 22, 0.45);
        addLine(ox1, oy0, ox1, oy1, 1, 1, 1, 0.34, 0.75, 22, 0.45);
      }

      if (wantAim) {
        const dpr = window.devicePixelRatio || 1;
        const mx = MOD.mouse.x * dpr;
        const my = MOD.mouse.y * dpr;
        const cx = W * 0.5, cy = H * 0.5;
        addLine(cx, cy, mx, my, 1.0, 0.22, 0.16, 0.72, 1.1 * dpr, 0, 1);

        if (cfg.crosshair) {
          const ch = 9 * dpr;
          addLine(mx - ch, my, mx + ch, my, 0, 0, 0, 0.95, 2.0 * dpr, 0, 1);
          addLine(mx, my - ch, mx, my + ch, 0, 0, 0, 0.95, 2.0 * dpr, 0, 1);
          addLine(mx - ch + dpr, my, mx + ch - dpr, my, 1, 1, 1, 1.0, 1.0 * dpr, 0, 1);
          addLine(mx, my - ch + dpr, mx, my + ch - dpr, 1, 1, 1, 1.0, 1.0 * dpr, 0, 1);
        }
      }

      if (lines.length > 0) {
        const lBuf = new Float32Array(lines);
        gl.useProgram(g.solid.p);
        gl.uniform2f(g.solid.uRes, W, H);
        uploadAndDrawInstanced(gl, g, g.solid.p, lBuf, 12, [4, 4, 4], lines.length / 12);
      }
    }

    restoreGLState(gl, _, st);
  };

  MOD.renderRoPostHud = function (gl, _, info, W, H) {
    const cfg = MOD.cfg;
    const g = info && info.g;
    if (!g || !g.ready) return;

    const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
    const wantMinimapDE = info.hasWorldCam && cfg.deadEnds && cfg.minimapDeadEnds && info.minimapRect && maze && maze.cells.length > 0;
    const wantUI = typeof MOD.renderNativeMenuGL === 'function';

    if (!wantMinimapDE && !wantUI) return;

    const st = saveGLState(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    if (wantMinimapDE) {
      const [mmX0, mmY0, mmX1, mmY1] = info.minimapRect;
      const room = MOD.room || {
        x1: maze.x1, y1: maze.y1,
        x2: maze.x1 + maze.cols * maze.cellW,
        y2: maze.y1 + maze.rows * maze.cellH
      };
      const rw = Math.max(1, room.x2 - room.x1);
      const rh = Math.max(1, room.y2 - room.y1);
      const mmW = mmX1 - mmX0, mmH = mmY1 - mmY0;

      const buf = ensureScratch(g, maze.cells.length * 12);
      let count = 0;
      for (let i = 0; i < maze.cells.length; i++) {
        const [cx, cy] = maze.cells[i];
        const wx0 = maze.x1 + cx * maze.cellW;
        const wy0 = maze.y1 + cy * maze.cellH;
        const nx0 = (wx0 - room.x1) / rw;
        const ny0 = (wy0 - room.y1) / rh;
        const nx1 = (wx0 + maze.cellW - room.x1) / rw;
        const ny1 = (wy0 + maze.cellH - room.y1) / rh;
        if (nx1 < 0 || ny1 < 0 || nx0 > 1 || ny0 > 1) continue;
        const k = count * 12;
        buf[k]     = mmX0 + Math.max(0, nx0) * mmW;
        buf[k + 1] = mmY0 + Math.max(0, ny0) * mmH;
        buf[k + 2] = mmX0 + Math.min(1, nx1) * mmW;
        buf[k + 3] = mmY0 + Math.min(1, ny1) * mmH;
        buf[k + 4] = 0.96; buf[k + 5] = 0.24; buf[k + 6] = 0.20; buf[k + 7] = 0.62;
        buf[k + 8] = 1.0; buf[k + 9] = 0.0; buf[k + 10] = 0.0; buf[k + 11] = 0.0;
        count++;
      }
      if (count > 0) {
        gl.bindVertexArray(g.vao);
        gl.useProgram(g.solid.p);
        gl.uniform2f(g.solid.uRes, W, H);
        uploadAndDrawInstanced(gl, g, g.solid.p, buf, 12, [4, 4, 4], count);
      }
    }

    if (wantUI) {
      MOD.renderNativeMenuGL(gl, g, info, W, H);
    }

    restoreGLState(gl, _, st);
  };

  function ensureScratch(g, minFloats) {
    if (g.scratch.length < minFloats) {
      g.scratch = new Float32Array(Math.max(minFloats, g.scratch.length * 2));
    }
    return g.scratch;
  }
})();
