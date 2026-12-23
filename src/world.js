// 화면: 하늘, 물, 콘크리트, 키캡, 입자, 후처리
import * as THREE from 'three';

export const SKY = /* glsl */`
uniform sampler2D uStorm, uDawn; uniform float uCalm, uFlash; uniform vec2 uFlashDir;
vec3 skyTex(sampler2D t, vec2 uv){ vec3 v = texture2D(t, uv).rgb; return v*v*4.; }
vec3 sky(vec3 d){
  float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1., 1.));
  float u = az/2.61799 + .5; u = abs(u); u = u > 1. ? 2. - u : u;
  vec2 uv = vec2(u, clamp(el/.907571, .0012, .998));
  float over = smoothstep(.75, 1.4, el);
  vec3 s = skyTex(uStorm, uv), c = skyTex(uDawn, uv);
  s = mix(s, vec3(.11,.135,.16), over); c = mix(c, vec3(.17,.27,.45), over);
  // 걷히는 하늘: 밝은 쪽(해 방향)부터 넓게 번진다
  float a = clamp((uCalm*1.7 - .7*smoothstep(-.1, 1.15, abs(az+.36)*.55 + el*.75)), 0., 1.); a = a*a*(3.-2.*a);
  vec3 r = mix(s, c, a);
  float f = exp(-pow((az-uFlashDir.x)*2.1, 2.) - pow((el-uFlashDir.y)*2.6, 2.));
  float lum = dot(s, vec3(.33));
  r += uFlash*(vec3(.72,.82,1.)*(f*1.9*(.25+lum*2.0)*smoothstep(.0,.12,el+.03) + .05));
  return r;
}`;
const HASH = /* glsl */`
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
`;
const FSQ = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export async function createWorld(canvas, onProgress) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.autoClear = false; renderer.info.autoReset = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const loadTex = async (url, opt = {}) => {
    const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.NoColorSpace; t.anisotropy = opt.aniso ?? 1;
    if (opt.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (opt.nomip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } onProgress?.(); return t;
  };
  const [storm, dawn, cast, frac, puff, spray] = await Promise.all([
    loadTex('assets/storm.jpg'), loadTex('assets/dawn.jpg'), loadTex('assets/cast.jpg', { repeat: 1, aniso: Math.min(8, maxAniso) }), loadTex('assets/frac.jpg', { repeat: 1, aniso: Math.min(8, maxAniso) }), loadTex('assets/puff.png', { nomip: 1 }), loadTex('assets/splash.jpg', { nomip: 1 })]);

  const U = { // 모든 셰이더가 함께 쓰는 값
    uStorm: { value: storm }, uDawn: { value: dawn }, uCalm: { value: 0 }, uFlash: { value: 0 }, uFlashDir: { value: new THREE.Vector2(.3, .3) },
    uTime: { value: 0 }, uCast: { value: cast }, uFrac: { value: frac }, uRain: { value: 1 }, uWind: { value: 1 }, uDamage: { value: null }, uDmgBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  };

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, .1, 400);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: SKY + 'varying vec3 vD; void main(){ gl_FragColor=vec4(sky(normalize(vD)),1.); }' }));
  dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);

  // 빛 -----------------------------------------------------------
  const key = new THREE.DirectionalLight(0xffffff, 1); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -5, near: 1, far: 40 }); key.shadow.bias = -.0006; key.shadow.normalBias = .025; key.shadow.radius = 2.5;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffffff, 0); scene.add(rim, rim.target);
  // 하늘에서 환경광을 뽑는다. 카메라 뒤쪽(그림에 없는 방향)은 부드러운 구름 하늘로 채운다.
  const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  const envMat = new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: SKY + `varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 u=vec3(d.x,abs(d.y)*(d.y<0.?.8:1.),d.z); vec3 a=sky(normalize(u));
      float b=smoothstep(-.15,.55,u.z); vec3 st=mix(vec3(.13,.16,.185),vec3(.42,.47,.51),smoothstep(-.1,.75,u.y+u.x*-.35)); vec3 dw=mix(vec3(.30,.27,.33),vec3(.34,.45,.68),smoothstep(0.,.7,u.y));
      vec3 back=mix(st,dw,uCalm); a=mix(a,back,b); a=min(a,vec3(5.)); if(d.y<0.) a*=mix(.72,.50,-d.y); gl_FragColor=vec4(a,1.); }` });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), envMat));
  let envRT = null, envCalm = -1;
  function updateEnv(force) {
    if (!force && Math.abs(U.uCalm.value - envCalm) < .02) return; envCalm = U.uCalm.value; const f = U.uFlash.value; U.uFlash.value = 0;
    const rt = pm.fromScene(envScene, 0, .1, 50); scene.environment = rt.texture; envRT?.dispose(); envRT = rt; U.uFlash.value = f;
  }

  // 콘크리트 재질 --------------------------------------------------
  const TRI = /* glsl */`
    vec3 triN(sampler2D t, vec3 p, vec3 w, out float al){
      vec3 a=texture2D(t,p.zy).rgb, b=texture2D(t,p.xz+.37).rgb, c=texture2D(t,p.xy+.71).rgb;
      al=a.r*w.x+b.r*w.y+c.r*w.z; vec2 na=a.gb*2.-1., nb=b.gb*2.-1., nc=c.gb*2.-1.;
      return w.x*vec3(0.,na.y,na.x)+w.y*vec3(nb.x,0.,nb.y)+w.z*vec3(nc.x,nc.y,0.); }`;
  function concrete(opts = {}) {
    const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, envMapIntensity: 1 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        ${opts.gravel ? '' : 'attribute vec3 rest; attribute vec2 ext;'} varying vec3 vRest, vRN, vC0, vC1, vWp; varying vec2 vExt;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vRN=normal; mat3 mR=mat3(modelViewMatrix);
        #ifdef USE_BATCHING
          mR=mR*mat3(getBatchingMatrix(getIndirectIndex(gl_DrawID)));
        #endif
        #ifdef USE_INSTANCING
          mR=mR*mat3(instanceMatrix);
        #endif
        vC0=normalize(mR[0]); vC1=normalize(mR[1]);`)
        .replace('#include <project_vertex>', `#include <project_vertex>
        ${opts.gravel ? 'vRest=position*.09+float(gl_InstanceID)*.137; vExt=vec2(0.,1.);' : 'vRest=rest; vExt=ext;'}
        vWp=(mvPosition.xyz-viewMatrix[3].xyz)*mat3(viewMatrix);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uCast,uFrac,uDamage; uniform vec4 uDmgBox; uniform float uRain,uCalm,uTime;
        varying vec3 vRest, vRN, vC0, vC1, vWp; varying vec2 vExt; ${HASH} ${TRI} float gWet, gBroken; vec3 gDN;`)
        .replace('#include <map_fragment>', `
        vec3 rn=normalize(vRN), w=pow(abs(rn),vec3(5.)); w/=w.x+w.y+w.z;
        float ca,fa; vec3 cn=triN(uCast,vRest*.55,w,ca), fn=triN(uFrac,vRest*1.15,w,fa);
        float broken=1.-smoothstep(.35,.65,vExt.x), crack=0., spE=0.; vec2 dgN=vec2(0.);
        ${opts.gravel ? '' : `vec4 dm=texture2D(uDamage,(vRest.xy-uDmgBox.xy)/uDmgBox.zw); float ff=smoothstep(.25,.6,rn.z)*(1.-broken);
        float sn=(texture2D(uFrac,vRest.xy*.31+.1).r-.62)*1.3+(texture2D(uFrac,vRest.xy*.93+.4).r-.62)*.9+(fa-.62)*.6;
        vec2 de=vec2(3./1536.,0.); vec2 dg=vec2(texture2D(uDamage,(vRest.xy-uDmgBox.xy)/uDmgBox.zw+de).r-dm.r,texture2D(uDamage,(vRest.xy-uDmgBox.xy)/uDmgBox.zw+vec2(0.,8./512.)).r-dm.r);
        float sp=ff*step(.02,dm.r)*smoothstep(.34,.42,dm.r+sn); dgN=dg*sp*3.2+0.; broken=max(broken,sp); crack=ff*smoothstep(.25,.7,dm.g)*(1.-broken); spE=ff*step(.02,dm.r)*smoothstep(.24,.34,dm.r+sn)*(1.-sp);`}
        float n1=vn(vRest.xy*2.3+vRest.z), n2=vn(vRest.xy*vec2(9.,1.1)+3.);
        float t1=texture2D(uFrac,vRest.xy*.17+.2).r, t2=texture2D(uFrac,vRest.xy*.53+.6).r, t3=texture2D(uCast,vRest.xy*.09).r;
        vec3 castC=mix(vec3(.30,.297,.287),vec3(.37,.365,.35),n1)*ca*1.5;
        // 돋을새김 글자 앞면: 바랜 흰 페인트
        float paint=smoothstep(.235,.262,vRest.z)*smoothstep(.55,.85,rn.z)*(1.-broken);
        float wear=(t1-.62)*1.0+(t2-.62)*1.25+(.60-t3)*1.3+(.58-ca)*1.6; paint*=1.-.80*smoothstep(.13,.21,wear);
        castC=mix(castC,vec3(.93,.915,.87)*(.70+.45*ca)*(1.-.12*n1),paint*.95);
        // 빗물 얼룩
        float streak=smoothstep(.45,.9,n2*.75+vn(vRest.xy*vec2(23.,2.3))*.35)*(1.-abs(rn.y)); castC*=1.-.26*streak*smoothstep(2.2,.2,vRest.y+n1);
        vec3 fracC=mix(vec3(.62,.60,.56),vec3(.70,.68,.64),n1)*fa*1.22;
        vec3 alb=mix(castC,fracC,broken); alb*=(1.-.82*crack)*(1.-.45*spE);
        gBroken=broken;
        // 젖음: 수면 근처는 짙은 물때, 비 올 때 윗면과 흘러내린 줄
        float line=.05+.05*vn(vRest.xy*6.)+.03*sin(uTime*1.3+vWp.x*2.); float tide=1.-smoothstep(line,line+.10+.10*n2,vWp.y);
        vec3 wn=normalize(vC0*rn.x+vC1*rn.y+cross(vC0,vC1)*rn.z)*mat3(viewMatrix);
        float rw=uRain*(.30+.45*smoothstep(.25,.75,n2)+.35*smoothstep(.3,.8,wn.y))*(1.-.45*broken);
        gWet=clamp(max(tide,rw),0.,1.); alb*=mix(1.,mix(.62,.50,max(tide,gBroken)),gWet);
        diffuseColor.rgb=alb; gDN=mix(cn*(1.-.6*paint)*1.1,fn*1.25,broken);
        gDN.xy+=dgN;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.88,.95,gBroken),mix(.34,.52,gBroken),gWet*gWet);')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal + (vC0*gDN.x+vC1*gDN.y+cross(vC0,vC1)*gDN.z)*mix(.8,.45,gWet*(1.-gBroken)));')
        .replace('#include <aomap_fragment>', `float ao0=vExt.y; reflectedLight.indirectDiffuse*=ao0; reflectedLight.indirectSpecular*=ao0*ao0; reflectedLight.directDiffuse*=mix(1.,ao0,.35);
          float wl=1.-smoothstep(0.,.55,vWp.y); reflectedLight.indirectDiffuse*=1.-.18*wl;`);
    };
    m.customProgramCacheKey = () => 'con' + (opts.gravel ? 'g' : '');
    return m;
  }
  const matCon = concrete(), matBack = concrete(), matGravel = concrete({ gravel: true });

  // 키캡 ----------------------------------------------------------
  const caps = createCaps(scene, U);
  // 잔돌 ----------------------------------------------------------
  const GN = 520, gg = new THREE.IcosahedronGeometry(1, 3); { // 여러 면으로 쳐낸 모난 돌
    const cut = [[.9, .3, .2, .62], [-.8, .5, .1, .70], [.1, .95, -.2, .55], [-.2, -.9, .35, .60], [.3, .2, .93, .66], [-.35, .1, -.9, .58], [.6, -.6, -.5, .72], [-.5, -.4, .75, .74], [.5, .7, .5, .78]].map(([x, y, z, d]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d]; });
    const p = gg.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = 1; for (const c of cut) { const d = x * c[0] + y * c[1] + z * c[2]; if (d > .05) s = Math.min(s, c[3] / d); } p.setXYZ(i, x * s * 1.25, y * s * .85, z * s); } gg.computeVertexNormals(); }
  const gravel = new THREE.InstancedMesh(gg, matGravel, GN); gravel.frustumCulled = false; gravel.castShadow = true; gravel.receiveShadow = true; scene.add(gravel);
  { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < GN; i++) gravel.setMatrixAt(i, z); }

  // 물결 시뮬레이션 -------------------------------------------------
  const SIM = 384, SW = 20, simC = new THREE.Vector2(0, 1.6), simOpt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  let simA = new THREE.WebGLRenderTarget(SIM, SIM, simOpt), simB = simA.clone();
  const fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); fsq.frustumCulled = false; fsScene.add(fsq);
  const simMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uD: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, uN: { value: 0 }, px: { value: 1 / SIM } }, vertexShader: FSQ,
    fragmentShader: `uniform sampler2D t; uniform vec4 uD[24]; uniform int uN; uniform float px; varying vec2 vUv; void main(){
      vec4 c=texture2D(t,vUv); float l=texture2D(t,vUv-vec2(px,0.)).r,r=texture2D(t,vUv+vec2(px,0.)).r,d=texture2D(t,vUv-vec2(0.,px)).r,u=texture2D(t,vUv+vec2(0.,px)).r;
      float dl=texture2D(t,vUv+vec2(-px,-px)).r+texture2D(t,vUv+vec2(px,-px)).r+texture2D(t,vUv+vec2(-px,px)).r+texture2D(t,vUv+vec2(px,px)).r;
      float lap=(l+r+d+u)*.2*4./4.+dl*.05-c.r; float v=(c.g+lap*.62)*.9925; float h=(c.r+v)*.9992;
      for(int i=0;i<24;i++){ if(i>=uN)break; vec2 q=(vUv-uD[i].xy)*${SW.toFixed(1)}; float R=uD[i].z, d2=dot(q,q)/(R*R); if(d2<6.) h+=uD[i].w*(d2-1.)*exp(-d2)*1.; }
      vec2 e=smoothstep(vec2(0.),vec2(.08),vUv)*smoothstep(vec2(0.),vec2(.08),1.-vUv); float k=mix(.9,1.,e.x*e.y); float fo=(c.b*.8+(texture2D(t,vUv+vec2(px,px)).b+texture2D(t,vUv-vec2(px,px)).b+texture2D(t,vUv+vec2(px,-px)).b+texture2D(t,vUv+vec2(-px,px)).b)*.05)*.9905; for(int i=0;i<24;i++){ if(i>=uN)break; vec2 q=(vUv-uD[i].xy)*${SW.toFixed(1)}; float R=uD[i].z*1.25; fo+=smoothstep(.018,.07,abs(uD[i].w))*exp(-dot(q,q)/(R*R)*1.4)*.9; } gl_FragColor=vec4(h*k,v*k,min(fo,1.4),1.); }` });
  const drops = [];
  function ripple(x, z, r, a) { if (drops.length < 220) drops.push([x, z, r, a]); }
  function pass(mat, target) { fsq.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }
  function stepWater() {
    const n = Math.min(24, drops.length); for (let i = 0; i < n; i++) { const d = drops.shift(); simMat.uniforms.uD.value[i].set((d[0] - simC.x) / SW + .5, (d[1] - simC.y) / SW + .5, d[2], d[3]); }
    simMat.uniforms.uN.value = n; simMat.uniforms.t.value = simA.texture; pass(simMat, simB); [simA, simB] = [simB, simA];
  }

  // 렌더 타깃 -------------------------------------------------------
  let W = 0, HH = 0, rtA, rtB, rtR, rtG, msaa = 4, rms = 2, bloom = [];
  const hdr = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const waterU = { ...U, uScene: { value: null }, uDepth: { value: null }, uRefl: { value: null }, uSim: { value: null }, uTM: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(.1, 400) }, uSimBox: { value: new THREE.Vector3(simC.x, simC.y, SW) }, uSunDir: { value: new THREE.Vector3(-.338, .052, -.94) }, uWall: { value: new THREE.Vector4(-4, 4, .22, 1) }, uFoamC: { value: new THREE.Color() } };
  const DEPTH = `uniform sampler2D uDepth; uniform vec2 uNF; float vz(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }`;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: waterU, depthTest: false, depthWrite: false,
    vertexShader: 'uniform mat4 uTM; varying vec3 vW; varying vec4 vR; varying float vZ; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vR=uTM*w; vec4 m=viewMatrix*w; vZ=-m.z; gl_Position=projectionMatrix*m; }',
    fragmentShader: SKY + HASH + DEPTH + /* glsl */`
    uniform sampler2D uScene,uRefl,uSim,uFrac; uniform vec4 uWall; uniform vec3 uFoamC; uniform float uTime,uRain,uWind; uniform vec2 uRes; uniform vec3 uSimBox,uSunDir; varying vec3 vW; varying vec4 vR; varying float vZ;
    vec2 lace(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 c=vec2(x,y); vec2 d=c+h22(i+c)-f; float e=dot(d,d); if(e<a){ b=a; a=e; } else b=min(b,e); } return vec2(sqrt(b)-sqrt(a),sqrt(a)); }
    vec3 gn(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.); float a=h12(i),b=h12(i+vec2(1,0)),c=h12(i+vec2(0,1)),d=h12(i+vec2(1,1)); return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y,du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx)); }
    // 방향성 있는 잔물결의 기울기
    vec2 waves(vec2 p,float dist){ vec2 g=vec2(0.); float a=1.,f=.55; mat2 m=mat2(.80,.60,-.60,.80); mat2 r=mat2(1.); vec2 drift=vec2(.35,.9);
      for(int i=0;i<5;i++){ float fade=exp(-dist*f*.022); vec3 n=gn(r*p*f*vec2(1.,1.7)+drift*uTime*(.45+.10*float(i))*(mod(float(i),2.)*1.6-.6)); g+=a*fade*(n.yz*vec2(1.,1.7))*r; a*=.62; f*=1.93; r=m*r; }
      return g; }
    vec2 rings(vec2 p,float sc,float sp){ vec2 g=vec2(0.); vec2 q=p*sc, id=floor(q);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 c=id+vec2(x,y); float h=h12(c+sc*17.); float t=uTime*sp+h*7.; float k=floor(t); t=fract(t); if(h12(c+k*3.1)>.35+.55*uRain) continue; vec2 o=c+.2+.6*h22(c+k*7.7); vec2 d=q-o; float l=length(d); float R=t*.95; float w=exp(-pow((l-R)*(17.-7.*t),2.))*sin((l-R)*(46.-14.*t))*pow(1.-t,2.6)*smoothstep(0.,.05,t); g+=d/max(l,.001)*w; } return g; }
    void main(){
      vec2 suv=gl_FragCoord.xy/uRes; float sd=vz(texture2D(uDepth,suv).r); if(sd<vZ) discard;
      vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
      float patchy=.35+1.1*smoothstep(.30,.75,vn(vW.xz*vec2(.028,.07)+uTime*.02)); 
      vec2 g=waves(vW.xz,dist)*mix(.0009,.030,uWind)*patchy;
      vec2 fw=fwidth(vW.xz); float foot=max(fw.x,fw.y); float rnear=exp(-dist*.05)*uRain*smoothstep(.045,.008,foot); if(rnear>.02) g+=(rings(vW.xz,3.6,1.6)+rings(vW.xz*mat2(.8,.6,-.6,.8)+31.7,5.3,2.1)*.85+rings(vW.xz*mat2(.6,.8,-.8,.6)-11.3,7.7,2.6)*.7)*.15*rnear;
      vec2 s=(vW.xz-uSimBox.xy)/uSimBox.z+.5; float inb=step(0.,s.x)*step(s.x,1.)*step(0.,s.y)*step(s.y,1.); const float e=1./384.;
      vec2 sg=vec2(0.); float foam=0.; if(inb>.5){ foam=texture2D(uSim,s).b; sg=vec2(texture2D(uSim,s+vec2(e,0.)).r-texture2D(uSim,s-vec2(e,0.)).r,texture2D(uSim,s+vec2(0.,e)).r-texture2D(uSim,s-vec2(0.,e)).r)/(2.*e*uSimBox.z); sg=sg/(1.+3.4*length(sg)); g+=sg*exp(-dist*.02)*smoothstep(.14,.02,foot); }
      vec3 N=normalize(vec3(-g.x,1.,-g.y));
      vec3 Rf=reflect(-V,N); Rf.y=abs(Rf.y); 
      // 먼 물일수록 반사가 세로로 늘어진다 (작은 물결의 평균)
      float rough=(mix(.0006,.020,uWind)*patchy+.012*uRain)*smoothstep(4.,60.,dist)+.0006; vec3 sk=vec3(0.);
      float j=h12(gl_FragCoord.xy+fract(uTime)*0.); for(int i=0;i<3;i++){ float o=(float(i)+j-.5)/2.; sk+=sky(normalize(Rf+vec3(0.,(o*o*3.2-.1*o)*rough*2.4,0.))); } sk/=3.;
      vec2 ruv=vR.xy/vR.w; float con=max(vW.z-uWall.z,0.)+max(0.,max(uWall.x-vW.x,vW.x-uWall.y))*1.; con=vW.z<uWall.z-.4?1.:mix(.10,1.,smoothstep(0.,1.5,con)); con=mix(1.,con,uWall.w); ruv+=vec2(-g.x*.55,-abs(g.y)*.55-g.y*.35)*mix(1.,.35,smoothstep(8.,40.,dist))*con; float slo=min(length(g),.4)*.012*con; vec4 rf=vec4(0.); 
      for(int i=0;i<5;i++){ rf+=texture2D(uRefl,ruv+vec2(0.,(float(i)-2.+(j-.5)*.7)*(.0004+.0018*uWind+.0010*uRain+slo))); } rf/=5.;
      vec3 refl=mix(sk,rf.rgb,clamp(rf.a,0.,1.));
      float F=.02+.98*pow(1.-max(dot(N,V),0.),5.); F=clamp(F*1.0,0.,1.);
      // 물 속
      vec2 ro=suv+g*vec2(.045,.03)/max(1.,vZ*.18); float d2=vz(texture2D(uDepth,ro).r); if(d2<vZ){ ro=suv; d2=sd; }
      float th=max(0.,d2-vZ)*(dist/max(vZ,.01)); vec3 deep=mix(vec3(.016,.026,.030),vec3(.030,.052,.066),uCalm)*(1.+uFlash*.8);
      vec3 under=d2>150.?deep:mix(deep,texture2D(uScene,ro).rgb*vec3(.50,.56,.55),exp(-th*vec3(4.6,3.3,3.1)));
      vec3 col=mix(under,refl,F);
      // 거품
      if(foam>.02){ vec2 fp=vW.xz+g*.18; float wob=texture2D(uFrac,fp*.8).r-.62; vec2 l1=lace(fp*4.6+wob*1.6),l2=lace(fp*13.+wob*3.+7.); float fo=foam*(.75+.9*texture2D(uFrac,fp*.23+.3).r); float web=max(smoothstep(.02+.62*fo,.0+.20*fo,l1.x),.75*smoothstep(.02+.66*fo,.0+.2*fo,l2.x)); float f1=clamp(mix(web*smoothstep(.0,.35,fo),1.,smoothstep(.75,1.25,fo+wob*.8)*.82),0.,1.); f1*=mix(.55,1.,smoothstep(.10,.01,foot)); col=mix(col,uFoamC*(.62+.36*l2.y+.5*wob),f1*.80); }
      // 해 반짝임
      float sp=pow(max(dot(normalize(Rf),normalize(uSunDir)),0.),900.); col+=vec3(3.2,1.9,.95)*sp*uCalm*uCalm*.6;
      // 젖은 물체와 물이 만나는 얇은 테
      if(sd<150.){ float edge=1.-smoothstep(0.,.05,(sd-vZ)); col+=edge*refl*.10; }
      gl_FragColor=vec4(col,1.);
    }` }));
  water.frustumCulled = false; water.renderOrder = 1;

  // 입자 (먼지·물안개·물방울) ------------------------------------------
  const PN = 900, pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); pg.setIndex([0, 1, 2, 0, 2, 3]);
  const pA = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4), pB = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4), pC = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4); for (const a of [pA, pB, pC]) a.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('a', pA); pg.setAttribute('b', pB); pg.setAttribute('c', pC); pg.instanceCount = 0;
  const partU = { ...U, uDepth: waterU.uDepth, uNF: waterU.uNF, uRes: waterU.uRes, uPuff: { value: puff }, uSpray: { value: spray }, uSoft: { value: 1 }, uLit: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() } };
  // a: 위치+크기, b: 속도방향(화면)+늘림+종류, c: 알파,회전,조각,밝기
  const partMat = new THREE.ShaderMaterial({ uniforms: partU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 a,b,c; varying vec2 vU; varying vec4 vC; varying float vK,vZ; varying vec3 vW; varying vec2 vR; varying float vY; void main(){ vec4 m=viewMatrix*vec4(a.xyz,1.); vU=position.xy; vC=c; vK=b.w;  vR=vec2(cos(c.y),sin(c.y)); vec2 o;
      if(b.w>1.5){ o=vec2(position.x*b.x,position.y+.985)*a.w; } else if(b.w>.5){ vec3 v=mat3(viewMatrix)*b.xyz; float l=length(v.xy); vec2 d=l>.01?v.xy/l:vec2(0.,1.); float len=a.w+l*.011; o=d*position.y*len+vec2(d.y,-d.x)*position.x*a.w; }
      else o=mat2(vR.x,vR.y,-vR.y,vR.x)*position.xy*a.w; m.xy+=o; vZ=-m.z; vW=a.xyz; vY=dot(m.xyz-viewMatrix[3].xyz,vec3(viewMatrix[1][0],viewMatrix[1][1],viewMatrix[1][2])); gl_Position=projectionMatrix*m; }`,
    fragmentShader: SKY + DEPTH + `uniform sampler2D uPuff,uSpray; uniform vec2 uRes; uniform float uSoft; uniform vec3 uLit,uAmb; varying vec2 vU,vR; varying vec4 vC; varying float vK,vZ,vY; varying vec3 vW; void main(){ if(vY<0.) discard;
      float soft=1.; if(uSoft>.5){ float sd=vz(texture2D(uDepth,gl_FragCoord.xy/uRes).r); soft=clamp((sd-vZ)/(vK>1.5?.12:vK>.5?.02:.45),0.,1.); if(soft<=0.) discard; }
      if(vK>1.5){ vec2 q=clamp(vec2(vU.x*.5+.5,.5-vU.y*.5+.085*vU.x*vU.x),.004,.996); float f=min(vC.z,14.999), i=floor(f), g=i+1.; vec3 A=texture2D(uSpray,vec2((mod(i,4.)+q.x)*.25,1.-(floor(i*.25+.01)+q.y)*.25)).rgb,B=texture2D(uSpray,vec2((mod(g,4.)+q.x)*.25,1.-(floor(g*.25+.01)+q.y)*.25)).rgb; vec3 p=mix(A,B,f-i); float al=smoothstep(.02,1.,p.r)*vC.x*soft*smoothstep(.992,.93,q.y); if(al<.003) discard;
        vec3 col=uAmb*(.42+.72*p.g)+uLit*(.10+.62*p.g*p.g); col+=vec3(.7,.8,1.)*uFlash*.22*p.g; gl_FragColor=vec4(col*al*vC.w,al); return; }
      if(vK<.5){ vec2 q=vU*.5+.5; vec3 p=texture2D(uPuff,(clamp(q,.01,.99)+vec2(mod(floor(vC.z+.5),2.),floor(floor(vC.z+.5)/2.+.01)))*.5).rgb; 
        vec2 L=vec2(vR.y,vR.x); float lt=p.g*(.5+.5*L.y)+p.b*(.5-.5*L.x); float al=pow(p.r,1.15)*vC.x*soft*smoothstep(1.,.8,max(abs(vU.x),abs(vU.y))); al*=smoothstep(0.,.28,vY); vec3 col=(uAmb*(.55+.45*p.g)+uLit*lt*lt*1.1)*vC.w; col+=vec3(.7,.8,1.)*uFlash*.12*vC.w; gl_FragColor=vec4(col*al,al); }
      else { float r=length(vU); if(r>1.) discard; vec3 n=vec3(vU,sqrt(1.-r*r)); float rim=pow(1.-n.z,1.6); vec3 col=mix(uAmb*.9,uAmb*2.0+uLit*.7,clamp(rim*.4+.6*max(0.,n.y),0.,1.)); col+=uLit*2.2*pow(max(0.,dot(n,normalize(vec3(-.45,.7,.55)))),40.); float al=vC.x*soft*(.55+.25*rim)*smoothstep(1.,.35,r); gl_FragColor=vec4(col*al*vC.w,al); } }` });
  const parts = new THREE.Mesh(pg, partMat); parts.frustumCulled = false; parts.renderOrder = 3;
  // 비 ------------------------------------------------------------
  const RN = 2600, rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', pg.attributes.position); rg.setIndex(pg.index); { const r = new Float32Array(RN * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); rg.setAttribute('r', new THREE.InstancedBufferAttribute(r, 4)); } rg.instanceCount = RN;
  const rainMat = new THREE.ShaderMaterial({ uniforms: { ...partU }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 r; uniform float uTime,uRain; uniform vec2 uRes; varying vec2 vU; varying float vA,vZ; varying vec3 vD; void main(){ vU=position.xy; float dz=.8+pow(r.z,1.6)*24.; float sp=9.+r.w*2.5; float y=mod(r.y*16.-uTime*sp,16.)-1.; 
      vec3 p=vec3((r.x-.5)*(4.+dz*1.7)+cameraPosition.x,y,cameraPosition.z-dz); vec3 dir=normalize(vec3(-.075,-1.,.03)); p.x+=(p.y)*.075; vec4 m=viewMatrix*vec4(p,1.); vec4 m2=viewMatrix*vec4(p-dir*sp*.0105*2.2,1.); vec4 c1=projectionMatrix*m,c2=projectionMatrix*m2; vec2 d=normalize((c2.xy/c2.w-c1.xy/c1.w)*uRes+1e-5); vec4 c=position.y<0.?c1:c2; float wpx=max(.0011*uRes.y*1.35/dz*2.2,.55); c.xy+=vec2(d.y,-d.x)*position.x*wpx/uRes*2.*c.w; gl_Position=c; vZ=dz; vA=step(r.x*.37+r.y*.63,uRain)*min(1.,wpx/1.)*.20*exp(-dz*.035)*smoothstep(.8,2.4,dz)*step(0.,p.y); vD=normalize(p-cameraPosition); }`,
    fragmentShader: SKY + DEPTH + `uniform vec2 uRes; uniform vec3 uAmb; varying vec2 vU; varying float vA,vZ; varying vec3 vD; void main(){ if(vz(texture2D(uDepth,gl_FragCoord.xy/uRes).r)<vZ) discard; float a=vA*(1.-vU.x*vU.x)*(1.-vU.y*vU.y); vec3 c=uAmb*1.9+uFlash*vec3(.6,.7,.9); gl_FragColor=vec4(c*a,a*.55); }` });
  const rain = new THREE.Mesh(rg, rainMat); rain.frustumCulled = false; rain.renderOrder = 4;
  const fx = new THREE.Scene(), blitMat = new THREE.ShaderMaterial({ uniforms: { t: waterU.uScene }, depthTest: false, depthWrite: false, vertexShader: FSQ, fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.); }' });
  const blit = new THREE.Mesh(fsq.geometry, blitMat); blit.frustumCulled = false; blit.renderOrder = 0; fx.add(blit, water, parts, rain);

  // 후처리 ----------------------------------------------------------
  const down = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0 } }, vertexShader: FSQ, fragmentShader: `uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)<.5?-1.:1.); c+=texture2D(t,vUv+o*px).rgb; } c/=8.; if(k>.5){ c=min(c,vec3(12.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l); } gl_FragColor=vec4(c,1.); }` });
  const up = new THREE.ShaderMaterial({ depthTest: false, blending: THREE.AdditiveBlending, transparent: true, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() } }, vertexShader: FSQ, fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y))); c+=w*texture2D(t,vUv+vec2(x,y)*px).rgb; } gl_FragColor=vec4(c/16.,1.); }` });
  const grade = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, b: { value: null }, uTime: U.uTime, uCalm: U.uCalm, uHit: { value: 0 }, uRes: waterU.uRes, uExp: { value: 1 }, uGrain: { value: 1 } }, vertexShader: FSQ,
    fragmentShader: HASH + `uniform sampler2D t,b; uniform float uTime,uCalm,uHit,uExp,uGrain; uniform vec2 uRes; varying vec2 vUv;
    vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,c=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/c),0.,1.); }
    void main(){ vec2 q=vUv-.5; float r2=dot(q,q); vec2 ca=q*r2*.006*uHit; vec3 c=vec3(texture2D(t,vUv+ca).r,texture2D(t,vUv).g,texture2D(t,vUv-ca).b); c+=texture2D(b,vUv).rgb*.055;
      c*=uExp*mix(1.62,1.18,uCalm); c*=1.-.42*smoothstep(.12,.62,r2*1.25); c=aces(c);
      float l=dot(c,vec3(.2126,.7152,.0722)); vec3 st=mix(vec3(.92,1.,1.05),vec3(1.04,1.01,.97),smoothstep(.05,.8,l)); vec3 dn=mix(vec3(.98,.98,1.04),vec3(1.03,1.,.97),l); c*=mix(st,dn,uCalm); c=mix(vec3(l),c,mix(1.16,1.06,uCalm));
      c=pow(max(c,0.),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),mix(.38,.16,uCalm)); gl_FragColor=vec4(c,dot(c,vec3(.299,.587,.114))); }` });
  const fxaa = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, uRes: waterU.uRes, uTime: U.uTime, uGrain: grade.uniforms.uGrain }, vertexShader: FSQ, fragmentShader: HASH + `uniform sampler2D t; uniform vec2 uRes; uniform float uTime,uGrain; varying vec2 vUv; void main(){ vec2 p=1./uRes; vec4 M=texture2D(t,vUv);
    float n=texture2D(t,vUv+vec2(0.,p.y)).a,s=texture2D(t,vUv-vec2(0.,p.y)).a,e=texture2D(t,vUv+vec2(p.x,0.)).a,w=texture2D(t,vUv-vec2(p.x,0.)).a,ne=texture2D(t,vUv+p).a,sw=texture2D(t,vUv-p).a,nw=texture2D(t,vUv+vec2(-p.x,p.y)).a,se=texture2D(t,vUv+vec2(p.x,-p.y)).a;
    float mn=min(M.a,min(min(n,s),min(e,w))),mx=max(M.a,max(max(n,s),max(e,w))),r=mx-mn; vec3 c=M.rgb;
    if(r>max(.035,mx*.10)){ bool hz=abs(n+s-2.*M.a)*2.+abs(ne+se-2.*e)+abs(nw+sw-2.*w)>=abs(e+w-2.*M.a)*2.+abs(ne+nw-2.*n)+abs(se+sw-2.*s); float a=hz?s:w,b=hz?n:e; bool lo=abs(a-M.a)>=abs(b-M.a); float g=max(abs(a-M.a),abs(b-M.a))*.25, L=.5*((lo?a:b)+M.a), st=(hz?p.y:p.x)*(lo?-1.:1.);
      vec2 q=vUv+(hz?vec2(0.,st*.5):vec2(st*.5,0.)), o=hz?vec2(p.x,0.):vec2(0.,p.y), A=q,B=q; float da=0.,db=0.; bool fa=false,fb=false; for(int i=0;i<9;i++){ float k=i<4?1.:(i<7?2.:4.); if(!fa){ A-=o*k; da=texture2D(t,A).a-L; fa=abs(da)>=g; } if(!fb){ B+=o*k; db=texture2D(t,B).a-L; fb=abs(db)>=g; } if(fa&&fb) break; }
      float d1=hz?vUv.x-A.x:vUv.y-A.y,d2=hz?B.x-vUv.x:B.y-vUv.y; float po=d1<d2?da:db; float off=(M.a-L<0.)!=(po<0.)?.5-min(d1,d2)/(d1+d2):0.; float av=(2.*(n+s+e+w)+ne+nw+se+sw)/12.; float sb=smoothstep(0.,1.,clamp(abs(av-M.a)/r,0.,1.)); off=max(off,sb*sb*.6); c=texture2D(t,vUv+(hz?vec2(0.,st*off):vec2(st*off,0.))).rgb; }
    float g2=h12(gl_FragCoord.xy+fract(uTime*7.31)*vec2(917.,431.))-.5; c+=g2*mix(.034,.018,M.a)*uGrain; gl_FragColor=vec4(c,1.); }` });

  function tier(o) { msaa = o.msaa; rms = o.rms; if (key.shadow.mapSize.x !== o.shadow) { key.shadow.mapSize.set(o.shadow, o.shadow); key.shadow.map?.dispose(); key.shadow.map = null; } }
  function resize(w, h, dpr) {
    W = Math.max(2, Math.round(w * dpr)); HH = Math.max(2, Math.round(h * dpr)); renderer.setPixelRatio(1); renderer.setSize(W, HH, false);
    [rtA, rtB, rtR, rtG, ...bloom].forEach(r => { r?.depthTexture?.dispose(); r?.dispose(); });
    rtA = new THREE.WebGLRenderTarget(W, HH, { ...hdr, samples: msaa }); rtA.depthTexture = new THREE.DepthTexture(W, HH, THREE.UnsignedIntType);
    rtB = new THREE.WebGLRenderTarget(W, HH, { ...hdr, depthBuffer: false }); rtG = new THREE.WebGLRenderTarget(W, HH, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rtR = new THREE.WebGLRenderTarget(W >> 1, HH >> 1, { ...hdr, samples: rms });
    bloom = []; for (let i = 0, a = W >> 1, b = HH >> 1; i < 6 && b > 6; i++, a >>= 1, b >>= 1) bloom.push(new THREE.WebGLRenderTarget(a, b, { ...hdr, depthBuffer: false }));
    waterU.uRes.value.set(W, HH); waterU.uScene.value = rtA.texture; waterU.uDepth.value = rtA.depthTexture; waterU.uRefl.value = rtR.texture; camera.aspect = W / HH; camera.updateProjectionMatrix();
  }

  // 반사 카메라
  const rc = new THREE.PerspectiveCamera(), v = new THREE.Vector3(), tgt = new THREE.Vector3(), rot = new THREE.Matrix4(), pl = new THREE.Plane(), cp = new THREE.Vector4(), qv = new THREE.Vector4(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), clearC = new THREE.Color(0, 0, 0);
  function reflectCam() {
    rc.position.copy(camera.position); rc.position.y *= -1; rot.extractRotation(camera.matrixWorld); tgt.set(0, 0, -1).applyMatrix4(rot).add(camera.position); tgt.y *= -1; rc.up.set(0, 1, 0).applyMatrix4(rot); rc.up.y *= -1; rc.up.multiplyScalar(-1); rc.lookAt(tgt); rc.updateMatrixWorld(); rc.projectionMatrix.copy(camera.projectionMatrix);
    waterU.uTM.value.copy(bias).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    pl.setFromNormalAndCoplanarPoint(v.set(0, 1, 0), tgt.set(0, -.01, 0)); pl.applyMatrix4(rc.matrixWorldInverse); cp.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const m = rc.projectionMatrix.elements;
    qv.set((Math.sign(cp.x) + m[8]) / m[0], (Math.sign(cp.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); cp.multiplyScalar(2 / cp.dot(qv)); m[2] = cp.x; m[6] = cp.y; m[10] = cp.z + 1; m[14] = cp.w; rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();
  }

  const cS = new THREE.Color(.80, .86, .90), cD = new THREE.Color(1., .55, .30);
  function render() {
    renderer.info.reset(); const calm = U.uCalm.value, fl = U.uFlash.value;
    key.position.set(THREE.MathUtils.lerp(-6, -8.5, calm), THREE.MathUtils.lerp(10, 5.5, calm), THREE.MathUtils.lerp(6.5, 4.5, calm)); key.color.copy(cS).lerp(new THREE.Color(1, .80, .62), calm); key.intensity = THREE.MathUtils.lerp(1.95, 1.15, calm);
    rim.position.set(-3.7, THREE.MathUtils.lerp(4, 1.1, calm), -9); rim.color.copy(cS).lerp(cD, calm); rim.intensity = THREE.MathUtils.lerp(.7, 5.2, calm * calm) + fl * 2.6; if (fl > .01) rim.color.lerp(new THREE.Color(.75, .85, 1), Math.min(1, fl));
    scene.environmentIntensity = 1.0 + fl * .2; partU.uAmb.value.setRGB(.30, .34, .37).lerp(new THREE.Color(.42, .40, .46), calm); waterU.uFoamC.value.setRGB(.42, .47, .50).lerp(new THREE.Color(.78, .66, .60), calm); partU.uLit.value.setRGB(.34, .345, .34).lerp(new THREE.Color(.85, .56, .38), calm);
    updateEnv(); camera.updateMatrixWorld(); waterU.uNF.value.set(camera.near, camera.far); waterU.uSim.value = simA.texture;
    // 1 반사
    reflectCam(); dome.visible = false; renderer.setRenderTarget(rtR); renderer.setClearColor(clearC, 0); renderer.clear(); renderer.render(scene, rc);
    renderer.shadowMap.autoUpdate = false; partU.uSoft.value = 0; if (pg.instanceCount) { pfx.add(parts); renderer.render(pfx, rc); fx.add(parts); } partU.uSoft.value = 1;
    // 2 본 장면
    dome.visible = true; renderer.setRenderTarget(rtA); renderer.setClearColor(clearC, 1); renderer.clear(); renderer.render(scene, camera); renderer.shadowMap.autoUpdate = true;
    // 3 물·입자
    rain.visible = U.uRain.value > .01; renderer.setRenderTarget(rtB); renderer.render(fx, camera);
    // 4 번짐·색
    let src = rtB; for (let i = 0; i < bloom.length; i++) { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.k.value = i === 0 ? 1 : 0; pass(down, bloom[i]); src = bloom[i]; }
    for (let i = bloom.length - 1; i > 0; i--) { up.uniforms.t.value = bloom[i].texture; up.uniforms.px.value.set(1 / bloom[i].width, 1 / bloom[i].height); pass(up, bloom[i - 1]); }
    grade.uniforms.t.value = rtB.texture; grade.uniforms.b.value = bloom[0].texture; pass(grade, rtG); fxaa.uniforms.t.value = rtG.texture; pass(fxaa, null);
  }
  const pfx = new THREE.Scene();
  return { THREE, matBack, tier, waterU, renderer, scene, camera, U, matCon, caps, gravel, GN, ripple, stepWater, resize, render, updateEnv, grade, parts: { pA, pB, pC, pg, PN }, size: () => [W, HH] };
}

// ---------------------------------------------------------------- 키캡
export const CLASSES = [1, 1.25, 1.5, 1.75, 2.25, 6.25];
export const CAP = .30;               // 1u 크기(m)
function capGeometry(w, N = 40) {
  // 둥근 사각형 고리를 쌓아 올린다: 아래 테 → 옆면 → 둥근 어깨 → 오목한 윗면
  const rings = [], hw = w / 2 - .025, hd = .475;
  const ring = (ax, az, y, r, dish = 0, tag = 0) => rings.push({ ax, az, y, r, dish, tag });
  const tw = hw - .135, td = .335, T = .56;
  ring(hw - .055, hd - .055, .10, .06, 0, 2); ring(hw - .05, hd - .05, .0, .07, 0, 2); ring(hw - .012, hd - .012, -.0, .085); ring(hw, hd, .012, .09);
  for (let i = 1; i <= 5; i++) { const t = i / 6; ring(hw + (tw - hw) * (t * .86 + t * t * .14), hd + (td - hd) * (t * .86 + t * t * .14), T * t, .09 + .07 * t); }
  ring(tw + .012, td + .012, T - .045, .16); ring(tw + .002, td + .002, T - .018, .16, .3); ring(tw - .018, td - .018, T - .004, .155, .7); ring(tw - .045, td - .045, T, .14, 1);
  for (let i = 1; i <= 6; i++) { const s = 1 - i / 6.0; ring((tw - .045) * s, (td - .045) * s, T, .14 * s, 1, 1); }
  const pos = [], uv = [], tag = [], idx = [];
  for (const R of rings) for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = 7, k = 1 / Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), 1 / n); let x = c * k, z = s * k;
    // 모서리에 점을 몰아준다
    const px = R.ax * x, pz = R.az * z, tx = tw || 1;
    const u = px / tw, v = pz / td, dish = R.dish * (w > 6 ? -.035 * (1 - v * v) : .062 * (1 - Math.min(1, u * u))) ;
    pos.push(px, R.y - Math.max(-.04, dish) - (R.y > .3 ? (pz / td) * .05 : 0), pz); uv.push(px / (tw * 2) + .5, .5 - pz / (td * 2)); tag.push(R.tag === 2 ? 0 : R.y > .5 ? 1 : .5);
  }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  // 바닥 안쪽 막음
  const base = pos.length / 3; pos.push(0, .36, 0); uv.push(-1, -1); tag.push(0); for (let i = 0; i <= N; i++) { const o = i * 3; pos.push(pos[o] * .96, .10, pos[o + 2] * .96); uv.push(-1, -1); tag.push(0); } for (let i = 0; i < N; i++) idx.push(base, base + 1 + i, base + 2 + i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('tag', new THREE.Float32BufferAttribute(tag, 1)); g.setIndex(idx); g.computeVertexNormals();
  // 이음매 법선 맞추기
  const n = g.attributes.normal; for (let r = 0; r < rings.length; r++) { const a = r * (N + 1), b = a + N; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  g.translate(0, -.26, 0); return g;
}
export const ROWS = [
  [['Escape', 'esc'], ...'1234567890-='.split('').map((c, i) => [i < 10 ? 'Digit' + c : ['Minus', 'Equal'][i - 10], '!@#$%^&*()_+'[i] + '\n' + c]), ['Backspace', '←', 2.25]],
  [['Tab', 'tab', 1.5], ...'QWERTYUIOP'.split('').map((c, i) => ['Key' + c, c, 1, 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ'[i]]), ['BracketLeft', '{\n['], ['BracketRight', '}\n]'], ['Backslash', '₩', 1.5]],
  [['CapsLock', 'caps', 1.75], ...'ASDFGHJKL'.split('').map((c, i) => ['Key' + c, c, 1, 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ'[i]]), ['Semicolon', ':\n;'], ['Quote', '"\n\''], ['Enter', 'enter', 2.25]],
  [['ShiftLeft', 'shift', 2.25], ...'ZXCVBNM'.split('').map((c, i) => ['Key' + c, c, 1, 'ㅋㅌㅊㅍㅠㅜㅡ'[i]]), ['Comma', '<\n,'], ['Period', '>\n.'], ['Slash', '?\n/'], ['ShiftRight', 'shift', 2.25]],
  [['ControlLeft', 'ctrl', 1.25], ['MetaLeft', 'win', 1.25], ['AltLeft', 'alt', 1.25], ['Space', '', 6.25], ['Lang1', '한/영', 1.25], ['Lang2', '한자', 1.25], ['ControlRight', 'ctrl', 1.25]],
];
function createCaps(scene, U) {
  const A = 1024, cv = document.createElement('canvas'); cv.width = cv.height = A; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, A, A); g.fillStyle = '#fff';
  const map = {}, list = []; let n = 0;
  ROWS.forEach((row, ry) => { let x = 0; const tot = row.reduce((s, k) => s + (k[2] || 1), 0); for (const [code, label, w = 1, ko] of row) { map[code] = { code, label, w, ko, cls: CLASSES.indexOf(w), u: (x + w / 2) / tot, row: ry, cell: n++, mod: !/^(Key|Digit|Minus|Equal|Bracket|Semi|Quote|Comma|Period|Slash|Space|Backsl)/.test(code) }; list.push(map[code]); x += w; } });
  const C = 128, per = 8, drawLegends = () => {
    g.fillStyle = '#000'; g.fillRect(0, 0, A, A); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    for (const k of list) { const x = (k.cell % per) * C, y = (k.cell / per | 0) * C; g.save(); g.translate(x, y); g.beginPath(); g.rect(3, 3, C - 6, C - 6); g.clip(); const sx = k.w > 1 ? .67 / (k.w - .32) : 1; 
      if (k.label.includes('\n')) { const [a, b] = k.label.split('\n'); g.font = '600 38px "IBM Plex Sans KR",sans-serif'; g.textAlign = 'left'; g.fillText(a, 26, 40); g.fillText(b, 26, 90); }
      else if (k.ko) { g.font = '600 50px "IBM Plex Sans KR",sans-serif'; g.textAlign = 'left'; g.fillText(k.label, 20, 40); g.font = '500 44px "IBM Plex Sans KR",sans-serif'; g.textAlign = 'right'; g.fillText(k.ko, 110, 90); }
      else if (k.label) { g.translate(k.w > 1.3 ? 14 : 12, 64); g.scale(sx, 1); g.textAlign = 'left'; g.font = '600 36px "IBM Plex Sans KR",sans-serif'; g.fillText(k.label, 0, 0); } g.restore(); }
  };
  drawLegends(); const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 8; tex.colorSpace = THREE.NoColorSpace;
  const makeMat = (tex, grid, big) => { const mat = big ? new THREE.MeshPhysicalMaterial({ roughness: .42, metalness: 0, clearcoat: .55, clearcoatRoughness: .16 }) : new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0 });
  mat.onBeforeCompile = s => {
    s.uniforms.uLeg = { value: tex }; s.uniforms.uGrid = { value: grid }; s.uniforms.uRain = U.uRain; s.uniforms.uTime = U.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tag; attribute vec2 cell; varying vec2 vLU, vCell; varying float vTag; varying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLU=uv; vCell=cell; vTag=tag; vOp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLeg; uniform float uGrid; uniform float uRain; varying vec2 vLU,vCell; varying float vTag; varying vec3 vOp;' + HASH)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float leg=0.; if(vTag>.75&&vLU.x>0.&&vLU.x<1.&&vLU.y>0.&&vLU.y<1.){ vec2 q=vec2(vLU.x,1.-vLU.y); leg=texture2D(uLeg,vec2((vCell.x+q.x)/uGrid,1.-(vCell.y+q.y)/uGrid)).r; }
        float lumc=dot(vColor,vec3(.33)); vec3 ink=lumc>.35?vec3(.035,.038,.045):vec3(.86,.85,.82); if(vColor.r>vColor.g*3.) ink=vec3(.93,.90,.86); diffuseColor.rgb=mix(diffuseColor.rgb,ink,leg*.95); if(vTag<.25) diffuseColor.rgb*=.35;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness-.10*uRain+.05*(vn(vOp.xz*90.)-.5);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float a=vn(vOp.xz*70.+vOp.y*50.),b=vn(vOp.xz*70.+vOp.y*50.+vec2(.6,0.)),c2=vn(vOp.xz*70.+vOp.y*50.+vec2(0.,.6)); normal=normalize(normal+vec3(b-a,c2-a,0.)*.05);'+(big?`
        vec2 dp=vOp.xz*vec2(15.,15.)+vOp.y*vec2(3.,9.); vec2 id=floor(dp); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 cc=id+vec2(x,y); float hh=h12(cc); if(hh>.42) continue; vec2 dd=dp-(cc+.25+.5*h22(cc)); float rr=.10+.22*h12(cc+9.); float ll=length(dd)/rr; if(ll<1.){ normal=normalize(normal+vec3(dd/rr*1.1*ll,0.)); roughnessFactor=.10; } }
        float du=vn(vOp.xz*5.+3.)*.42+vn(vOp.xz*19.)*.30+vn(vOp.xz*61.)*.28; float ds=smoothstep(.46,.86,du)*smoothstep(-.1,.3,vOp.y+.1)*.34; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.27,.24),ds); roughnessFactor=mix(roughnessFactor,.8,ds);`:'')+'}');
  }; mat.customProgramCacheKey = () => 'cap' + (big ? 'B' : ''); return mat; };
  const mat = makeMat(tex, 8, false);
  const MAX = [58, 10, 10, 8, 12, 7], M = new THREE.Matrix4().makeScale(0, 0, 0);
  const col = { alpha: new THREE.Color(.57, .545, .49), mod: new THREE.Color(.20, .225, .245), red: new THREE.Color(.50, .042, .026) };
  const meshes = CLASSES.map((w, i) => { const geo = capGeometry(w); const cell = new THREE.InstancedBufferAttribute(new Float32Array(MAX[i] * 2), 2); geo.setAttribute('cell', cell); const m = new THREE.InstancedMesh(geo, mat, MAX[i]); for (let k = 0; k < MAX[i]; k++) { m.setMatrixAt(k, M); m.setColorAt(k, col.alpha); } m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; });
  const bc = document.createElement('canvas'); bc.width = bc.height = 1024; const btex = new THREE.CanvasTexture(bc); btex.anisotropy = 8; btex.colorSpace = THREE.NoColorSpace; const bigGeo = capGeometry(2.25, 96), bigMat = makeMat(btex, 1, true);
  const drawBig = () => { const q = bc.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, 1024, 1024); q.save(); q.translate(80, 520); q.scale(.67 / 1.93, 1); q.fillStyle = '#fff'; q.textBaseline = 'middle'; q.font = '600 300px "IBM Plex Sans KR",sans-serif'; q.fillText('enter', 0, 0); q.restore(); btex.needsUpdate = true; };
  return { map, list, meshes, MAX, col, bigGeo, bigMat, redraw() { drawBig(); drawLegends(); tex.needsUpdate = true; } };
}
