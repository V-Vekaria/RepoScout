// RepoScout's original pixel landscape. Fixed canvas coordinates keep the artwork
// identical in an offline demo, at desktop scale and on small screens.
(function(){
'use strict';
const canvas=document.getElementById('landscape');
const c=canvas.getContext('2d');
let seed=17011;
function rand(){seed=(seed*16807)%2147483647;return seed/2147483647;}
function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function circle(x,y,r,col){
  for(let j=-r;j<=r;j++){const k=Math.round(Math.sqrt(r*r-j*j));rect(x-k,y+j,2*k+1,1,col);}
}
function path(a,b,col,thick=1){
  let d=Math.max(Math.abs(b[1]-a[1]),Math.abs(b[0]-a[0]));
  for(let i=0;i<=d;i++)rect(a[0]+(b[0]-a[0])*i/d,a[1]+(b[1]-a[1])*i/d,thick,thick,col);
}
function star(x,y,k,col){rect(x-k,y,2*k+1,1,col);rect(x,y-k,1,2*k+1,col);}
const W=480,H=284,ground='#081314';
const sky=c.createLinearGradient(0,0,0,180);
['#081314','#092327','#124748','#357774','#83b798','#ffb66d'].forEach((s,i)=>sky.addColorStop(i/5,s));
rect(0,0,W,H,sky);
const glow=c.createRadialGradient(280,123,8,280,123,122);
glow.addColorStop(0,'#ffb164b5');glow.addColorStop(1,'#edaf6800');
rect(0,0,W,H,glow);
for(let i=0;i<153;i++)rect(rand()*W,rand()*95,1,1,['#b1f6da','#68aba7','#397373'][i%3]);
for(const [x,y,k] of [[117,55,1],[192,79,2],[211,37,1],[323,40,2],[383,84,1],[415,28,1],[255,57,1],[296,23,1],[156,18,2]])star(x,y,k,'#d6ffe6');
for(let i=0;i<29;i++)rect(350+i,56-Math.round(i*.49),2,1,'rgba(187,255,222,'+(1-i/29)+')');
circle(278,111,33,'#ffae57');circle(278,110,32,'#ffd686');
for(let i=0;i<10;i++){const j=3+i*3;const k=Math.floor(Math.sqrt(33*33-j*j));rect(278-k,111+j,k*2,1+i/6,'#ffac62');}
for(let i=0;i<34;i++){
  const x=Math.floor(50+rand()*420),y=Math.floor(55+rand()*83);
  const color=y>105?'#ffc78c87':'#82bfa947';
  for(let j=0;j<4;j++)rect(x+rand()*22,y+rand()*4,rand()*32+3,rand()*1.6+.4,color);
}
// A ridge is a piecewise path, with clusters of broken light on the sun-facing side.
function ridge(pts,colors,base,rough=1){
  let offset=0;
  for(let x=0,s=0;x<W;x++){
    while(x>pts[s+1][0])s++;
    const [a,u]=pts[s],[b,v]=pts[s+1], f=(x-a)/(b-a);
    offset=offset*.73+(rand()-.5)*rough*3;
    const y=Math.floor(u+(v-u)*f+offset);
    const lit=(v>u)===(a<276);
    rect(x,y,1,Math.max(0,base-y),colors[0]);
    if(colors.length===1)continue;
    const near=v>u?f:1-f, snow=Math.max(0,1-near*1.9);
    const d=Math.max(0,Math.floor((lit?13:4)*snow+(lit?6:1)+rand()*4+offset*2));
    rect(x,y,1,d,lit?colors[2]:colors[1]);
    if (near<.5)rect(x,y,1,Math.max(0,d*.42+rand()*3-1),lit?colors[3]:colors[2]);
    if(rand()<.62){
      const len=1+Math.floor(rand()*(lit?23:12));
      const start=y+d+Math.round(rand()*6);
      path([x,start],[x+(v>u?1:-1)*Math.round(len*.67),start+len],colors[1],1);
    }
  }
}
ridge([[0,112],[102,123],[132,94],[160,118],[179,93],[232,126],[269,115],[300,135],[355,91],[390,110],[433,81],[480,120]],['#447d75','#5a9a8a','#87b79c','#fdd495'],188,.65);
ridge([[0,101],[90,147],[128,120],[141,127],[167,104],[178,110],[212,69],[232,95],[239,91],[272,126],[293,143],[318,132],[358,103],[383,117],[406,89],[480,139]],['#1b5355','#2a7270','#63ab91','#ffdb9b'],191,1.2);
ridge([[0,170],[117,161],[142,142],[151,149],[183,112],[193,124],[206,116],[220,134],[230,131],[257,151],[281,160],[329,128],[345,123],[361,106],[388,121],[425,102],[480,138]],['#154246','#1a5d59','#38947d','#96d299'],190,1);
// Summit marker
rect(212,52,1,19,'#112e33');rect(213,53,1,16,'#8dd7ae');
for(let i=0;i<15;i++)rect(213+i,53+Math.round(i/4),1,Math.max(1,8-Math.floor(i/2)),i<9?'#ff9753':'#fa673d');
function pine(x,y,h,col,light){
  rect(x,y-h,Math.max(1,h*.04),h,col);
  for(let i=2;i<h*.91;i++){
    const w=Math.floor((i*.23+.45)*(1-((i/Math.max(3,Math.floor(h/7)))%1)*.6)+rand()*1.5);
    rect(x-w,y-h+i,2*w+1,1,col);
    if(light && i%3!==0)rect(x-w,y-h+i,Math.max(1,w*.3),1,light);
  }
}
function forest(points,color,size,base){
  for(let x=0,s=0;x<W;x++){
    while(x>points[s+1][0])s++;
    const p=points[s],q=points[s+1], y=p[1]+(q[1]-p[1])*(x-p[0])/(q[0]-p[0]);
    rect(x,y,1,base-y,color);
    if(rand()>.42)pine(x,Math.round(y+2),Math.round(2+rand()*size),color);
  }
}
forest([[0,151],[151,131],[208,152],[258,166],[305,164],[339,145],[408,129],[480,146]],'#113a3c',6,190);
forest([[0,152],[129,142],[188,166],[229,170],[250,177],[315,164],[355,154],[480,132]],'#0e3032',9,191);
const lake=c.createLinearGradient(0,175,0,231);
lake.addColorStop(0,'#65bfa2');lake.addColorStop(1,'#145757');
rect(120,175,285,62,lake);
for(let i=0;i<675;i++){
  const y=rand()*58, x=115+rand()*285;
  rect(x,175+y,1+rand()*13,1,Math.abs(x-265)<7+y*.6 && rand()>.25 ? '#ffcc7d' : ['#12605b','#318778','#8ad9ab'][i%3]);
}
forest([[0,179],[80,164],[145,160],[179,172],[205,177],[230,187],[172+100,222],[300,231],[341,183],[368,154],[480,128]],'#0c282c',0,237);
for(let j=0;j<55;j++){
  const mid = 259+Math.sin(j/9)*18+j*.5;
  const span = Math.max(6,89-1.45*j);
  rect(mid-span,181+j,span*2,1,j<23?'#347f73':'#1f625f');
  for(let k=0;k<10;k++){
    const x=mid+rand()*span*2-span;
    rect(x,j+181,1+rand()*8,1,Math.abs(x-269)<10+j*.39&&rand()>.37?'#ffd78e':(rand()>.5?'#5bb198':'#123e42'));
  }
}
forest([[0,176],[135,171],[209,202],[247,220],[273,242],[324,212],[390,172],[480,167]],'#0a2225',13,H);
for(let i=0;i<36;i++){
  const x=92+rand()*126;pine(Math.round(x),Math.round(210+(x-178)*.4),Math.floor(rand()*48+20),'#091d1f','#16433c');
}
forest([[0,171],[155,211],[241,248],[315,255],[355,246],[480,186]],'#07191b',28,H);
// Foreground overlook and the scout.
const rock='#09191b';
for(let y=187;y<H;y++){
  const x=Math.round(308+Math.max(0,y-199)*.73+Math.sin(y/5)*5+(rand()-.5)*3);
  rect(x,y,W-x,1,rock);
  if(y<235)rect(x,y,6+rand()*6,1,'#143832');
}
for(let x=302;x<480;x++){
  const y=184+Math.sin(x/9)*2+rand()*2;
  rect(x,y,1,7,rock);rect(x,y,1,rand()*4+1,'#22604b');
  if(rand()>.35)rect(x,y-1,2,rand()*2,'#93bc69');
  if(rand()>.78)rect(x,y-4,1,4,'#567e42');
}
for(const [x,y,h] of [[465,178,129],[434,189,79],[451,181,98],[418,195,58],[397,194,36],[479,193,99],[123,221,80],[164,229,68],[188,236,49]])pine(x,y,h,'#07191b','#154139');
const sprite=[
'       yyyy        ',
'     yyooooor      ',
'    yyooooooor     ',
'   yoooorrrrro     ',
'  yyyyyyyooooor    ',
'  nnnnnnnnnnnnn    ',
'    ssnssssnnn     ',
'    ssnnssnnnn     ',
'     snssnnnnn     ',
'      orrrrrroorr  ',
'     yoooooorr  rro',
'    yooorrrrrnnn   ',
'   yoornnnttttttn  ',
'   yoornntggggggn  ',
'   orronntggggggn  ',
'   orronnttnnnntn  ',
'   orrnnntgggggtn  ',
'   snnoontttttttn  ',
'    noorrnnnnnnn   ',
'    nnnnnnnnnnn    ',
'    nnttnnnntnn    ',
'   nnttnn nntnn    ',
'   nntnn  nntnn    ',
'   nnnnn  nnnnn    ',
'  nnnnnn  nnnnnn   '];
const pal={y:'#ffdb8c',o:'#ff9447',r:'#c8492e',s:'#d8905a',n:'#08171c',t:'#276354',g:'#4b9980'};
sprite.forEach((row,y)=>[...row].forEach((v,x)=>{if(pal[v])rect(324+x,161+y,1,1,pal[v]);}));
for(let i=0;i<22;i++){
  const x=350+rand()*121,y=198+rand()*44;
  rect(x,y,1,1,'#88eeaa');
}
const shade=c.createLinearGradient(0,0,190,0);
shade.addColorStop(0,ground);shade.addColorStop(.38,'#081314c9');shade.addColorStop(1,'#08131400');rect(0,0,W,H,shade);
const base=c.createLinearGradient(0,213,0,H);
base.addColorStop(0,'#08131400');base.addColorStop(.95,ground);rect(0,210,W,H,base);
})();
