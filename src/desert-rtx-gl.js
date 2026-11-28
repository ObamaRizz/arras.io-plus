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
    vec2 cen = (v_q.zw * 0.0) + 0.5 * (v_p.xy * 0.0);
    float lumShift = clamp(0.95 - (gl_FragCoord.y - floor(gl_FragCoord.y)) * 0.02, 0.85, 1.08);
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
     2. CUSTOM WEBGL2 DESERT SHADERS (FLOOR, 2.5D CLIFFS, MESA TOPS, BIRDS, UI)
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

  // World-Pinned Desert Canyon Terrain Fragment Shader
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
  // Screen pixel Y=0 at top, matching Arras world coords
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

  vec3 sandLight = vec3(0.930, 0.832, 0.638); // #edd4a3
  vec3 sandMid   = vec3(0.862, 0.726, 0.495); // #dcb97e
  vec3 sandShade = vec3(0.775, 0.618, 0.382); // #c69e61
  vec3 col = mix(sandShade, sandLight, smoothstep(0.18, 0.84, ripple * 0.68 + macro * 0.32));
  col = mix(col, sandMid, 0.28);

  // 2. Terracotta sandstone ridges & canyon dirt patches
  float ridgeNoise = fbm(w * 0.00085 + vec2(8.3, 19.4));
  float ridgeDetail = fbm(w * 0.0036 - vec2(warp * 1.4, macro * 1.4));
  float dirtMask = smoothstep(0.52, 0.73, ridgeNoise + (ridgeDetail - 0.5) * 0.24);
  float terrace = smoothstep(0.32, 0.68, fract(ridgeNoise * 6.5 + ridgeDetail * 1.1));
  vec3 dirtBase = vec3(0.745, 0.460, 0.268); // #be7544
  vec3 dirtDark = vec3(0.575, 0.320, 0.175); // #93522d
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

  // 4. World-pinned desert succulents & spiky cacti (well-spaced, not inside deep water)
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
          ? vec3(0.60, 0.74, 0.60) // pale sage agave
          : kindSel < 0.80
            ? vec3(0.40, 0.58, 0.33) // green cactus
            : vec3(0.74, 0.61, 0.37); // golden dry scrub
        float innerCore = smoothstep(radius * 0.5, 0.0, d);
        leafCol = mix(leafCol * 0.82, leafCol * 1.16, smoothstep(0.0, 1.0, -rel.y / radius * 0.5 + 0.5) + innerCore * 0.28);
        col = mix(col, leafCol, plantMask * (1.0 - waterMask * 2.0));
      }
    }

    // Scattered pebbles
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

  // Simple colored / dashed rect & line shader (for Red Dead Ends, Shadows, Dashed FOV Box, Aim Line, Crosshair)
  const SOLID_VERT = `#version 300 es
layout(location=0) in vec4 a_rect; // x0, y0, x1, y1 (screen px, top-left origin)
layout(location=1) in vec4 a_col;
layout(location=2) in vec4 a_meta; // [mode, param1, param2, param3]
uniform vec2 u_res;
out vec2 v_pos;
flat out vec4 v_rect;
flat out vec4 v_col;
flat out vec4 v_meta;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  if (a_meta.x > 1.5 && a_meta.x < 2.5) {
    // Line segment: a_rect = (x0, y0, x1, y1), a_meta.y = halfWidth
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
    // Soft shadow rect with Gaussian-like feathered edge (a_meta.y = blurPx)
    vec2 cen = 0.5 * (v_rect.xy + v_rect.zw);
    vec2 he = 0.5 * (v_rect.zw - v_rect.xy);
    float blur = max(v_meta.y, 1.0);
    vec2 q = abs(v_pos - cen) - (he - blur * 0.5);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    alpha *= smoothstep(blur * 0.75, -blur * 0.5, d);
  } else if (mode < 1.5) {
    // Solid fill rect with subtle crisp border (mode == 1)
    vec2 dEdge = min(v_pos - v_rect.xy, v_rect.zw - v_pos);
    float aa = clamp(min(dEdge.x, dEdge.y) + 0.5, 0.0, 1.0);
    alpha *= aa;
  } else if (mode < 2.5) {
    // Anti-aliased line segment (a_meta.y = halfWidth, a_meta.z = dashPeriod, a_meta.w = dashDuty)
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
    // Soft elliptical entity drop shadow
    vec2 cen = 0.5 * (v_rect.xy + v_rect.zw);
    vec2 rad = max(0.5 * (v_rect.zw - v_rect.xy), 1.0);
    float d = length((v_pos - cen) / rad);
    alpha *= smoothstep(1.0, 0.25, d);
  }
  o = vec4(v_col.rgb * alpha, alpha);
  o1 = vec4(0.0, 0.0, 0.0, alpha);
}`;

  // 2.5D Sandstone Cliff Extrusion Quads (connecting base edge to extruded plateau edge)
  const CLIFF_VERT = `#version 300 es
layout(location=0) in vec4 a_ab; // (ax, ay, bx, by) on ground base
layout(location=1) in vec4 a_cd; // (cx, cy, dx, dy) on raised mesa top
layout(location=2) in vec4 a_info; // (sideId: 0=L,1=R,2=T,3=B, worldScale, strataSeed, unused)
uniform vec2 u_res;
uniform vec2 u_cam;
uniform float u_px;
out vec2 v_world;
out vec2 v_uv; // u = along edge, v = 0 base -> 1 top
flat out float v_side;
void main() {
  int id = gl_VertexID; // 0:a, 1:b, 2:c, 3:d in TRIANGLE_STRIP order (a, b, c, d)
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
    // TOP-facing cliff (south wall face facing upward toward sunlight): warm sunlit sandstone!
    vec3 c1 = vec3(0.90, 0.67, 0.42);
    vec3 c2 = vec3(0.69, 0.43, 0.22);
    cliffColor = mix(c2, c1, strata * 0.62 + 0.28);
    cliffColor *= mix(0.80, 1.08, v_uv.y);
  } else if (v_side > 2.5) {
    // BOTTOM-facing cliff (warm canyon umber shadow)
    vec3 c1 = vec3(0.44, 0.24, 0.13);
    vec3 c2 = vec3(0.22, 0.12, 0.06);
    cliffColor = mix(c2, c1, strata * 0.65 + 0.12);
  } else {
    // LEFT / RIGHT side rock strata (warm sienna sandstone)
    vec3 c1 = vec3(0.64, 0.39, 0.21);
    vec3 c2 = vec3(0.32, 0.18, 0.09);
    cliffColor = mix(c2, c1, strata * 0.68 + n1 * 0.22);
    if (v_side > 0.5) cliffColor *= 0.90;
  }
  cliffColor *= (1.0 - cracks * 0.28);
  // Subtle ambient occlusion crease near ground base & top sandstone lip
  cliffColor *= smoothstep(-0.22, 0.32, v_uv.y);
  if (v_uv.y > 0.91) {
    cliffColor = mix(cliffColor, vec3(0.30, 0.17, 0.09), 0.30);
  }
  o = vec4(cliffColor, 1.0);
  o1 = vec4(0.0, 0.0, 0.0, 1.0);
}`;

  // 2.5D Sandstone Mesa Top Plateau Shader (World-Pinned Sandstone + Flora + Seamless Craggy Rim)
  const MESA_VERT = `#version 300 es
layout(location=0) in vec4 a_rect; // extruded top rect (x0, y0, x1, y1)
layout(location=1) in vec4 a_adj;  // adjacency (adjLeft, adjRight, adjTop, adjBottom)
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
  vec3 mesaLight = vec3(0.945, 0.847, 0.647); // #f1d8a5
  vec3 mesaMid   = vec3(0.865, 0.725, 0.495); // #ddb97e
  vec3 mesaPatch = vec3(0.765, 0.600, 0.390); // #c39963
  vec3 col = mix(mesaPatch, mesaLight, smoothstep(0.22, 0.78, n1 * 0.65 + n2 * 0.35));
  col = mix(col, mesaMid, 0.32);

  // Sparse cacti/pebbles pinned to world coords on top of plateaus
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

  // Craggy weathered mesa border rim ONLY along exposed outer edges (no interior grid seams!)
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

  // Atmospheric Soaring Raptor Bird Shader (bird + offset drop shadow)
  const BIRD_VERT = `#version 300 es
layout(location=0) in vec4 a_posSpan; // (cx, cy, spanPx, headingRad)
layout(location=1) in vec4 a_state;   // (flapPhase, isShadow, alpha, scale)
uniform vec2 u_res;
out vec2 v_uv;
flat out float v_flap;
flat out float v_isShadow;
flat out float v_alpha;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; // [-1, 1]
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
in vec2 v_uv; // x = forward (+ right in bird local), y = wingspan
flat in float v_flap;
flat in float v_isShadow;
flat in float v_alpha;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;

void main() {
  float x = v_uv.x;
  float ay = abs(v_uv.y);
  // Swept-back hawk wings + slender body + fan tail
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

  /* ========================================================================
     3. DESERT GL CONTEXT MANAGER & BATCHED RENDERER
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

    const floorProg = compileProgram(gl, FULLSCREEN_VERT, DESERT_FLOOR_FRAG, 'DesertFloor');
    const solidProg = compileProgram(gl, SOLID_VERT, SOLID_FRAG, 'SolidOverlay');
    const cliffProg = compileProgram(gl, CLIFF_VERT, CLIFF_FRAG, 'CliffWalls');
    const mesaProg = compileProgram(gl, MESA_VERT, MESA_FRAG, 'MesaTops');
    const birdProg = compileProgram(gl, BIRD_VERT, BIRD_FRAG, 'DesertBirds');

    const emptyVao = gl.createVertexArray();
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, 65536, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);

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
      birds,
      lastT: performance.now(),
      scratch: new Float32Array(16384),
      ready: !!(floorProg && solidProg && cliffProg && mesaProg && birdProg)
    };
    ctxMap.set(gl, g);
    return g;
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

  /* ========================================================================
     4. FRAME INSTANCE CLASSIFIER (MAZE WALLS, ENTITIES, MINIMAP, HUD BOUNDARY)
     ======================================================================== */
  function analyzeFrame(m, u8, f32, instBase, instCount, W, H) {
    let cam = null;
    let roomClear = null;
    let bloomCmdIdx = -1;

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
      } else if (op === 6 && bloomCmdIdx === -1) {
        bloomCmdIdx = e;
      }
    }

    if (!cam) {
      const fovEst = Math.max(200, stateFallbackFov());
      cam = { x: MOD.bodyX || 0, y: MOD.bodyY || 0, fovH: fovEst, px: H / fovEst, valid: MOD.alive };
    }
    MOD.cam = cam;
    MOD.roomPx = roomClear;

    // Identify HUD split point: either at bloomCmdIdx (when bloom active) or by scanning HUD geometry
    let worldEndInst = instCount;
    if (bloomCmdIdx !== -1) {
      let maxIdx = 0;
      for (let e = 0; e < bloomCmdIdx; e += 5) {
        if (m[e] === 0) maxIdx = Math.max(maxIdx, m[e + 1] + m[e + 2]);
        else if (m[e] === 4) maxIdx = Math.max(maxIdx, m[e + 1] + 1);
        if (m[e] === 10) e += 5;
      }
      worldEndInst = Math.min(instCount, maxIdx);
    } else {
      // Find earliest true HUD anchor (bottom XP bar, top-right leaderboard card, or bottom-right minimap frame)
      for (let i = 0; i < instCount; i++) {
        const bi = instBase + 64 * i;
        const fi = bi >> 2;
        const k = u8[bi + 56] & 15;
        const flags = u8[bi + 56] >> 4;
        if (k === 3) {
          const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
          const rw = x1 - x0, rh = y1 - y0;
          const cx = 0.5 * (x0 + x1);
          const isBottomBar = y0 > H * 0.88 && rh < 54 && rw > W * 0.14 && Math.abs(cx - W * 0.5) < W * 0.22 && (flags & 8) !== 0;
          const isLeaderboardBar = x0 > W * 0.78 && x1 > W * 0.92 && y0 < H * 0.35 && rw > 80 && rh < 34 && (flags & 8) !== 0;
          const isMinimapFrame = x0 > W * 0.70 && y0 > H * 0.65 && x1 > W * 0.90 && y1 > H * 0.88 && rw >= 100 && rh >= 100 && Math.abs(rw - rh) < 40;
          if (isBottomBar || isLeaderboardBar || isMinimapFrame) {
            worldEndInst = i;
            break;
          }
        }
      }
    }

    // Find minimap bounds inside HUD region [worldEndInst .. instCount)
    let minimapRect = null;
    for (let i = worldEndInst; i < instCount; i++) {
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

    // Collect Maze Wall candidates & World Entities inside [0 .. worldEndInst)
    const wallCandidates = [];
    const entityIndices = [];
    const entityShadows = [];
    const worldUnitsMin = 30;
    const minWallPx = Math.max(12, worldUnitsMin * cam.px);
    const halfW = W * 0.5, halfH = H * 0.5;

    for (let i = 0; i < worldEndInst; i++) {
      const bi = instBase + 64 * i;
      const fi = bi >> 2;
      const k = u8[bi + 56] & 15;
      const flags = u8[bi + 56] >> 4;
      const alpha = f32[fi + 15];

      if (k === 3 && (flags & 1) !== 0 && alpha > 0.85) {
        const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
        const rw = x1 - x0, rh = y1 - y0;
        // Skip small healthbars, rounded UI boxes, and giant full-screen panels
        if (rw >= minWallPx && rh >= minWallPx && rw < W * 0.85 && rh < H * 0.85 && (flags & 8) === 0) {
          const rC = u8[bi + 48], gC = u8[bi + 49], bC = u8[bi + 50];
          const colorKey = (rC << 16) | (gC << 8) | bC;
          wallCandidates.push({ idx: i, bi, fi, x0, y0, x1, y1, halfW, halfH, rw, rh, colorKey });
        }
      } else if ((k === 1 || k === 10 || k === 4) && alpha > 0.15) {
        const x0 = f32[fi], y0 = f32[fi + 1], x1 = f32[fi + 2], y1 = f32[fi + 3];
        const rw = x1 - x0, rh = y1 - y0;
        if (rw > 3 && rw < W * 0.6) {
          entityIndices.push({ idx: i, bi, fi, k, x0, y0, x1, y1, rw, rh, alpha });
          if (k === 1 && rw > 5 && alpha > 0.45) {
            entityShadows.push({ cx: f32[fi + 4], cy: f32[fi + 5], rad: f32[fi + 6], alpha });
          }
        }
      }
    }

    // Filter wallCandidates to dominant neutral/maze wall color cluster if multiple rects exist
    let walls = wallCandidates;
    if (wallCandidates.length >= 2) {
      const counts = new Map();
      for (const wc of wallCandidates) counts.set(wc.colorKey, (counts.get(wc.colorKey) || 0) + 1);
      let bestColor = wallCandidates[0].colorKey, bestCount = 0;
      for (const [ck, cnt] of counts) {
        if (cnt > bestCount) { bestCount = cnt; bestColor = ck; }
      }
      if (bestCount >= 2) {
        walls = wallCandidates.filter(w => w.colorKey === bestColor);
      }
    } else if (wallCandidates.length === 1) {
      // Single rect: ensure low saturation typical of Arras walls OR check against R maze
      const wc = wallCandidates[0];
      const rC = (wc.colorKey >> 16) & 255, gC = (wc.colorKey >> 8) & 255, bC = wc.colorKey & 255;
      if (Math.max(rC, gC, bC) - Math.min(rC, gC, bC) > 65 && !MOD.mazeFromR) {
        walls = [];
      }
    }

    return { cam, roomClear, worldEndInst, minimapRect, walls, entityIndices, entityShadows };
  }

  function stateFallbackFov() {
    return (MOD.serverFov || 1386) * (MOD.zoomScale || 1.0);
  }

  /* ========================================================================
     5. MAIN RENDER HOOK EXECUTED INSIDE `Ro`
     ======================================================================== */
  MOD.renderRoPre = function (gl, _, W, H, instPtr, instCount, m, u8, f32) {
    const cfg = MOD.cfg;
    const g = ensureGLState(gl);
    const info = analyzeFrame(m, u8, f32, instPtr, instCount, W, H);
    info.g = g;

    // Feed fallback maze wall cache
    if (info.walls.length > 0 && info.cam.valid) {
      MOD.updateDynamicMazeFromWalls(info.walls, info.cam.x, info.cam.y, info.cam.px);
    }

    // Tag CPU-side instance flags BEFORE bufferSubData uploads to GPU
    if (cfg.desertRtx) {
      if (cfg.desertWalls3d) {
        for (const w of info.walls) {
          // Bit 15 (32768u -> byte 57 bit 7): discard flat grey 2D wall
          u8[w.bi + 57] |= 128;
        }
      }
      if (cfg.desertMetallic) {
        for (const ent of info.entityIndices) {
          // Bit 12 (4096u -> byte 57 bit 4): apply 3D metallic lighting in We
          u8[ent.bi + 57] |= 16;
        }
      }
    }

    return info;
  };

  MOD.renderRoWorldFloor = function (gl, _, info, W, H) {
    const cfg = MOD.cfg;
    const g = info.g;
    if (!g || !g.ready) return;

    const wasmVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.bindVertexArray(g.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 1. Desert Canyon Terrain Floor (scissored to roomClear if available)
    if (cfg.desertRtx && cfg.desertDunes && g.floor && info.cam.valid) {
      let scissored = false;
      const wasScissor = gl.isEnabled(gl.SCISSOR_TEST);
      const prevBox = wasScissor ? gl.getParameter(gl.SCISSOR_BOX) : null;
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
      gl.bindVertexArray(g.vao);
      if (scissored) {
        if (wasScissor && prevBox) gl.scissor(prevBox[0], prevBox[1], prevBox[2], prevBox[3]);
        else gl.disable(gl.SCISSOR_TEST);
      }
    }

    // 2. Highlight Dead Ends in Red on Arena Floor (underneath wall shadows & tanks!)
    const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
    if (cfg.deadEnds && maze && maze.cells.length > 0 && info.cam.valid) {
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

    // 3. 2.5D Sandstone Mesa Walls: Step A Shadows -> Step B Exposed Cliffs -> Step C Seamless Plateau Tops
    if (cfg.desertRtx && cfg.desertWalls3d && info.walls.length > 0) {
      const walls = info.walls;
      const nW = walls.length;
      const adj = new Uint8Array(nW * 4); // [L, R, T, B]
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

      // Step 3a: Wall ground drop shadows (avoid double-darkening across touching seams)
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

      // Step 3b: Exposed 2.5D perspective cliff frustums (skip shared interior faces!)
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

      // Step 3c: Extruded Sandstone Plateau Tops (seals all touching maze joints seamlessly!)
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

    // 4. Soft Entity Ground Drop Shadows (for tanks & bullets before entities draw)
    if (cfg.desertRtx && cfg.desertMetallic && info.entityShadows.length > 0) {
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

    gl.bindVertexArray(wasmVao);
    gl.activeTexture(gl.TEXTURE2);
    _.used = null;
  };

  MOD.renderRoPreHud = function (gl, _, info, W, H) {
    const cfg = MOD.cfg;
    const g = info.g;
    if (!g || !g.ready) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - g.lastT) * 0.001));
    g.lastT = now;

    const wasmVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.bindVertexArray(g.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 5. Soaring Desert Birds + Ground Shadows (drawn right after entities/walls, before HUD!)
    if (cfg.desertRtx && cfg.desertBirds && g.bird && info.cam.valid) {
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
        // Keep birds centered around arena near camera
        if (b.wx - info.cam.x > wrapSpan * 0.55) b.wx -= wrapSpan;
        if (b.wx - info.cam.x < -wrapSpan * 0.55) b.wx += wrapSpan;
        if (b.wy - info.cam.y > wrapSpan * 0.55) b.wy -= wrapSpan;
        if (b.wy - info.cam.y < -wrapSpan * 0.55) b.wy += wrapSpan;

        const sx = (b.wx - info.cam.x) * px + halfW;
        const sy = (b.wy - info.cam.y) * px + halfH;
        const spanPx = Math.max(7, b.span * Math.max(0.55, Math.min(1.4, px * 1.1)));
        const flap = Math.sin(b.phase);

        // Bird ground shadow first
        let k = drawCount * 8;
        bBuf[k] = sx - b.alt * 0.25 * Math.max(0.45, px);
        bBuf[k + 1] = sy + b.alt * 0.52 * Math.max(0.45, px);
        bBuf[k + 2] = spanPx * 0.92;
        bBuf[k + 3] = b.heading;
        bBuf[k + 4] = flap; bBuf[k + 5] = 1.0; bBuf[k + 6] = 0.28; bBuf[k + 7] = 1.0;
        drawCount++;

        // Bird body
        k = drawCount * 8;
        bBuf[k] = sx; bBuf[k + 1] = sy; bBuf[k + 2] = spanPx; bBuf[k + 3] = b.heading;
        bBuf[k + 4] = flap; bBuf[k + 5] = 0.0; bBuf[k + 6] = 0.88; bBuf[k + 7] = 1.0;
        drawCount++;
      }
      gl.useProgram(g.bird.p);
      gl.uniform2f(g.bird.uRes, W, H);
      uploadAndDrawInstanced(gl, g, g.bird.p, bBuf, 8, [4, 4], drawCount);
    }

    // 6. Tactical White Dashed Server FOV Viewport Box + Red Aim Line + White Crosshair
    if (MOD.alive) {
      const lines = [];
      const addLine = (x0, y0, x1, y1, r, gc, b, a, hw, dashP, dashD) => {
        lines.push(x0, y0, x1, y1, r, gc, b, a, 2.0, hw, dashP, dashD);
      };

      // Server FOV Dashed Box (visible when zoomed out beyond ~1.05x)
      if (cfg.fovEnabled && cfg.fovBox && MOD.zoomScale > 1.05) {
        const invZoom = 1.0 / MOD.zoomScale;
        const bw = W * invZoom, bh = H * invZoom;
        const x0 = W * 0.5 - bw * 0.5, y0 = H * 0.5 - bh * 0.5;
        const x1 = x0 + bw, y1 = y0 + bh;
        // Inner 1x Viewport Dashed White Box
        addLine(x0, y0, x1, y0, 1, 1, 1, 0.58, 0.95, 18, 0.5);
        addLine(x0, y1, x1, y1, 1, 1, 1, 0.58, 0.95, 18, 0.5);
        addLine(x0, y0, x0, y1, 1, 1, 1, 0.58, 0.95, 18, 0.5);
        addLine(x1, y0, x1, y1, 1, 1, 1, 0.58, 0.95, 18, 0.5);

        // Outer server streaming boundary margin (~1.1x of 1x box, matching md479p6.mov)
        const ox0 = W * 0.5 - bw * 0.55, oy0 = H * 0.5 - bh * 0.58;
        const ox1 = W * 0.5 + bw * 0.55, oy1 = H * 0.5 + bh * 0.58;
        addLine(ox0, oy0, ox1, oy0, 1, 1, 1, 0.34, 0.75, 22, 0.45);
        addLine(ox0, oy1, ox1, oy1, 1, 1, 1, 0.34, 0.75, 22, 0.45);
        addLine(ox0, oy0, ox0, oy1, 1, 1, 1, 0.34, 0.75, 22, 0.45);
        addLine(ox1, oy0, ox1, oy1, 1, 1, 1, 0.34, 0.75, 22, 0.45);
      }

      // Red Aim Line + Black-Outlined White Crosshair
      if (cfg.aimLine) {
        const dpr = window.devicePixelRatio || 1;
        const mx = MOD.mouse.x * dpr;
        const my = MOD.mouse.y * dpr;
        const cx = W * 0.5, cy = H * 0.5;
        addLine(cx, cy, mx, my, 1.0, 0.22, 0.16, 0.72, 1.1 * dpr, 0, 1);

        if (cfg.crosshair) {
          const ch = 9 * dpr;
          // Black outer outline
          addLine(mx - ch, my, mx + ch, my, 0, 0, 0, 0.95, 2.0 * dpr, 0, 1);
          addLine(mx, my - ch, mx, my + ch, 0, 0, 0, 0.95, 2.0 * dpr, 0, 1);
          // Crisp white inner crosshair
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

    gl.bindVertexArray(wasmVao);
    gl.activeTexture(gl.TEXTURE2);
    _.used = null;
  };

  MOD.renderRoPostHud = function (gl, _, info, W, H) {
    const cfg = MOD.cfg;
    const g = info.g;
    if (!g || !g.ready) return;

    // 7. Highlight Dead Ends in Red inside the Bottom-Right Minimap!
    const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
    if (cfg.deadEnds && cfg.minimapDeadEnds && info.minimapRect && maze && maze.cells.length > 0) {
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
        const wasmVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
        gl.bindVertexArray(g.vao);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(g.solid.p);
        gl.uniform2f(g.solid.uRes, W, H);
        uploadAndDrawInstanced(gl, g, g.solid.p, buf, 12, [4, 4, 4], count);
        gl.bindVertexArray(wasmVao);
        gl.activeTexture(gl.TEXTURE2);
        _.used = null;
      }
    }
  };

  function ensureScratch(g, minFloats) {
    if (g.scratch.length < minFloats) {
      g.scratch = new Float32Array(Math.max(minFloats, g.scratch.length * 2));
    }
    return g.scratch;
  }
})();
