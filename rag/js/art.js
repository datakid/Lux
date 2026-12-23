const Art=(()=>{
  const TAU=Math.PI*2,f=n=>n.toFixed(1);
  const cache=new Map();
  const svg=(box,body,cls)=>'<svg class="art'+(cls?' '+cls:'')+'" viewBox="'+box+'" aria-hidden="true" focusable="false">'+body+'</svg>';

  function wave(cx,cy,R,a,n,b,m,steps){
    let d='';
    for(let i=0;i<steps;i++){
      const th=i/steps*TAU,r=R+a*Math.cos(n*th)+b*Math.cos(m*th);
      d+=(i?'L':'M')+f(cx+r*Math.cos(th))+' '+f(cy+r*Math.sin(th));
    }
    return d+'Z';
  }
  function rosette(key,bands){
    if(cache.has(key))return cache.get(key);
    const body=bands.map(([R,a,n,copies,b,m],i)=>{
      const id='ro-'+key+'-'+i,turn=360/n/copies;
      let g='<g class="ro ro-'+i+'"><path id="'+id+'" d="'+wave(100,100,R,a,n,b||0,m||1,360)+'"/>';
      for(let j=1;j<copies;j++)g+='<use href="#'+id+'" transform="rotate('+(turn*j).toFixed(2)+' 100 100)"/>';
      return g+'</g>';
    }).join('');
    const out=svg('0 0 200 200',body,'rosette-svg');
    if(cache.size>40)cache.clear();
    cache.set(key,out);
    return out;
  }
  const CRESTS={
    id:[[78,13,18,5],[47,13,12,4],[20,9,6,4]],
    dates:[[74,20,8,8],[43,10,16,3],[20,6,8,3]],
    formulas:[[76,16,6,9],[44,16,6,6],[18,8,3,5]],
    ref:[[80,8,30,4],[56,12,10,5],[26,14,5,6]]
  };
  const crest=sec=>rosette(sec,CRESTS[sec]||CRESTS.id);
  function seal(seed){
    const s=Math.abs(Math.floor(seed)),p=(k,n)=>Math.floor(s/k)%n;
    return rosette('s'+s,[[76,10+p(1,9),12+p(3,13),5],[46,9+p(7,8),8+p(11,9),4,p(5,4),3],[20,6+p(13,5),5+p(17,5),4]]);
  }

  function moon(day){
    const a=TAU*clamp((day-.3)/29.5,0,1),c=Math.cos(a),rx=f(Math.max(.1,Math.abs(c)*20)),wax=a<=Math.PI;
    const inner=wax?(c>0?0:1):(c>0?1:0);
    return svg('0 0 48 48','<circle class="mo-d" cx="24" cy="24" r="20"/><path class="mo-l" d="M24 4A20 20 0 0 '+(wax?1:0)+' 24 44A'+rx+' 20 0 0 '+inner+' 24 4Z"/><circle class="mo-r" cx="24" cy="24" r="20"/>','moon-svg');
  }

  function years(done,total){
    let s='';
    for(let i=0;i<total;i++){
      const big=i%10===0,cls=i<done?'on':i===done?'cur':'';
      s+='<line class="'+cls+'" style="--i:'+i+'" x1="60" y1="4" x2="60" y2="'+(big?16:12)+'" transform="rotate('+(i*360/total).toFixed(2)+' 60 60)"/>';
    }
    return svg('0 0 120 120',s,'years-svg');
  }

  function sky(day,now){
    const need=['fajr','sunrise','dhuhr','asr','sunset','maghrib','isha'];
    if(need.some(k=>!day[k]))return'';
    const T=k=>day[k].getTime(),W=360,H=118,hz=80,A=62,pad=16;
    const t0=T('fajr')-36e5,t1=T('isha')+36e5,sr=T('sunrise'),ss=T('sunset'),rtl=document.dir==='rtl';
    if(!(ss>sr)||!(t1>t0))return'';
    const X=ms=>{const p=(ms-t0)/(t1-t0),x=pad+p*(W-pad*2);return rtl?W-x:x;};
    const Y=ms=>hz-A*Math.sin(clamp((ms-sr)/(ss-sr)*Math.PI,-Math.PI/2,Math.PI*1.5));
    const line=(a,b)=>{let d='';for(let i=0;i<=48;i++){const m=a+(b-a)*i/48;d+=(i?'L':'M')+f(X(m))+' '+f(Y(m));}return d;};
    const n=clamp(now.getTime(),t0,t1),up=n>=sr&&n<=ss,x=f(X(n)),y=f(Y(n));
    const dots=['fajr','dhuhr','asr','maghrib','isha'].map(k=>'<circle class="sk-p'+(T(k)<=n?' past':'')+'" cx="'+f(X(T(k)))+'" cy="'+f(Y(T(k)))+'" r="3"/>').join('');
    const body='<path class="sk-fill" d="'+line(sr,ss)+'Z"/><path class="sk-path" d="'+line(t0,t1)+'"/>'+(n>t0?'<path class="sk-done" d="'+line(t0,n)+'"/>':'')+
      '<path class="sk-hz" d="M6 '+hz+'H'+(W-6)+'"/>'+dots+
      '<g class="sk-now '+(up?'day':'night')+'"><circle class="sk-h2" cx="'+x+'" cy="'+y+'" r="17"/><circle class="sk-h1" cx="'+x+'" cy="'+y+'" r="11"/><circle class="sk-c" cx="'+x+'" cy="'+y+'" r="6.5"/></g>';
    return svg('0 0 '+W+' '+H,body,'sky-svg');
  }

  function compass(deg){
    const a=deg*Math.PI/180,px=f(50+27*Math.sin(a)),py=f(50-27*Math.cos(a));
    let t='';
    for(let i=0;i<60;i++)t+='<line class="'+(i%15===0?'c':i%5===0?'m':'')+'" x1="50" y1="'+(i%15===0?4:5)+'" x2="50" y2="'+(i%15===0?10:i%5===0?9:7.5)+'" transform="rotate('+i*6+' 50 50)"/>';
    return svg('0 0 100 100','<circle class="q-face" cx="50" cy="50" r="48"/><g class="q-ticks">'+t+'</g><path class="q-arc" d="M50 50V23A27 27 0 '+(deg>180?1:0)+' 1 '+px+' '+py+'Z"/><g class="q-rot" style="--q:'+deg.toFixed(2)+'deg"><path class="q-line" d="M50 50V29"/><rect class="q-k" x="44" y="15" width="12" height="12" rx="2.4"/><path class="q-b" d="M44 19.4H56"/></g><circle class="q-hub" cx="50" cy="50" r="3.4"/>','compass-svg');
  }

  function stairs(steps,cur){
    const all=[{age:60,y:''}].concat(steps),w=52,g=6,base=112;
    const body=all.map((s,i)=>{
      const h=26+i*12,x=6+i*(w+g),y=base-h;
      return'<g class="st'+(s.age===cur?' now':'')+'" style="--i:'+i+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="11"/><text class="st-a" x="'+(x+w/2)+'" y="'+(y-7)+'">'+s.age+'</text>'+(s.y?'<text class="st-y" x="'+(x+w/2)+'" y="'+(base-9)+'">'+s.y+'</text>':'')+'</g>';
    }).join('');
    return svg('0 0 354 118',body,'stairs-svg');
  }

  function chip(){
    return svg('0 0 52 40','<rect class="ch-b" x="1" y="1" width="50" height="38" rx="9"/><path class="ch-l" d="M1 14H15A5 5 0 0 1 20 19V21A5 5 0 0 1 15 26H1M51 14H37A5 5 0 0 0 32 19V21A5 5 0 0 0 37 26H51M20 19V9A4 4 0 0 1 24 5H28A4 4 0 0 1 32 9V19M20 21V31A4 4 0 0 0 24 35H28A4 4 0 0 0 32 31V21"/>','chip-svg');
  }

  const rc=(x,y,w,h,r,c,x2)=>'<rect class="'+c+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'"'+(x2||'')+'/>';
  const ci=(x,y,r,c)=>'<circle class="'+c+'" cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
  const pa=(d,c)=>'<path class="'+c+'" d="'+d+'"/>';
  const step=(i,s,c)=>'<g class="a-in'+(c?' '+c:'')+'" style="--i:'+i+'">'+s+'</g>';
  const ground='<ellipse class="a-ground" cx="100" cy="110" rx="58" ry="4"/>';
  const leaf=(x,y,w,h)=>rc(x,y,w,h,10,'a-paper')+pa('M'+x+' '+(y+15)+'H'+(x+w),'a-hair')+pa('M'+(x+w*.3)+' '+(y-3)+'v7M'+(x+w*.7)+' '+(y-3)+'v7','a-line');
  const SCENES={
    alert(){
      let s='';
      for(let i=0;i<7;i++){const x=29+i*21;s+=i===4?rc(x,42,16,26,6,'a-slot'):step(i,rc(x,42,16,26,6,'a-paper')+pa('M'+(x+5)+' 55h6','a-line'));}
      return ci(100,56,44,'a-disc')+ground+s+step(8,'<g transform="rotate(16 121 88)">'+rc(113,74,16,26,6,'a-bad')+pa('M118 87h6','a-badl')+'</g>','a-drop');
    },
    range(){
      return ci(100,60,44,'a-disc')+ground+step(0,leaf(30,46,46,50)+ci(53,78,6,'a-tint'))+step(1,leaf(124,46,46,50)+ci(147,78,6,'a-amber'))+step(3,pa('M53 36C70 6 130 6 147 36','a-dash')+ci(100,13.5,4,'a-amber'));
    },
    cal(){
      let d='';
      for(let r=0;r<3;r++)for(let c=0;c<5;c++)d+=ci(76+c*12,60+r*12,r===1&&c===3?5:1.8,r===1&&c===3?'a-amber':'a-dot');
      return ci(100,58,44,'a-disc')+ground+step(0,'<g transform="rotate(-8 100 66)">'+rc(64,34,72,66,11,'a-back')+'</g>')+step(1,leaf(64,34,72,66)+d)+step(3,pa('M150 16a13 13 0 1 0 11 19a10.5 10.5 0 0 1-11-19Z','a-azure'));
    },
    age(){
      let s='';
      [9,17,24,32,40].forEach((R,i)=>s+=step(i,pa(wave(100,58,R,R*.028,3,R*.02,5,90),i===4?'a-ringx':'a-ring')));
      return ci(100,58,48,'a-disc')+ground+s+step(6,ci(100,58,3.4,'a-amber')+ci(134,37,4,'a-amber'));
    },
    build(){
      const seg=(x,y,w,n,c)=>{let s=rc(x,y,w,30,10,'a-paper');for(let i=0;i<n;i++)s+=rc(x+7+i*11,y+10,7,10,2.5,c);return s;};
      return ci(100,58,44,'a-disc')+ground+rc(130,58,40,30,10,'a-slot')+step(0,seg(28,58,58,4,'a-amber'))+step(1,seg(91,58,34,2,'a-azure'))+step(3,'<g transform="rotate(7 150 36)">'+seg(130,20,40,2,'a-rose')+'</g>','a-drop');
    },
    chart(){
      let s='';
      for(let i=0;i<4;i++)s+=pa('M40 '+(44+i*13)+'h'+(i%2?20:28),'a-line');
      return ci(100,58,44,'a-disc')+ground+step(0,rc(28,28,54,70,11,'a-paper')+ci(39,37,1.8,'a-dot')+s)+step(1,pa('M92 62h14M101 57l5 5-5 5','a-line'))+[[118,30,'a-tint'],[134,48,'a-amber'],[150,22,'a-azure'],[166,38,'a-rose']].map(([x,h,c],i)=>step(2+i,rc(x,98-h,11,h,5,c))).join('');
    },
    upload(){
      let g='';
      for(let i=0;i<4;i++)g+=pa('M72 '+(32+i*12)+'H128','a-hair');
      return ci(100,54,44,'a-disc')+ground+step(1,rc(66,12,68,76,11,'a-paper')+rc(90,20,20,60,5,'a-tint')+g+pa('M78 26h6M96 26h8M116 26h6M78 38h6M116 38h6M78 50h6M116 50h6','a-line')+pa('M95 38h10M95 50h10M95 62h10','a-amberl'),'a-sheet')+step(0,pa('M44 72H70a6 6 0 0 1 6 5a6 6 0 0 0 6 5H118a6 6 0 0 0 6-5a6 6 0 0 1 6-5H156V94a12 12 0 0 1-12 12H56a12 12 0 0 1-12-12Z','a-paper'));
    },
    search(){
      let s='';
      for(let i=0;i<7;i++)s+=ci(46+i*18,56,i===3?0:3,'a-dot');
      return ci(100,56,44,'a-disc')+ground+s+step(1,ci(100,56,20,'a-paper')+pa('M115 71l15 15','a-line a-thick')+pa('M92 56h16','a-line'));
    }
  };
  const scene=k=>svg('0 0 200 118',(SCENES[k]||SCENES.cal)(),'scene scene-'+k);

  function specimen(id){
    const G=[[0,1,'a1','p_century'],[1,7,'a2','p_birth'],[7,9,'a3','p_gov'],[9,12,'a4','s_serial'],[12,13,'a5','p_gender'],[13,14,'a6','s_check']];
    return'<div class="spec">'+G.map(([a,b,c,k],i)=>'<div class="spec-g '+c+(i%2?' lo':'')+'" style="--n:'+(b-a)+';--i:'+i+'" data-g="'+i+'"><div class="spec-d">'+[...id.slice(a,b)].map(x=>'<span>'+x+'</span>').join('')+'</div><i></i><small>'+esc(t(k))+'</small></div>').join('')+'</div>';
  }
  return{crest,seal,moon,years,sky,compass,stairs,chip,scene,specimen};
})();
