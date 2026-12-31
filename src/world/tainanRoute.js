import * as THREE from 'three';

// Distances in metres. Each side has its own succession of settlements and fields.
// Fixed seeds keep scenery independent of the game's random events.
export const routeLength = 320;
function randomStream(seed) {
  return () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
}

// A single mipmapped atlas shared by all batches. Bake small details at load time.
function makeAtlas(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const rand = randomStream(675);
  const rect = (colour,x,y,w,h) => { ctx.fillStyle=colour; ctx.fillRect(x,y,w,h); };
  function tile(n, paint) {
    ctx.save();
    ctx.translate(256*(n%4),256*Math.floor(n/4));
    ctx.beginPath(); ctx.rect(0,0,256,256); ctx.clip();
    paint(); ctx.restore();
  }
  function weather(amount) {
    for(let i=0;i<amount;i++)
      rect(rand()<.5?'#39281614':'#fffed411',rand()*256,rand()*256,1+rand()*3,rand()*6);
  }
  function shade(colours) {
    const gradient=ctx.createLinearGradient(0,0,0,256);
    colours.forEach((c,i)=>gradient.addColorStop(i/(colours.length-1),c));
    rect(gradient,0,0,256,256);
  }
  tile(0,()=>rect('#fff',0,0,256,256));
  tile(1,()=>{ // weathered ceramic tiles and runoff below eaves
    shade(['#857b6c','#fffdf7','#fffcf8','#ddd7cc']);
    for(let y=0;y<256;y+=7)rect('#352c252b',0,y,256,1);
    for(let x=0;x<256;x+=13)rect('#4938251a',x,0,1,256);
    for(let i=0;i<100;i++)rect('#65564310',rand()*256,0,rand()*6,rand()**3*180);
    weather(1200);
  });
  tile(2,()=>{
    shade(['#917d6d','#fff','#e8e7e1','#cac2b7']);
    for(let i=0;i<256;i+=8){
      rect('#302a2466',i,0,2,256);rect('#ffffff88',i+2,0,2,256);
      rect('#79341433',i,256-rand()**3*100,3,100);
    }
    for(let y of [16,129,231])rect('#33333344',0,y,256,2);
    weather(800);
  });
  tile(3,()=>{ // recessed sliding aluminium windows
    rect('#251f1b',0,0,256,256);
    for(let i=0;i<4;i++) {
      let x=7+i*61;
      rect('#a09d92',x,8,61,242);
      rect(i===1?'#5c6760':'#34454c',x+4,13,53,231);
      rect('#17201f',x+4,16,53,46);rect('#78786a',x+4,65,53,5);
      rect('#b3ac9260',x+5,72,rand()*38,169);
      rect('#121e21b0',x+5,134,53,108);
    }
    shade(['#0a111baa','#19303110','#171a1a45']);
    weather(400);
  });
  tile(4,()=>{
    shade(['#443b35','#c6bfb1','#e6d7c6','#b4ada0']);
    for(let y=0;y<256;y+=6)rect('#271f1b99',0,y,256,2);
    rect('#4e4337',124,0,6,256);weather(900);
  });
  for(let k=5;k<=6;k++)tile(k,()=>{
    rect(k===5?'#c6c488':'#b5bd9a',0,0,256,256);
    for(let i=0;i<64;i++){
      const x=4*i;
      rect('#44431c48',x,0,1,256);
      for(let j=0;j<118;j++){
        rect(rand()>.46?'#f4e99c78':'#555b2880',x+rand()*3,rand()*256,1+rand(),2+rand()*4);
      }
    }
    for(let i=0;i<780;i++) rect('#28320c12',rand()*256,rand()*256,rand()*11,rand()*24);
    shade(['#39452765','#af873a22','#503d1e22','#39452777']);
  });
  tile(7,()=>{
    const g=ctx.createLinearGradient(0,0,256,0);
    ['#4c555c','#c9c7b7','#fffce6','#8c9497','#606464','#aaaba3'].forEach((c,i)=>g.addColorStop(i/5,c));
    rect(g,0,0,256,256);
    for(let y=14;y<256;y+=26){rect('#373c4199',0,y,256,4);rect('#ffffecbb',0,y+4,256,3);}
  });
  const branch=(x,y,u,v,width,col)=>{
    ctx.strokeStyle=col; ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  };
  tile(8,()=>{ // layered broadleaf canopy
    branch(131,256,122,71,8,'#453424');
    for(let k=0;k<34;k++){
      const t=rand()*6.28,d=Math.sqrt(rand());
      const x=128+92*d*Math.cos(t),y=112+79*d*Math.sin(t);
      branch(128,194,x,y,3,'#423925');
      for(let j=0;j<95;j++){
        const px=x+rand()*43-21,py=y+rand()*43-21;
        const value=13+rand()*23+(px-py)*.106;
        ctx.fillStyle='hsl(75,34%,'+value+'%)';
        ctx.beginPath();ctx.arc(px,py,1+rand()*4.7,0,Math.PI*2);ctx.fill();
      }
    }
  });
  tile(9,()=>{ // slender palms, with individually drooping leaflets
    branch(132,256,123,49,5,'#605039');
    branch(134,256,125,49,1,'#bca374');
    for(let j=0;j<16;j++){
      const a=6.28*j/16;
      const col=['#4a5426','#767833','#293417','#667125'][j%4];
      for(let k=1;k<49;k++){
        const t=k/48,x=123+105*Math.cos(a)*t,y=50+Math.sin(a)*43*t-17*Math.sin(t*3.14)+t*t*17;
        branch(x,y,x+4*Math.cos(a),y+2+rand()*14*(1-t*.6),2.8,col);
      }
    }
  });
  tile(10,()=>{
    for(let j=0;j<1450;j++){
      const x=rand()*256;
      branch(x,256,x+rand()*34-10,14+rand()*223,1+rand()*1.7,['#555627','#98913d','#3d4922','#ada14a'][j%4]);
    }
  });
  tile(11,()=>{rect('#c3bbae',0,0,256,256);weather(5400)});
  tile(12,()=>{
    rect('#e1decf',0,0,256,256);rect('#8c8a80',9,15,151,226);
    ctx.fillStyle='#363c39';ctx.beginPath();ctx.arc(84,126,69,0,Math.PI*2);ctx.fill();
    for(let i=0;i<148;i+=9)rect('#aaa99b',10+i,17,3,224);
    rect('#763229',177,34,56,21);
  });
  tile(13,()=>{
    rect('#d2c7a3',0,0,256,256);
    rect('#183d3e',3,7,250,242);
    ctx.fillStyle='#f7e1a5';ctx.textAlign='center';ctx.font='bold 58px sans-serif';
    ctx.scale(1,2.7);ctx.fillText('南興農機',128,66,227);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  return map;
}

// One indexed buffer per forty-metre section per side. Coordinates below use
// positive lateral distances; flip only the winding of the visible facade UVs.
function section(side, index, material, shadeMap) {
  // Projected late-afternoon shadows are baked once, only onto terrain UVs.
  // Repeat the paint across the route boundary so elongated shadows never stop at a seam.
  const ctx=shadeMap.getContext('2d');
  const left=side>0?256:0;
  function paint(draw) {
    for(const lap of [-1,0,1]) {
      ctx.save();
      ctx.beginPath();ctx.rect(left,0,256,2048);ctx.clip();
      ctx.translate(left,(index*40+20+lap*routeLength)*6.4);
      ctx.scale(4.5,6.4);
      draw();
      ctx.restore();
    }
  }
  function shadow(x,z,width,height) {
    paint(()=>{
      const end=x+side*height*1.56;
      ctx.fillStyle='#50504b';
      ctx.beginPath();
      ctx.moveTo(x,z-width/2);ctx.lineTo(x,z+width/2);
      ctx.lineTo(end,z+width/2-height*.47);ctx.lineTo(end,z-width/2-height*.47);
      ctx.closePath();ctx.fill();
    });
  }
  function leafShade(x,z,h,w) {
    paint(()=>{
      ctx.fillStyle='#313128bd';
      ctx.beginPath();ctx.ellipse(x,z,w*.74,w*.55,0,0,Math.PI*2);ctx.fill();
      ctx.fillRect(x,z-.11,h*side,.19);
      ctx.beginPath();
      ctx.ellipse(x+side*h*.86,z-h*.26,1.06*w,w*.55,-.32*side,0,Math.PI*2);
      ctx.fill();
    });
  }
  const rand=randomStream(537+index*113+side*19);
  const pick=arr=>arr[Math.floor(rand()*arr.length)];
  const xyz=[], uv=[], groundUV=[], rgb=[], faces=[];
  const tint=new THREE.Color();
  const sun=side>0 ? .98 : .43;
  const grade=-1.82;
  function quad(a,b,c,d,colour,id=0,gain=1) {
    const base=xyz.length/3;
    tint.set(colour).multiplyScalar(gain);
    const ground=Math.max(a[1],b[1],c[1],d[1])<grade+.24;
    for(const [x,y,z] of [a,b,c,d]){
      if(ground)groundUV.push((left+4.5*x)/512, (index*40+20+z)/routeLength);
      else groundUV.push(.001,.5);
      xyz.push(x*side,y,z);
      rgb.push(tint.r,tint.g,tint.b);
    }
    const u=(id%4)*.25+.003,v=1-Math.floor(id/4)*.25-.003;
    uv.push(u,v,u+.244,v,u+.244,v-.244,u,v-.244);
    faces.push(base,base+1,base+2,base,base+2,base+3);
  }
  function front(x,y,z,w,h,col,id=0,gain=1) {
    const a=z-side*w*.5,b=z+side*w*.5;
    quad([x,y+h,a],[x,y+h,b],[x,y,b],[x,y,a],col,id,gain);
  }
  function slab(x,y,z,d,w,col,id=0,gain=1) {
    quad([x+d,y,z-w/2],[x+d,y,z+w/2],[x,y,z+w/2],[x,y,z-w/2],col,id,gain);
  }
  function block(x,y,z,d,h,w,col,id=0,gain=1) {
    front(x,y,z,w,h,col,id,gain*sun);
    for(const s of [-1,1]){
      const a=z+s*w/2;
      quad([x,y+h,a],[x+d,y+h,a],[x+d,y,a],[x,y,a],col,id,gain*(s>0?.78:.42));
    }
    slab(x,y+h,z,d,w,col,0,gain*1.08);
  }
  function tank(x,y,z) {
    const r=.52;
    block(x-.42,y,z,.84,.22,.86,'#58524a');
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6,b=a+Math.PI/6;
      const x0=x+r*Math.cos(a),x1=x+r*Math.cos(b),z0=z+r*Math.sin(a),z1=z+r*Math.sin(b);
      quad([x0,y+1.55,z0],[x1,y+1.55,z1],[x1,y+.22,z1],[x0,y+.22,z0],
        '#e3ded5',7,.31+.95*Math.max(0,-side*Math.cos(a)+.24*Math.sin(a)));
    }
    block(x-.16,y+1.55,z,.32,.12,.34,'#b0aba2');
  }
  function home(x,z,levels) {
    const wall=pick(['#d8bc98','#e6dcc6','#b7b9ae','#d4ad89','#dccfb4']);
    const trim=pick(['#827464','#936353','#627971','#66747b']);
    const roof=grade+3*levels;
    shadow(x-.88,z,5.32,3*levels);
    block(x,grade,z,7.2,levels*3,5.2,wall,1);
    front(x-.023,grade,z,4.58,2.77,'#938877',4,sun*.74);
    for(let i=1;i<levels;i++){
      const y=grade+3*i;
      front(x-.03,y+.16,z,4.29,2.47,'#dad6c7',3,sun);
      block(x-1.03,y,z,1.05,.21,5.28,trim);
      block(x-.96,y+.2,z,.14,.48,5.12,wall,1);
      for(const s of [-1,1])block(x-.95,y+.2,z+s*2.4,1,2.8,.22,wall,1);
      front(x-.99,y+.99,z,5.1,.07,'#494136');
      for(let j=-6;j<=6;j++)front(x-1,y+.67,z+j*.38,.034,.33,'#574c3c');
      if(rand()<.72)front(x-1.02,y+.27,z+pick([-1.7,1.52]),.86,.59,'#eae7db',12,sun);
      for(const s of [-1,1]){
        const a=z+s*2.61;
        quad([x+2,y+2.45,a],[x+4.1,y+2.45,a],[x+4.1,y+.9,a],[x+2,y+.9,a],'#bdbab1',3);
      }
    }
    block(x-1.06,roof,z,8.4,.25,5.38,trim);
    block(x-.69,roof+.23,z,.18,.49,5.18,wall,1);
    block(x+1.88,roof+.25,z-.4,3,1.71,2.77,wall,1);
    tank(x+.66,roof+.26,z+1.06);
    if(rand()>.42)block(x+1.41,roof+1.96,z-.4,3.94,.17,3.42,trim,2);

  }
  function shed(x,z,w,sign) {
    const col=pick(['#92a5a2','#b8b5aa','#91a4aa','#b2b6a1']);
    const roof=pick(['#4c777c','#41766d','#995644','#677986']);
    shadow(x-.4,z,w,4.8);
    block(x,grade,z,6.8,3.8,w,col,2);
    front(x-.02,grade,z,w*.57,3.1,'#797c71',4,sun);
    front(x-.04,grade+2.35,z+w*.39,w*.14,.65,'#9caca7',3);
    for(const s of [-1,1]){
      const a=z+s*(w/2+.34);
      quad([x-.7,grade+4.83,z],[x+7.2,grade+4.83,z],[x+7.2,grade+3.86,a],[x-.7,grade+3.86,a],roof,2);
      quad([x,grade+4.76,z],[x,grade+3.78,a],[x,grade+3.77,a],[x,grade+3.77,z],col,2,sun);
      quad([x-.72,grade+4.92,z],[x-.72,grade+3.95,a],[x-.72,grade+3.76,a],[x-.72,grade+4.73,z],roof);
    }
    if(sign)front(x-.06,grade+3.14,z,4.8,1.0,'#fff8d7',13,.9);

  }

  // Embankment, paddies at different growth stages, irrigation canal and service lane.
  slab(5.25,grade-.09,0,51,40,'#655c36');
  slab(5.62,grade+.01,0,3.4,40,'#77753e',6);
  slab(9,grade,0,1.08,40,'#729190',11);
  for(const x of [8.87,10.05])block(x,grade,0,.16,.21,40,'#a99f82',11);
  const crops=['#e5c44f','#becb52','#c6b852','#a9bd50','#e6d670','#95b352'];
  for (const [x,d] of [[10.23,10.9],[25.6,13.9],[39.7,16.6]]) {
    for(let j=0;j<3;j++){
      const z=(j-1)*40/3;
      slab(x,grade,z,d,13.33,pick(crops),pick([5,6]),side>0?1.06:.80);
      block(x,grade,z+6.5,d,.12,.31,'#8c8440',6);
    }
  }
  slab(21.16,grade+.02,0,4.5,40,'#8e8880',11);
  slab(21.36,grade+.025,0,.09,40,'#c4bca1');
  slab(25.26,grade+.025,0,.09,40,'#c4bca1');
  slab(39.49,grade+.01,0,.24,40,'#585832');
  const kind=(index+(side>0?3:0))%8;
  if([0,3,6].includes(kind)){
    const x=kind===6?30:26.8;
    slab(x-1.12,grade+.035,0,9,35,'#aea597',11);
    const count=kind===3?2:4;
    const start=kind===3?-12:-9;
    for(let i=0;i<count;i++)home(x+rand()*.45,start+i*5.32,pick([2,2,3,3,4]));
    shed(x-.2,kind===3?3:13.6,9.6,true);
  } else if(kind===2||kind===5){
    slab(25.62,grade+.035,0,10,30,'#9e9684',11);
    shed(26.1,-6,11.5,false);shed(27.3,6,10.5,true);
  } else if(kind===7){
    home(35,10,2);shed(34,-3,8,false);
  }

  // Staggered tree lines and palms break up repeated field edges.
  for(let i=0;i<24;i++){
    const h=2+rand()*3.8;
    front(48+rand()*5,grade,rand()*40-20,h*1.45,h,'#bebba0',8,.87);
  }
  for(let i=0;i<7;i++){
    const h=3+rand()*6, x=kind%2?19.8:37;
    const base=x+rand(), z=-19+i*1.17;
    front(base,grade,z,h*.53,h,'#eaddbd',9,sun);
    leafShade(base,z,h,h*.17);
  }
  for(let i=0;i<6;i++){
    const h=1.1+rand()*2.9;
    const x=19+rand()*2,z=rand()*40-20;
    front(x,grade,z,h*1.28,h,'#bfb990',8,sun);
    leafShade(x,z,h,h*.53);
  }
  for(let j=0;j<11;j++)front(8.42+rand()*.19,grade,-18+j*3.7,4.1,.29+rand()*.53,'#b2af80',10,sun);

  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('uv1',new THREE.Float32BufferAttribute(groundUV,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(faces);
  geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,material);
  mesh.name='Tainan_'+(side<0?'west':'east')+'_'+index;
  return mesh;
}

export function makeRoute(renderer) {
  const root=new THREE.Group();
  root.name='TainanFieldsAndTown';
  const shadeMap=document.createElement('canvas');
  shadeMap.width=512;shadeMap.height=2048;
  const ctx=shadeMap.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,512,2048);
  const aoMap=new THREE.CanvasTexture(shadeMap);
  aoMap.channel=1;
  aoMap.flipY=false;
  aoMap.wrapT=THREE.RepeatWrapping;
  const material=new THREE.MeshBasicMaterial({
    aoMap,
    map:makeAtlas(renderer),vertexColors:true,alphaTest:.36,
    side:THREE.DoubleSide,toneMapped:false,fog:false
  });
  for(let i=0;i<8;i++){
    for(const side of [-1,1])root.add(section(side,i,material,shadeMap));
  }
  ctx.fillStyle='white';ctx.fillRect(0,0,6,2048);
  function place(distance,anchor) {
    for(let i=0;i<root.children.length;i++){
      const mesh=root.children[i];
      const offset=40*Math.floor(i/2)-16+distance-anchor;
      const dz=THREE.MathUtils.euclideanModulo(offset+routeLength/2,routeLength)-routeLength/2;
      mesh.position.z=anchor+dz;
      mesh.visible=Math.abs(dz)<116;
    }
  }
  return {root,place};
}
