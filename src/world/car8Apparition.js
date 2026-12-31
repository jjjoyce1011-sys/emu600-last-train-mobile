import * as THREE from 'three';

// Local -Z faces the victim. The existing story actor owns all world transforms,
// reveal timing and visibility. Only its rendered skin changes in the last car.
function surface() {
  return new THREE.ShaderMaterial({
    uniforms: {
      clock: { value: 0 }, unrest: { value: 0 }, beam: { value: new THREE.Vector3() },
      aim: { value: new THREE.Vector3() }, power: { value: 0 }
    },
    vertexShader: `
      uniform float clock, unrest;
      attribute float fringe;
      varying vec3 P, N, local;
      varying float eye;
      void main() {
        vec3 p = position;
        eye = max(0., -fringe);
        float flow = max(fringe, 0.);
        float k = 3.7 * clock + 9. * p.y + 14. * p.x;
        p.x += flow * unrest * (.034 * sin(k) + .012 * sin(2.2 * k + p.z * 14.));
        p.z += flow * unrest * (.045 * cos(.73*k) + .085);
        local = position;
        P = (modelMatrix * vec4(p, 1.)).xyz;
        N = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(P,1.);
      }
    `,
    fragmentShader: `
      uniform vec3 beam, aim;
      uniform float power;
      varying vec3 P, N, local;
      varying float eye;
      void main() {
        vec3 n = normalize(N), v = normalize(cameraPosition - P);
        vec3 d = P - beam;
        float torch = power * smoothstep(.977, .992, dot(normalize(d),aim))
            / (1. + .16 * dot(d,d));
        float rim = pow(1. - abs(dot(n,v)), 2.8);
        float key = max(0.,dot(n,normalize(vec3(-.45,.86,.27))));
        float line = local.x * 240. + 32. * local.z + 2.2 * sin(local.y * 19. + 37. * local.x);
        float fibre = .84 + .1*sin(line) + .06*cos(line*2.6);
        float sheen = pow(max(0.,dot(n,normalize(v+vec3(-.4,.85,.15)))),12.);
        float diffuse = .0028 + .007 * key + .015 * sheen;
        diffuse += torch * (.023 + .042 * sheen) * (.4 + .6 * key);
        vec3 ink = vec3(.54,.69,.88) * fibre * (diffuse + rim*(.024+.105*key));
        gl_FragColor = vec4(mix(ink,vec3(.95,.84,.68)*(.45+.55*abs(dot(n,v))),eye),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

// Build multiple tapered cross sections in one indexed mesh per articulated part.
// Each ring is [height, half width, half depth, center Z, center X, free end weight].
function shape(parent, material, build) {
  const pos = [], fringe = [], indices = [];
  const loft = (rings, sides = 12, flutes = 0) => {
    const start = pos.length / 3;
    rings.forEach(([y, w, d, z = 0, x = 0, loose = 0], row) => {
      for (let j = 0; j < sides; j++) {
        const t = Math.PI * 2 * j / sides;
        const r = 1 + flutes * (Math.sin(t * 9 + y) + .5 * Math.cos(5 * t - y * 2));
        pos.push(x + w * Math.cos(t) * r, y, z + d * Math.sin(t) * r);
        fringe.push(loose);
        if (row) {
          const a = start + (row - 1) * sides + j;
          const b = start + (row - 1) * sides + (j+1) % sides;
          indices.push(a, b, a+sides, b, b+sides, a+sides);
        }
      }
    });
  };
  build(loft);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('fringe', new THREE.Float32BufferAttribute(fringe,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

function makeBody(root, mat) {
  return shape(root, mat, loft => {
    // Bent nape, prominent collarbones, sunken waist and split, trailing mantle.
    loft([[1.94,.061,.07,-.12],[1.83,.115,.108,-.068],[1.77,.215,.143,-.015],
      [1.72,.306,.158],[1.65,.32,.173],[1.57,.263,.17,-.018],
      [1.46,.233,.15,-.026],[1.34,.181,.119,-.014],[1.20,.148,.103,.023],
      [1.05,.176,.128,.051],[.93,.187,.135,.059],[.70,.182,.135,.095,0,.27],
      [.46,.153,.081,.19,.015,.65],[.23,.076,.047,.27,-.07,.84],
      [.075,.001,.001,.41,-.11,1]],36,.08);
    for(const s of [-1,1]) {
      loft([[1.8,.025,.02,-.08,.067*s],[1.72,.127,.07,-.092,.165*s],
        [1.67,.112,.056,-.11,.166*s],[1.6,.003,.006,-.132,.061*s]]);
      for(let j=0;j<5;j++){
        const y=1.61-j*.064, w=.245-.015*j, z=-.164+.009*j;
        loft([[y,.014,.016,z*.47,s*w],[y-.035,.057,.025,z*.78,s*w*.71],
          [y-.075,.041,.017,z,s*w*.38],[y-.109,.002,.002,z,s*.025]],8);
      }
    }
    for(let j=0;j<32;j++){
      const t=j*2.4, x=Math.cos(t), z=Math.sin(t);
      const end=.012+.19*(1+Math.sin(7.3*j))+.11*Math.max(0,-z);
      const bend=.079*Math.cos(3.2*j);
      loft([[1.29,.027,.021,.092*z,.134*x],
        [1.02,.067,.045,.052+.126*z,.168*x,.08],
        [.79,.058,.039,.096+.143*z,.186*x+bend,.24],
        [.79+(end-.79)*.55,.032,.022,.18+.15*z,.246*x+bend,.48],
        [end+.095,.012,.011,.29+.16*z,.287*x+bend*.65,.84],
        [end,0,0,.35+.17*z,.299*x+bend*.84,1]],6);
    }
  });
}

function makeHead(parent, mat) {
  const head = shape(parent, mat, loft => {
    loft([[.181,.001,.001],[.175,.051,.048],[.15,.089,.091],[.107,.115,.117],
      [.058,.128,.132],[.012,.125,.131,-.014],[-.027,.112,.121,-.019],
      [-.091,.084,.092,-.038],[-.145,.051,.06,-.052],[-.169,0,0,-.076]],24,.029);
    for(let j=0;j<11;j++) {
      const x=(j-5)*.015, z=-.144+x*x*4.1;
      loft([[.003,.009,.004,z,x],[-.056,.008,.008,z+.004,x*.87],
        [-.124,.004,.006,z+.014,x*.77],[-.165-.06*Math.sin(j*1.83),0,0,z+.048,x*.72]],5);
    }
    for (const s of [-1,1]) {
      const x=s*.047;
      // Recessed, light-catching slits under overhanging brows.
      loft([[.028,0,0,-.138,x,-1],[.026,.008,.004,-.139,x,-1],
        [.022,.013,.006,-.139,x,-1],[.018,.014,.006,-.139,x,-1],
        [.014,.012,.005,-.139,x,-1],[.011,.007,.004,-.138,x,-1],
        [.009,0,0,-.138,x,-1]],12);
      loft([[.085,.012,.012,-.08,s*.088],[.056,.044,.027,-.103,s*.067],
        [.033,.041,.018,-.126,s*.051],[.026,.012,.006,-.136,s*.021]],10);
      for (let j=0;j<9;j++) {
        const u=j/8, end=.20+.11*Math.sin(j*2.3+s)+.24*u;
        const w=.079+.048*Math.sin(u*3.14);
        loft([[.16,.023,.016,0,s*.045],[.094,.028,.031,u*.12-.089,s*w*.799],
          [.008,.023,.024,u*.18-.115,s*w],[-.114,.013,.015,u*.2-.103,s*(w+.01),.07],
          [-end*.83,.008,.008,u*.28-.107,s*(w+.043),.19],
          [-end,0,0,u*.35-.1,s*(w+.074),.34]],6);
      }
    }
  });
  head.position.set(0,1.93,-.159);
  return head;
}

function makeArm(parent, mat, s) {
  const upper=shape(parent,mat,loft=>{
    loft([[.094,.005,.006],[.054,.077,.074],[0,.095,.10],
      [-.126,.076,.072,.017,s*.036],[-.34,.048,.048,.066,s*.084],
      [-.494,.042,.047,.084,s*.108],[-.535,0,0,.087,s*.11]],14,.06);
    for (let j=0;j<6;j++) {
      const u=j/5, x=s*(.045+.025*Math.cos(6*j));
      loft([[0,.023,.03,.09*u,x],[-.19,.032,.026,.121*u,x+s*.056,.08],
        [-.42,.012,.014,.215*u,x+s*.086,.31],[-.46-.31*u,0,0,.34*u,x+s*.137,.77]],6);
    }
  });
  upper.position.set(s*.28,1.67,0);
  const fore=shape(upper,mat,loft=>{
    loft([[.044,0,0],[0,.044,.048],[-.105,.056,.062,-.007],
      [-.225,.043,.05,-.01],[-.49,.026,.031],[-.53,.037,.032],
      [-.591,.062,.031,-.012],[-.653,.063,.027,-.025],[-.68,0,0,-.029]],12,.09);
    for(let j=0;j<4;j++){
      const x=(j-1.5)*.031*s, len=[.191,.231,.216,.174][j];
      loft([[-.60,.009,.012,-.034,x*.86],[-.647,.018,.019,-.028,x],
       [-.65-len*.42,.012,.012,-.061,x*1.65],[-.65-len*.53,.013,.014,-.064,x*1.74],
       [-.65-len*.84,.008,.009,-.054,x*2.12],[-.65-len,0,0,-.017,x*1.91]],7);
    }
    loft([[-.544,.011,.013,0,-s*.024],[-.603,.022,.024,-.012,-s*.056],
      [-.67,.015,.016,-.036,-s*.118],[-.734,0,0,-.011,-s*.137]],8);
  });
  fore.position.set(s*.108,-.487,.084);
  return {upper,fore,s};
}


export function createCar8Apparition() {
  const root = new THREE.Group();
  root.name = 'Car8_Apparition';
  const mat = surface(), u = mat.uniforms;
  const body = makeBody(root, mat);
  const head = makeHead(body, mat);
  const arms = [-1,1].map(s => makeArm(body, mat, s));
  // Soft contact on the carriage floor, independent of vertical sway.
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.44,1.3),new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv;
      void main(){float a=1.-smoothstep(.0,.5,length(vUv-.5));
        gl_FragColor=vec4(.004,.005,.008,.82*a*a);}`
  }));
  contact.rotation.x=-Math.PI/2;
  root.add(contact);
  const legs = [-1,1].map(s => {
    const leg = shape(root, mat, loft => {
      loft([[.04,.076,.073],[-.18,.079,.08],[-.46,.043,.05,-.048,s*.042],
        [-.52,.05,.057,-.038,s*.044],[-.65,.057,.055,.017,s*.056],
        [-.9,.031,.035,.068,s*.068],[-.945,.045,.073,.024,s*.068],
        [-.985,.043,.107,-.014,s*.069],[-.992,0,0,-.014,s*.069]],10,.045);
    });
    leg.position.set(.094*s,1,.04);
    return leg;
  });
  // A shallow smoky trail only behind the torso, never a second target or a screen pass.
  const echo = shape(root, new THREE.MeshBasicMaterial({
    color: 0x0a1120, transparent:true, opacity:.16, depthWrite:false
  }), loft => {
    loft([[1.82,0,0],[1.7,.33,.15],[1.52,.26,.16],[1.2,.15,.1],
      [.9,.19,.14],[.37,.25,.09,.19],[.08,0,0,.32]],12);
  });
  let original, active = false, clock = 0, phase = '', age = 0;
  const ramp = THREE.MathUtils.smoothstep;
  function attach(host) {
    original = host.children.slice();
    root.visible = false;
    host.add(root);
  }
  function update(player, lighting, dt) {
    const inCar = player.phase === 'act6' && !player.act6ExitScene;
    if (active !== inCar) {
      active = inCar;
      root.visible = active;
      for (const part of original) part.visible = !active;
      phase = '';
      clock = 0;
    }
    if (!active) return;
    const state = player.car8MonsterState;
    if (state !== phase) { phase = state; age = 0; }
    if (state === 'hidden') return;
    age += dt;
    clock += dt;
    const reduced = lighting.reduceFlashes;
    const charge = state === 'charging', grab = state === 'grabbing';
    const recoil = state === 'staggered' ? 1-ramp(age,0,1.1) : 0;
    const approach = 1-ramp(Math.abs(player.z-player.car8MonsterZ),1.2,5.0);
    const drive = charge ? ramp(age,0,.24) : 0;
    const reach = grab ? 1 : drive * approach;
    const stoop = grab ? 1 : drive * (1-ramp(Math.abs(player.z-player.car8MonsterZ),1.15,2.45));
    const run = drive * (1-stoop);
    contact.position.set(0,.012-root.parent.position.y,.108);
    const stride = Math.sin(clock*8.7)*run;
    const lean = .035 + run*.107 + reach*.056 - recoil*.15;
    const still = state === 'pause' ? ramp(age,.13,.47) : charge ? 1-drive : 0;
    body.rotation.set(-lean, -.105*stride, -.038 + .044*stride);
    body.position.set(0,-.262*stoop,Math.sin(lean));
    head.rotation.set(.12 - .14*reach + .26*recoil, .1*Math.sin(clock*1.8),
      .12 + still*.32 - .32*run - .42*stoop + .05*Math.sin(3*clock));
    for (let i=0;i<2;i++) {
      const {upper,fore,s} = arms[i];
      const lead = s < 0 ? 1 : .58;
      upper.rotation.x = -.04 + .32*stride*s + .40*lead*reach + stoop*.49 - recoil*.28;
      upper.rotation.z = s*(.07+.11*run-.09*reach);
      fore.rotation.x = .27 + .1*s + run*.23 + .20*stride*s + lead*.35*reach + stoop*1.23;
      fore.rotation.y = s*(.18+.07*reach);
      fore.rotation.z = -s*(.11+.18*reach);
      legs[i].rotation.x = -s*stride*.31;
    }
    echo.visible = charge && !reduced && approach < .9;
    echo.position.set(.075*Math.sin(clock*4.5)-.052,0,.37);
    echo.material.opacity = run*(1-approach)*.22;
    u.clock.value = clock;
    u.unrest.value = reduced ? 0 : .35 + .65*run;
    const f = lighting.flashlight;
    u.power.value = f.isEnabled() ? f.spot.intensity / 17 : 0;
    u.beam.value.copy(f.spot.position);
    u.aim.value.subVectors(f.target.position, u.beam.value).normalize();
  }
  return {root,attach,update};
}
