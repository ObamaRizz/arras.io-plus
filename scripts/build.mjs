#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const UPSTREAM = path.join(ROOT, 'upstream');

const VERSION = '2.0.14';
const UPSTREAM_COMMIT = '52b620138cb21ee56453713b590021d6ef18d60e';

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function loadUpstreamBase() {
  fs.mkdirSync(UPSTREAM, { recursive: true });
  const pageGzPath = path.join(UPSTREAM, 'page-2.0.10.html.gz');
  const wasmGzPath = path.join(UPSTREAM, 'app-2.0.10.wasm.gz');

  if (!fs.existsSync(pageGzPath)) {
    const raw = execFileSync('git', ['-C', ROOT, 'show', `${UPSTREAM_COMMIT}:dist/page-2.0.10.html.gz`], {
      maxBuffer: 16 * 1024 * 1024
    });
    fs.writeFileSync(pageGzPath, raw);
  }
  if (!fs.existsSync(wasmGzPath)) {
    const raw = execFileSync('git', ['-C', ROOT, 'show', `${UPSTREAM_COMMIT}:dist/app-2.0.10.wasm.gz`], {
      maxBuffer: 16 * 1024 * 1024
    });
    fs.writeFileSync(wasmGzPath, raw);
  }

  return {
    baseHtml: zlib.gunzipSync(fs.readFileSync(pageGzPath)).toString('utf8'),
    baseWasmGz: fs.readFileSync(wasmGzPath)
  };
}

function replaceExact(src, target, replacement, label) {
  const idx = src.indexOf(target);
  if (idx === -1) {
    throw new Error(`[build] Hook target not found: ${label}`);
  }
  if (src.indexOf(target, idx + target.length) !== -1) {
    throw new Error(`[build] Ambiguous multiple matches for: ${label}`);
  }
  return src.slice(0, idx) + replacement + src.slice(idx + target.length);
}

function buildPage(baseHtml) {
  const modFiles = [
    path.join(ROOT, 'src', 'protocol-fov.js'),
    path.join(ROOT, 'src', 'desert-rtx-gl.js'),
    path.join(ROOT, 'src', 'mod-ui.js')
  ];
  const modBundle = modFiles
    .map(f => fs.readFileSync(f, 'utf8').trim())
    .join('\n;\n')
    .replaceAll('</script>', '<\\/script>');

  // Verify bundled source parses cleanly before injection
  new vm.Script(modBundle, { filename: 'arras-mod-bundle.js' });

  let html = baseHtml;

  // 1. Inject mod runtime BEFORE Script 1 runs (so We & WebSocket exist before init)
  html = replaceExact(
    html,
    '<script>{const e=async()=>{',
    `<script id="arras-rtx-mod">\n${modBundle}\n</script>\n<script>{const e=async()=>{`,
    'Script 1 start'
  );

  // 2. Wrap fragment shader `We` with patchFragmentShader (adds 3D metallic entities & cliff culling)
  const weStart = html.indexOf('We="#version 300 es');
  const teIdx = html.indexOf(',Te=(e,t)=>', weStart);
  if (weStart === -1 || teIdx === -1) {
    throw new Error('[build] Could not locate We shader string bounds');
  }
  const weLiteral = html.slice(weStart + 3, teIdx);
  if (!weLiteral.startsWith('"') || !weLiteral.endsWith('o=c*v_alpha;}"')) {
    throw new Error('[build] Unexpected We literal boundaries');
  }
  html =
    html.slice(0, weStart) +
    `We=(window.__ARRAS_MOD__?.patchFragmentShader||(s=>s))(${weLiteral})` +
    html.slice(teIdx);

  // 3. Hook Ro pre-upload analysis + floor/walls/preHud/postHud layers
  html = replaceExact(
    html,
    ',Ro:(e,t,n,r,o,a,c,l,i)=>{const u=s(e),_=Ce,d=f().buffer;u.viewport(0,0,t,n),[_.w,_.h]=[t,n];const p=_.ring[_.next];if(_.next=(_.next+1)%3,u.bindBuffer(u.ARRAY_BUFFER,p.buffer),64*o>p.bytes&&(p.bytes=Math.max(64*o,2*p.bytes,65536),u.bufferData(u.ARRAY_BUFFER,p.bytes,u.DYNAMIC_DRAW)),u.bufferSubData(u.ARRAY_BUFFER,0,f().subarray(r,r+64*o)),',
    ',Ro:(e,t,n,r,o,a,c,l,i)=>{const u=s(e),_=Ce,d=f().buffer;u.viewport(0,0,t,n),[_.w,_.h]=[t,n];const m=new Int32Array(d,l,5*i),h=f(),v=new Float32Array(d),__modInfo=window.__ARRAS_MOD__?.renderRoPre?.(u,_,t,n,r,o,m,h,v);let __didFloor=!1,__didPreHud=!1;const p=_.ring[_.next];if(_.next=(_.next+1)%3,u.bindBuffer(u.ARRAY_BUFFER,p.buffer),64*o>p.bytes&&(p.bytes=Math.max(64*o,2*p.bytes,65536),u.bufferData(u.ARRAY_BUFFER,p.bytes,u.DYNAMIC_DRAW)),u.bufferSubData(u.ARRAY_BUFFER,0,f().subarray(r,r+64*o)),',
    'Ro header & CPU pre-pass'
  );

  html = replaceExact(
    html,
    'const m=new Int32Array(d,l,5*i),h=f(),v=new Float32Array(d);_.kinds&&',
    '_.kinds&&',
    'Ro remove duplicate m/h/v'
  );

  html = replaceExact(
    html,
    'for(let e=0;e<m.length;e+=5)if(0===m[e]){const t=x(m[e+1],m[e+1]+m[e+2]);_t(u,_,h,v,r,t,m[e+1]+m[e+2]-t)}else if(4===m[e])x(m[e+1],m[e+1]+1),u.activeTexture(u.TEXTURE5),u.bindTexture(u.TEXTURE_2D,Ee(u,m[e+2])),u.activeTexture(u.TEXTURE2),ft(u,_,0,m[e+1],m[e+1]+1);',
    'for(let e=0;e<m.length;e+=5)if(0===m[e]){const s0=m[e+1],c0=m[e+2],wI=__modInfo?__modInfo.worldEndInst:-1;if(!b&&!__didFloor){__didFloor=!0;window.__ARRAS_MOD__?.renderRoWorldFloor?.(u,_,__modInfo,t,n)}if(!b&&!__didPreHud&&wI>=0&&s0<wI&&s0+c0>wI){const t1=x(s0,wI);_t(u,_,h,v,r,t1,wI-t1);__didPreHud=!0;window.__ARRAS_MOD__?.renderRoPreHud?.(u,_,__modInfo,t,n);const t2=x(wI,s0+c0);_t(u,_,h,v,r,t2,s0+c0-t2)}else{if(!b&&!__didPreHud&&wI>=0&&s0>=wI){__didPreHud=!0;window.__ARRAS_MOD__?.renderRoPreHud?.(u,_,__modInfo,t,n)}const q=x(s0,s0+c0);_t(u,_,h,v,r,q,s0+c0-q)}}else if(4===m[e]){const s0=m[e+1],wI=__modInfo?__modInfo.worldEndInst:-1;if(!b&&!__didFloor){__didFloor=!0;window.__ARRAS_MOD__?.renderRoWorldFloor?.(u,_,__modInfo,t,n)}if(!b&&!__didPreHud&&wI>=0&&s0>=wI){__didPreHud=!0;window.__ARRAS_MOD__?.renderRoPreHud?.(u,_,__modInfo,t,n)}x(s0,s0+1),u.activeTexture(u.TEXTURE5),u.bindTexture(u.TEXTURE_2D,Ee(u,m[e+2])),u.activeTexture(u.TEXTURE2),ft(u,_,0,s0,s0+1)}',
    'Ro draw batch floor & preHud hooks'
  );

  html = replaceExact(
    html,
    'else 6===m[e]?w&&_.target&&(_.programs=g,_.target=null,Ye(u,_,w,t,n)):2===m[e]&&',
    'else 6===m[e]?(!__didPreHud&&(__didPreHud=!0,window.__ARRAS_MOD__?.renderRoPreHud?.(u,_,__modInfo,t,n)),w&&_.target&&(_.programs=g,_.target=null,Ye(u,_,w,t,n))):2===m[e]&&',
    'Ro bloom end preHud hook'
  );

  html = replaceExact(
    html,
    ';w&&_.target&&(_.programs=g,_.target=null,Ye(u,_,w,t,n)),_.glyphs.full&&Mt(u,_)',
    ';if(!__didPreHud){__didPreHud=!0;window.__ARRAS_MOD__?.renderRoPreHud?.(u,_,__modInfo,t,n)}w&&_.target&&(_.programs=g,_.target=null,Ye(u,_,w,t,n)),window.__ARRAS_MOD__?.renderRoPostHud?.(u,_,__modInfo,t,n),_.glyphs.full&&Mt(u,_)',
    'Ro postHud & fallback preHud hook'
  );

  // 4. Capture WASM linear memory (`n.f`) for ChaCha20 key recovery
  html = replaceExact(
    html,
    'n=vo.instance.exports,r=vo.module,o=n.c,n.b()};e()}</script>',
    'n=vo.instance.exports,r=vo.module,o=n.c;if(window.__ARRAS_MOD__)window.__ARRAS_MOD__.wasmMemory=n.f;n.b()};e()}</script>',
    'WASM memory capture'
  );

  // Syntax-verify every non-empty inline script in built HTML
  const scriptMatches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  if (scriptMatches.length < 3) {
    throw new Error(`[build] Expected >=3 scripts in output HTML, got ${scriptMatches.length}`);
  }
  scriptMatches.forEach((m, idx) => {
    new vm.Script(m[1], { filename: `built-script-${idx}.js` });
  });

  return html;
}

function updateUserscriptVersion(userJsPath) {
  if (!fs.existsSync(userJsPath)) return;
  let ujs = fs.readFileSync(userJsPath, 'utf8');
  ujs = ujs.replace(/^(\/\/\s*@version\s+).*$/m, `$1${VERSION}`);
  if (!ujs.includes('https://raw.githubusercontent.com/ObamaRizz/arras.io-plus/main/dist/')) {
    throw new Error('[build] Unexpected DIST URL in arras.io-plus.user.js');
  }
  fs.writeFileSync(userJsPath, ujs, 'utf8');
}

function main() {
  const { baseHtml, baseWasmGz } = loadUpstreamBase();
  const builtHtml = buildPage(baseHtml);

  // Clean previous dist versioned artifacts while preserving release.json
  fs.mkdirSync(DIST, { recursive: true });
  for (const name of fs.readdirSync(DIST)) {
    if (/^(page|app)-.*\.gz$/i.test(name)) {
      fs.unlinkSync(path.join(DIST, name));
    }
  }

  const pageFile = `page-${VERSION}.html`;
  const pageGzFile = `${pageFile}.gz`;
  const wasmFile = `app-${VERSION}.wasm`;
  const wasmGzFile = `${wasmFile}.gz`;

  const pageRawBuf = Buffer.from(builtHtml, 'utf8');
  const pageGzBuf = zlib.gzipSync(pageRawBuf, { level: 9 });
  const wasmRawBuf = zlib.gunzipSync(baseWasmGz);
  const wasmGzBuf = zlib.gzipSync(wasmRawBuf, { level: 9 });

  fs.writeFileSync(path.join(DIST, pageGzFile), pageGzBuf);
  fs.writeFileSync(path.join(DIST, wasmGzFile), wasmGzBuf);

  const release = {
    version: VERSION,
    page: {
      file: pageFile,
      sha256: sha256Hex(pageRawBuf),
      gz: pageGzFile
    },
    wasm: {
      file: wasmFile,
      sha256: sha256Hex(wasmRawBuf),
      gz: wasmGzFile
    }
  };
  fs.writeFileSync(path.join(DIST, 'release.json'), JSON.stringify(release, null, 2) + '\n', 'utf8');
  updateUserscriptVersion(path.join(ROOT, 'arras.io-plus.user.js'));

  console.log('[build] Built', release);
}

main();
