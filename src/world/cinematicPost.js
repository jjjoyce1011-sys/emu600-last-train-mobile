import * as THREE from 'three';

// Scene-linear fog uses Three's built-in depth response, so near clues stay crisp.
// Grade and halation operate on the resolved, already ACES-mapped sRGB framebuffer.
// This preserves MSAA edges, the custom sky shader and the existing flashlight exposure.
function profile(near, far, haze, warmth, saturation, lift, vignette, bloom, threshold) {
  return {
    fog: new THREE.Fog(haze, near, far),
    grade: new THREE.Vector3(warmth, saturation, lift),
    vignette, bloom, threshold
  };
}

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const highlights = `
  varying vec2 vUv;
  uniform sampler2D image;
  uniform vec2 pixel;
  uniform float threshold;
  vec3 extract(vec2 offset) {
    vec3 c = texture2D(image,vUv+offset*pixel).rgb;
    float luma = dot(c,vec3(.2126,.7152,.0722));
    float peak = max(max(c.r,c.g),c.b);
    float energy = mix(luma,peak,.28);
    return c*c*smoothstep(threshold,threshold+.23,energy);
  }
  void main() {
    vec3 sum = extract(vec2(-1.,-1.))+extract(vec2(1.,-1.))
             + extract(vec2(-1.,1.))+extract(vec2(1.,1.));
    gl_FragColor = vec4(sum*.25,1.);
  }
`;

// Paired taps use bilinear interpolation on a quarter-resolution bright pass.
const blur = `
  varying vec2 vUv;
  uniform sampler2D image;
  uniform vec2 axis;
  void main() {
    vec3 a = texture2D(image,vUv).rgb * .19648;
    a += .29691 * (texture2D(image,vUv+axis*1.412).rgb + texture2D(image,vUv-axis*1.412).rgb);
    a += .09447 * (texture2D(image,vUv+axis*3.294).rgb + texture2D(image,vUv-axis*3.294).rgb);
    a += .01038 * (texture2D(image,vUv+axis*5.176).rgb + texture2D(image,vUv-axis*5.176).rgb);
    gl_FragColor = vec4(a,1.);
  }
`;

const finish = `
  varying vec2 vUv;
  uniform sampler2D image, glow;
  uniform vec3 grade, horizon;
  uniform float bloom, vignette, mist;
  void main() {
    vec3 src = texture2D(image,vUv).rgb;
    float lum = dot(src,vec3(.2126,.7152,.0722));
    float mid = 4. * lum * (1.-lum);
    float dark = 1. - smoothstep(.04,.53,lum);
    // Keep blacks anchored while opening low-contrast details around the torch.
    vec3 c = mix(vec3(lum),src,grade.y);
    c += mid * (lum-.43) * .072;
    c += (vec3(.55,.87,1.) * grade.z) * dark * smoothstep(0.,.095,lum);
    c += vec3(.052,.013,-.043) * grade.x * mid;
    c += vec3(-.016,.003,.021) * dark * smoothstep(.01,.22,lum);
    vec2 d = vUv*2.-1.;
    // The station skyline uses non-fogged cutouts. Keep its depth fog close
    // to the sky's black point and feather a cool haze across the horizon.
    if (mist>0.) {
      float elevation = dot(horizon,vec3(d,1.));
      float band = 1. - smoothstep(.0,.36,abs(elevation+.045));
      c += vec3(.030,.056,.063)*band*(1.-smoothstep(.0,.43,lum)) * mist;
    }
    float edge = smoothstep(.28,1.95,dot(d,d));
    c *= 1. - edge*vignette*smoothstep(.03,.42,lum);
    if(bloom>0.) {
      vec3 halo = texture2D(glow,vUv).rgb;
      // Screen blend confines most of the effect to the edges of bright objects.
      c += (1.-clamp(c,0.,1.)) * halo * bloom;
    }
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }
`;

export function createCinematicPost(renderer) {
  const looks = {
    day_c: profile(6, 60, 0xc4ab88, .74, 1.04, .010, .16, .34, .65),
    night_n1: profile(3, 31, 0x476172, -.57, .93, .023, .18, .44, .57),
    night_n2: profile(3, 29, 0x293b45, -.30, .97, .019, .10, .22, .64),
    night_n2_red: profile(4, 30, 0x492025, -.12, .94, .021, .09, .24, .51),
    night_n3: profile(5, 36, 0x69828c, -.48, .91, .014, .13, .27, .73),
    night_wangyun_station: profile(4.5, 41, 0x080e0f, -.28, .96, .025, .10, .58, .42)
  };
  const size = new THREE.Vector2();
  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const scene = new THREE.Scene();
  function pass(fragmentShader, uniforms) {
    return new THREE.ShaderMaterial({
      vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false
    });
  }
  const pixel = new THREE.Vector2(), axis = new THREE.Vector2();
  const bright = pass(highlights,{image:{value:null},pixel:{value:pixel},threshold:{value:0}});
  const smooth = pass(blur,{image:{value:null},axis:{value:axis}});
  const final = pass(finish,{
    image:{value:null},glow:{value:null},grade:{value:null},bloom:{value:0},vignette:{value:0},mist:{value:0},horizon:{value:new THREE.Vector3()}
  });
  const screen = new THREE.Mesh(triangle,final);
  screen.frustumCulled=false;
  scene.add(screen);
  const target = () => new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false});
  const ping = target(), pong = target();
  let frame = null;
  function resize(quality) {
    renderer.getDrawingBufferSize(size);
    if (!frame || frame.image.width!==size.x || frame.image.height!==size.y) {
      frame?.dispose();
      frame = new THREE.FramebufferTexture(size.x,size.y);
      frame.magFilter = frame.minFilter = THREE.LinearFilter;
      frame.needsUpdate = true;
      bright.uniforms.image.value = final.uniforms.image.value = frame;
    }
    const scale = quality==='high' ? 4 : 6;
    const w = quality==='low' ? 1 : Math.max(1,Math.ceil(size.x/scale));
    const h = quality==='low' ? 1 : Math.max(1,Math.ceil(size.y/scale));
    ping.setSize(w,h);
    pong.setSize(w,h);
    pixel.set(.25/w,.25/h);
  }
  function draw(material, output) {
    screen.material = material;
    renderer.setRenderTarget(output);
    renderer.render(scene,camera);
  }

  // Mobile / Tablet Edition: bypass full-screen copyFramebufferToTexture & bloom RenderTargets
  // to prevent iOS Safari/Chrome WebKit VRAM OOM crashes and fill-rate stalls, while preserving
  // each carriage's authentic scene-linear atmospheric fog (`look.fog`).
  function render(world, view, state) {
    const look = looks[state];
    const { width, height } = renderer.domElement;
    if (!look || !width || !height) {
      renderer.render(world, view);
      return;
    }
    const fog = world.fog;
    try {
      world.fog = look.fog;
      renderer.render(world, view);
    } finally {
      world.fog = fog;
    }
  }
  return { render };
}
