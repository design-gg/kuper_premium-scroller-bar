document.addEventListener("DOMContentLoaded",()=>{
'use strict';

// Set the landing URL here when the advertiser supplies it.
const CLICK_URL = ''; // Set the approved landing URL here, or use ?clickTag=...
const $ = id => document.getElementById(id);
const banner = $('banner'), driver = $('driver'), first = $('first'), brand = document.querySelector('.brand'), content = $('content');
const second = $('second'), secondLine1 = $('second-line1'), secondLine2 = $('second-line2'), bag = $('bag'), cta = $('cta');
const disk = $('disk'), canvas = $('groceries'), ctx = canvas.getContext('2d');
const gsap = window.gsap || null;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - t, 2);
const progress = (t, start, end) => clamp((t - start) / (end - start), 0, 1);
const elastic = t => t === 0 || t === 1 ? t : Math.pow(2, -10*t)*Math.sin((10*t-.75)*2*Math.PI/3)+1;
let mode = 'auto', mobile = false, timeline = null;
let target = 0, position = 0, wheelAngle = 0, lastImpulse = -Infinity;
// Automatic opening: stop only when the entire logo is behind the courier.
const LOGO_INTRO_DURATION = .85;
let logoIntroAge = 0, logoIntroDone = false;
// First scene: reveal, stop, CTA delay, two pulses, then exit.
const ARRIVE = 2.6;
const BUTTON_START = ARRIVE + 240/245; // about two 120px wheel gestures
const BUTTON_END = BUTTON_START + .45;
const DEPART = BUTTON_END + 1.25;
const EXIT_END = DEPART + 1.65;
const END = EXIT_END;
const state = { entry: 0, exit: 0, button: 0 };
let basketAge = -1, basketMotion = { y: 0 }, basketTimeline = null;
const BAG_DURATION = .88;
const easeOut = t => 1 - (1-t)*(1-t);
const easeIn = t => t*t;
function buildTimeline() {
  if (!gsap) return;
  if (timeline) timeline.kill();
  Object.assign(state,{entry:0,exit:0,button:0});
  timeline = gsap.timeline({paused:true, defaults:{ease:'none'}});
  timeline.to(state, {entry:1,duration:ARRIVE,ease:'power1.out'}, 0);
  timeline.to(state, {button:1,duration:BUTTON_END-BUTTON_START,ease:'power1.out'}, BUTTON_START);
  timeline.to(state, {exit:1,duration:EXIT_END-DEPART,ease:'power1.in'}, DEPART);
}
function fallback(t) {
  state.entry = easeOut(progress(t,0,ARRIVE));
  state.button = easeOut(progress(t,BUTTON_START,BUTTON_END));
  state.exit = easeIn(progress(t,DEPART,EXIT_END));
}
// Fixed-size basket: a ballistic-style rise, fall and two small settling rebounds.
// The actual starting distance and overshoot depend on the current layout.
function basketKeys() {
  return [
    [0, 122 - bag.offsetTop], [.34, mobile ? -12 : -20], [.56, 0],
    [.69, -5], [.80, 0], [.84, -1.5], [BAG_DURATION, 0]
  ];
}
function buildBasketTimeline() {
  if (basketTimeline) basketTimeline.kill();
  const keys = basketKeys(); basketMotion.y = keys[0][1];
  if (!gsap) return;
  basketTimeline = gsap.timeline({paused:true});
  for(let i=1;i<keys.length;i++) {
    const [t,y]=keys[i];
    basketTimeline.to(basketMotion,{y,duration:t-keys[i-1][0],ease:i%2?'power1.out':'power1.in'},keys[i-1][0]);
  }
}
function basketY(age) {
  if (basketTimeline) { basketTimeline.time(clamp(age,0,BAG_DURATION),false); return basketMotion.y; }
  const keys=basketKeys();
  for(let i=1;i<keys.length;i++) if(age<=keys[i][0]) {
    const t=progress(age,keys[i-1][0],keys[i][0]);
    return lerp(keys[i-1][1],keys[i][1],i%2?easeOut(t):easeIn(t));
  }
  return 0;
}

// Groceries: original v4 layered assets, with the new bunch replacing one leaf.
const itemData = [
  ['lettuce_bunch',160,175,92,-6,.48,-5,92,1.30,.14],
  ['bread',143,190,76,-13,.92,-8,35,1.05,.55],
  ['milk',198,174,56,-7,.62,-3,42,1.12,.25],
  ['oil',262,174,55,7,.60,5,52,1.10,.22],
  ['pepper',242,192,57,8,.86,6,60,1.06,.36],
  ['cheese',181,209,59,-10,.80,-7,70,1.08,.40],
  ['jam',279,216,49,5,.58,4,82,1.12,.18],
  ['cucumber',301,203,56,20,.70,7,72,1.10,.30],
  ['tomato',214,218,55,0,.74,2,76,1.08,.30],
  ['lettuce2',308,181,42,12,.48,8,108,1.42,.12]
];
const items = itemData.map(([name,x,y,w,angle,launch,drift,delay,gravity,spin]) => ({name,x:420-x,y,w,angle:-angle,launch,drift:-drift,delay,gravity,spin,h:0,v:0,dx:0,rot:0,pending:0,due:0}));
const images = {};
let ready = false, cycleActive = false, bagH=0, bagV=0, bagAngle=0, bagSpin=0, landedAt=-Infinity, basketPopDone = false;
const MAX_BAG_HEIGHT=24, MAX_ITEM_HEIGHT=48, LANDING_PAUSE=55;
// Independent damped spring for the yellow label. The first line stays still.
let labelY = 0, labelV = 0, labelAngle = 0, labelSpin = 0, labelKickCount = 0;
function kickLabel(strength) {
  labelKickCount++;
  labelV = - (49 + 46 * strength);
  labelSpin = (labelKickCount % 2 ? 1 : -1) * (32 + 25 * strength);
}
function stepLabel(dt) {
  labelV += (-155 * labelY - 17 * labelV) * dt;
  labelY += labelV * dt;
  labelSpin += (-132 * labelAngle - 16 * labelSpin) * dt;
  labelAngle += labelSpin * dt;
  if (Math.abs(labelY)<.015 && Math.abs(labelV)<.15) labelY=labelV=0;
  if (Math.abs(labelAngle)<.015 && Math.abs(labelSpin)<.15) labelAngle=labelSpin=0;
}
const load = name => new Promise((resolve,reject) => {
  const img=new Image(); img.onload=()=>{images[name]=img;resolve();}; img.onerror=reject; img.src=`assets/${name}.png`;
});
Promise.all(['bag','front',...items.map(i=>i.name)].map(load)).then(()=>{ready=true;drawBag();}).catch(()=>{if($('engine')) $('engine').textContent='Ошибка загрузки графики'; console.error('Не удалось загрузить графику баннера');});

// A jump is indivisible: no additional acceleration in flight.
function kick(strength, now, moveBag = true) {
  if (!ready || cycleActive || now-landedAt<LANDING_PAUSE) return;
  cycleActive=true;
  const s=clamp(strength,.18,1);
  if(moveBag){bagV=108+104*s; bagSpin=-30*s;}
  kickLabel(s);
  items.forEach(i=>{i.pending=(130+178*s)*i.launch;i.due=now+i.delay;});
}
function resetBag() {
  cycleActive=false; bagH=bagV=bagAngle=bagSpin=0; landedAt=-Infinity; basketPopDone = false;
  labelY=labelV=labelAngle=labelSpin=labelKickCount=0;
  items.forEach(i=>{i.h=i.v=i.dx=i.rot=i.pending=i.due=0;});
}
function stepBag(dt,now) {
  if (!cycleActive) return;
  if (bagH>0 || bagV>0) {
    bagV-=1050*dt; bagH+=bagV*dt;
    if(bagH>MAX_BAG_HEIGHT){bagH=MAX_BAG_HEIGHT;bagV=Math.min(bagV,0);}
    if(bagH<=0){bagH=0;bagV=bagV<-65?-bagV*.17:0;}
  }
  bagSpin+=(-72*bagAngle-12*bagSpin)*dt; bagAngle+=bagSpin*dt;
  for (const i of items) {
    if(i.pending && now>=i.due){i.v=i.pending;i.pending=0;}
    if(i.h>0 || i.v>0){
      i.v-=850*i.gravity*dt; i.h+=i.v*dt;
      if(i.h>MAX_ITEM_HEIGHT){i.h=MAX_ITEM_HEIGHT;i.v=Math.min(i.v,0);}
      if(i.h<=0){i.h=0;i.v=i.v<-90?-i.v*.12:0;}
    }
    const p=clamp(i.h/58,0,1.1), s=1-Math.exp(-13*dt);
    i.dx+=(i.drift*p-i.dx)*s; i.rot+=(i.drift*i.spin*p-i.rot)*s;
  }
  if(items.every(i=>!i.pending && !i.h && !i.v && Math.abs(i.dx)<.2 && Math.abs(i.rot)<.2) && !bagH && !bagV && Math.abs(bagAngle)<.2 && Math.abs(bagSpin)<2){
    items.forEach(i=>{i.dx=i.rot=0;});bagAngle=bagSpin=0;cycleActive=false;landedAt=now;
  }
}
function drawBag(){
  if(!ready)return;
  ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,420,370);
  ctx.save();ctx.translate(210,350-bagH);ctx.rotate(bagAngle*Math.PI/180);ctx.translate(-210,-350);
  ctx.drawImage(images.bag,80,102,260,268.4);
  for(const i of items){
    const h=i.w*images[i.name].height/images[i.name].width;
    ctx.save();ctx.translate(i.x+i.dx,i.y-i.h);ctx.rotate((i.angle+i.rot)*Math.PI/180);ctx.drawImage(images[i.name],-i.w/2,-h/2,i.w,h);ctx.restore();
  }
  ctx.drawImage(images.front,80,102,260,268.4);ctx.restore();
}

function layout(){
  mobile = mode==='mobile' || (mode==='auto' && innerWidth<820);
  document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===(mobile?'mobile':'desktop')));
  banner.classList.toggle('mobile',mobile);
}
// Swept silhouette: trace the leading edge of the actual transparent rider sprite.
// Every horizontal scanline remembers the furthest point swept by the courier.
const riderContour = [-1, -1, -1, 99, 103, 105, 107, 109, 110, 111, 112, 113, 114, 114, 115, 115, 116, 116, 116, 117, 117, 117, 117, 118, 117, 117, 116, 115, 115, 115, 114, 114, 114, 114, 114, 114, 114, 114, 114, 114, 113, 113, 113, 113, 112, 112, 111, 111, 110, 110, 110, 109, 109, 108, 108, 108, 107, 106, 104, 105, 105, 106, 105, 106, 107, 108, 108, 109, 110, 111, 111, 112, 158, 160, 161, 161, 161, 161, 161, 161, 160, 160, 159, 159, 157, 154, 153, 152, 151, 150, 149, 149, 148, 148, 148, 148, 149, 156, 157, 158, 158, 159, 159, 159, 159, 159, 159, 164, 165, 165, 150, 140, 139, 144, 146, 147, 149, 149, 150, 151, 152, 152, 153, 153, 154, 155, 155, 156, 156, 157, 157, 158, 159, 159, 160, 160, 161, 161, 162, 162, 163, 163, 164, 164, 165, 165, 166, 166, 167, 167, 167, 168, 168, 169, 169, 169, 170, 170, 170, 170, 171, 171, 171, 171, 171, 171, 171, 171, 171, 170, 170, 170, 169, 169, 168, 173, 176, 178, 180, 182, 183, 185, 186, 186, 182, 183, 184, 185, 186, 187, 188, 188, 189, 189, 190, 191, 191, 192, 192, 192, 193, 193, 193, 193, 194, 194, 194, 194, 194, 194, 194, 194, 194, 194, 194, 194, 194, 194, 193, 193, 193, 193, 192, 192, 192, 191, 191, 190, 190, 189, 188, 188, 187, 186, 185, 183, 182, 180, 177, 172, -1, -1, -1, -1, -1, -1, -1, -1];
// The leading alpha contour sweeps through every artwork layer.
// Empty scanlines borrow the closest opaque row so there are no unrevealed stripes.
function contourAt(row) {
  const r=clamp(Math.round(row),0,riderContour.length-1);
  for(let d=0;d<riderContour.length;d++) {
    if(r-d>=0 && riderContour[r-d]>=0) return riderContour[r-d];
    if(r+d<riderContour.length && riderContour[r+d]>=0) return riderContour[r+d];
  }
  return 0;
}
function silhouetteReveal(el,x,y,scale,complete) {
  const w=el.offsetWidth,h=el.offsetHeight;
  if(!w||!h)return;
  if(complete){el.style.clipPath='none';return;}
  const pts=[];
  for(let row=0;row<=h;row++) {
    const edge=clamp(x+contourAt((el.offsetTop+row-y)/scale)*scale-el.offsetLeft,0,w);
    pts.push(`${edge.toFixed(2)}px ${row}px`);
  }
  el.style.clipPath=`polygon(0px 0px,${pts.join(',')},0px ${h}px)`;
}
function logoIntroEnd(){
  const scale = mobile ? 160/196 : 192/196;
  const startX = -196*scale-2, stopX = mobile ? 158 : 435;
  const logoRight = brand.offsetLeft + brand.offsetWidth;
  const fraction = clamp((logoRight-startX)/(stopX-startX),0,1);
  // Inverse of power1.out, the existing entry easing.
  return ARRIVE*(1-Math.sqrt(1-fraction));
}
function render(){
  if(timeline) timeline.time(position,false); else fallback(position);
  const scale = mobile ? 160/196 : 192/196;
  const y = mobile ? -2 : 0;
  const startX = -196*scale-2;
  const stopX = mobile ? 158 : 435;
  const endX = content.offsetWidth+2;
  const x = lerp(lerp(startX,stopX,state.entry),endX,state.exit);
  const complete = state.exit>=1;
  driver.style.transform=`translate3d(${x}px,${y}px,0) scale(${scale})`;
  driver.style.opacity=complete||state.entry===0?0:1;
  silhouetteReveal(brand,x,y,scale,state.entry>=1);
  // Hold TX1 during the automatic logo-only introduction. Afterward the
  // original silhouette reveal resumes, smoothly starting at its left edge.
  const introEnd = logoIntroEnd();
  const textProgress = progress(position,introEnd,ARRIVE);
  const normalMaskX = x-(mobile?35:0);
  let maxContour = 0;
  for(let row=0;row<=first.offsetHeight;row++) {
    maxContour=Math.max(maxContour,contourAt((first.offsetTop+row-y)/scale));
  }
  const hiddenMaskX = first.offsetLeft-maxContour*scale-1;
  const introX = brand.offsetLeft+brand.offsetWidth-(mobile?35:0);
  const maskDelay = Math.max(0,introX-hiddenMaskX)*(1-textProgress);
  if(position<=introEnd) first.style.clipPath='inset(0 100% 0 0)';
  else silhouetteReveal(first,normalMaskX-maskDelay,y,scale,state.entry>=1);
  // CTA appears only after the pause; it remains behind the courier.
  cta.style.clipPath='none';
  const pulse=progress(position,BUTTON_END,DEPART);
  const pulseScale=1+.10*Math.pow(Math.sin(2*Math.PI*pulse),2);
  const intro=basketAge>=0?basketAge:0;
  const secondProgress=easeOut(progress(intro,.08,.42));
  brand.style.opacity=1;
  first.style.opacity=1-secondProgress;
  cta.style.opacity=state.button; cta.style.transform=`scale(${(.85+.15*state.button)*pulseScale})`;
  bag.style.opacity=basketAge>=0?1:0;
  bag.style.transform=`translate3d(0,${basketAge>=0?basketY(intro):basketKeys()[0][1]}px,0)`;
  second.style.opacity=secondProgress;
  secondLine2.style.transform=`translateY(${labelY.toFixed(3)}px) rotate(${labelAngle.toFixed(3)}deg)`;
  disk.style.transform=`rotate(${wheelAngle}deg)`;
  drawBag();
}
let inputStrength=0, prev=0;
function input(distance){
  if(!logoIntroDone || !Number.isFinite(distance)||distance<.5)return;
  const d=Math.min(distance,125);
  lastImpulse=performance.now(); inputStrength=clamp(distance/100,.18,1);
  target=Math.min(END,target+d/245);
}
function frame(now){
  const dt=prev?Math.min((now-prev)/1000,.04):1/60;prev=now;
  const before=position;
  if(!logoIntroDone){
    logoIntroAge=Math.min(LOGO_INTRO_DURATION,logoIntroAge+dt);
    position=target=logoIntroEnd()*easeOut(logoIntroAge/LOGO_INTRO_DURATION);
    if(logoIntroAge>=LOGO_INTRO_DURATION)logoIntroDone=true;
  } else {
    position+=Math.min((target-position)*(1-Math.exp(-10*dt)),dt*3.6);
    if(target-position<.001)position=target;
  }
  // Wheel rotates only during the two travel intervals.
  const travel = Math.max(0,Math.min(position,ARRIVE)-Math.min(before,ARRIVE)) + Math.max(0,Math.min(position,EXIT_END)-Math.max(before,DEPART));
  wheelAngle+=travel*570;
  if(position>=EXIT_END && basketAge<0 && ready) {
    basketAge=0; buildBasketTimeline();
  }
  if(basketAge>=0) {
    basketAge+=dt;
    // Groceries join the initial jump as the bag reaches the top.
    if(!basketPopDone && basketAge>=.26 && ready){basketPopDone=true;kick(.74,now,false);}
    if(basketAge>=BAG_DURATION && now-lastImpulse<170)kick(inputStrength,now);
  }
  stepBag(dt,now);stepLabel(dt);render();requestAnimationFrame(frame);
}
let lastDirect=-Infinity,lastScroll=scrollY,lastTouch=null;
let scrollArmed=false;
addEventListener('wheel',e=>{scrollArmed=true;lastDirect=performance.now();input(Math.abs(e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1));},{passive:true});
addEventListener('touchstart',e=>{scrollArmed=true;lastTouch=e.touches[0]?.clientY??null;},{passive:true});
addEventListener('touchmove',e=>{const y=e.touches[0]?.clientY;if(y==null||lastTouch==null)return;lastDirect=performance.now();input(Math.abs(y-lastTouch)*1.9);lastTouch=y;},{passive:true});
addEventListener('touchend',()=>{lastTouch=null;},{passive:true});
addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(e.key))scrollArmed=true;});
addEventListener('pointerdown',e=>{if(e.clientX>=document.documentElement.clientWidth)scrollArmed=true;});
addEventListener('scroll',()=>{const d=Math.abs(scrollY-lastScroll);lastScroll=scrollY;if(scrollArmed&&performance.now()-lastDirect>125)input(d);},{passive:true});
addEventListener('resize',()=>{layout();if(basketAge>=0)buildBasketTimeline();render();});
function reset(){
  position=target=wheelAngle=0;lastImpulse=-Infinity;lastDirect=-Infinity;
  logoIntroAge=0;logoIntroDone=false;
  basketAge=-1;scrollArmed=false;lastTouch=null;resetBag();
  if(basketTimeline){basketTimeline.kill();basketTimeline=null;}
  if($('demo')) window.scrollTo(0,0);
  lastScroll=scrollY;render();
}
addEventListener('pageshow',e=>{if(e.persisted)reset();});
if($('reset')) $('reset').onclick=reset;
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;layout();reset();});
// Landing URL supplied by the hosting platform or the banner configuration.
const params=new URLSearchParams(location.search);
if(['mobile','desktop'].includes(params.get('mode')))mode=params.get('mode');
function openLanding(){
  const raw=window.clickTag || params.get('clickTag') || params.get('clickTAG') || CLICK_URL;
  if(raw){try{const url=new URL(raw,location.href);if(['https:','http:'].includes(url.protocol)){window.open(url.href,'_blank','noopener');return;}}catch(e){}}
  if(parent!==window) parent.postMessage({type:'kuper:click'},'*');
}
banner.addEventListener('click',openLanding);
banner.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openLanding();}});
// Cross-origin iframe integration: publisher forwards the page scroll delta.
addEventListener('message',e=>{
  if(parent===window || e.source!==parent || !e.data || e.data.type!=='kuper:scroll')return;
  if(typeof e.data.delta==='number' && Number.isFinite(e.data.delta))input(Math.abs(e.data.delta));
});
layout();buildTimeline();reset();requestAnimationFrame(frame);


});
