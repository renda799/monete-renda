"use strict";

function locateCoin(image) {
  const size = 160;
  const scale = size / Math.max(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const w = canvas.width, h = canvas.height;
  if (Math.min(w, h) < 30) return null;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const rgb = (x, y) => rgba.subarray(4 * (y*w+x), 4 * (y*w+x) + 3);
  const border = [];
  for (let i=0; i<12; i++) {
    const x=Math.round(i*(w-1)/11), y=Math.round(i*(h-1)/11);
    border.push(rgb(x,0),rgb(x,h-1),rgb(0,y),rgb(w-1,y));
  }
  const median = [0,1,2].map(c => border.map(p=>p[c]).sort((a,b)=>a-b)[24]);
  const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
  const noise = border.map(p=>distance(p,median)).sort((a,b)=>a-b)[29];
  if (noise > 85) return edgeCircle(rgba,w,h,scale);
  const cutoff = Math.max(30, noise*2.2);
  const mask = new Uint8Array(w*h);
  for (let y=0;y<h;y++) for(let x=0;x<w;x++) {
    mask[y*w+x] = distance(rgb(x,y),median)>cutoff;
  }
  let best, bestScore=0;
  const queue=new Int32Array(w*h);
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    let used=1,left=w,right=0,top=h,bottom=0;
    queue[0]=i;
    mask[i]=0;
    const add=(j)=>{if(mask[j]){mask[j]=0;queue[used++]=j;}};
    for(let n=0;n<used;n++){
      const index=queue[n], x=index%w, y=Math.floor(index/w);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      if(x>0)add(index-1);
      if(x<w-1)add(index+1);
      if(y>0)add(index-w);
      if(y<h-1)add(index+w);
    }
    const width=right-left+1,height=bottom-top+1, ratio=width/height;
    if(Math.min(width,height)<Math.min(w,h)*.23||ratio<.72||ratio>1.39||used<width*height*.22)continue;
    const score=used/(1+Math.hypot((left+right-w)/w,(top+bottom-h)/h));
    if(score>bestScore){bestScore=score;best={x:left/scale,y:top/scale,width:width/scale,height:height/scale};}
  }
  if(best && best.x>1 && best.y>1 && best.x+best.width<image.width-1 &&
      best.y+best.height<image.height-1)return best;
  return edgeCircle(rgba,w,h,scale)||best||null;
}

function edgeCircle(pixels,w,h,scale){
  const gray=new Float32Array(w*h);
  for(let i=0;i<gray.length;i++)gray[i]=pixels[4*i]*.299+pixels[4*i+1]*.587+pixels[4*i+2]*.114;
  const edges=[];
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const i=y*w+x,dx=gray[i+1]-gray[i-1],dy=gray[i+w]-gray[i-w];
    const magnitude=Math.hypot(dx,dy);
    if(magnitude>=25)edges.push({x,y,dx:dx/magnitude,dy:dy/magnitude});
  }
  const short=Math.min(w,h),votes=new Uint16Array(w*h);
  let best,score=0;
  for(let r=Math.round(short*.16);r<=short*.50;r+=2){
    votes.fill(0);
    for(const edge of edges)for(const direction of [-1,1]){
      const x=Math.round(edge.x+edge.dx*r*direction),y=Math.round(edge.y+edge.dy*r*direction);
      if(x>=r-4&&x<w-r+4&&y>=r-4&&y<h-r+4)votes[y*w+x]++;
    }
    for(let y=Math.max(2,r-4);y<Math.min(h-2,h-r+4);y++){
      for(let x=Math.max(2,r-4);x<Math.min(w-2,w-r+4);x++){
        const i=y*w+x,raw=votes[i]+votes[i-1]+votes[i+1]+votes[i-w]+votes[i+w];
        if(raw<Math.max(14,.46*r))continue;
        const strength=raw/Math.sqrt(r);
        if(strength<=score)continue;
        let support=0,quadrants=0;
        for(let q=0;q<4;q++){
          let sector=0;
          for(let a=0;a<24;a++){
            const angle=(q*24+a)*Math.PI/48,c=Math.cos(angle),s=Math.sin(angle);
            const innerX=Math.round(x+(r-2)*c),innerY=Math.round(y+(r-2)*s);
            const outerX=Math.round(x+(r+2)*c),outerY=Math.round(y+(r+2)*s);
            if(innerX<0||innerX>=w||innerY<0||innerY>=h||
               outerX<0||outerX>=w||outerY<0||outerY>=h)continue;
            if(Math.abs(gray[innerY*w+innerX]-gray[outerY*w+outerX])>22)sector++;
          }
          support+=sector;
          quadrants+=Number(sector>=6);
        }
        if(support<40||quadrants<4)continue;
        score=strength;
        best={x:(x-r)/scale,y:(y-r)/scale,width:2*r/scale,height:2*r/scale};
      }
    }
  }
  return best||null;
}

function coinCanvas(image, box, size, angle=0, contrast=false) {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.fillStyle="#fff";
  ctx.fillRect(0,0,size,size);
  const side=Math.min(box.width,box.height);
  const cx=box.x+box.width/2,cy=box.y+box.height/2;
  ctx.save();
  ctx.translate(size/2,size/2);
  ctx.rotate(angle);
  const padding=contrast?1.12:1;
  const span=side*padding;
  ctx.drawImage(image,cx-span/2,cy-span/2,span,span,-size/2,-size/2,size,size);
  ctx.restore();
  if(contrast){
    const pixels=ctx.getImageData(0,0,size,size), data=pixels.data;
    const histogram=new Uint32Array(256);
    for(let i=0;i<data.length;i+=4){
      const gray=Math.round(data[i]*.299+data[i+1]*.587+data[i+2]*.114);
      data[i]=gray;
      histogram[gray]++;
    }
    const percentile=(fraction)=>{
      let sum=0;
      for(let gray=0;gray<256;gray++){sum+=histogram[gray];if(sum>=size*size*fraction)return gray;}
      return 255;
    };
    const low=percentile(.08),high=percentile(.94);
    for(let i=0;i<data.length;i+=4){
      const gray=(data[i]-low)*255/Math.max(32,high-low);
      data[i]=data[i+1]=data[i+2]=gray;
    }
    ctx.putImageData(pixels,0,0);
  }
  return canvas;
}

function coinDescriptor(image, box=locateCoin(image)) {
  if(!box)return null;
  const size=144, canvas=coinCanvas(image,box,size);
  const pixels=canvas.getContext("2d").getImageData(0,0,size,size).data;
  const gray=(x,y)=>{
    const i=(y*size+x)*4;
    return pixels[i]*.299+pixels[i+1]*.587+pixels[i+2]*.114;
  };
  return Array.from({length:10},(_,radial)=>{
    const r=(radial+1)*size/24;
    const values=Array.from({length:64},(_,angle)=>{
      const t=angle*Math.PI/32;
      const x=Math.round(size/2+Math.cos(t)*r),y=Math.round(size/2+Math.sin(t)*r);
      let energy=0;
      for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
        energy+=Math.abs(gray(x+dx+1,y+dy)-gray(x+dx-1,y+dy))+
          Math.abs(gray(x+dx,y+dy+1)-gray(x+dx,y+dy-1));
      }
      return Math.log1p(energy/25);
    });
    const mean=values.reduce((a,b)=>a+b,0)/64;
    const sigma=Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2,0)/64);
    return values.map(v=>Math.round(32*(v-mean)/Math.max(.25,sigma)));
  });
}

function rankCoins(descriptor,references){
  if(!descriptor)return [];
  const scores=new Map();
  const a=descriptor.flat(), aNorm=a.reduce((sum,v)=>sum+v*v,0);
  for(const reference of references){
    const {value,country,rings,dateArea}=reference, key=value+"|"+(country||"");
    const b=rings.flat();
    const norm=Math.sqrt(aNorm*b.reduce((sum,v)=>sum+v*v,0));
    if(!norm)continue;
    let best=0, angle=0;
    for(let shift=0;shift<64;shift++){
      let dot=0;
      for(let i=0;i<a.length;i+=64){
        for(let j=0;j<64;j++)dot+=a[i+j]*b[i+((j+shift)&63)];
      }
      if(dot>best){best=dot;angle=shift*Math.PI/32;}
    }
    const score=best/norm;
    if(score>(scores.get(key)?.score||0))scores.set(key,{value,country,score,angle,dateArea});
  }
  return [...scores.values()].sort((a,b)=>b.score-a.score);
}

function reliableMatch(ranked, minimum=.58){
  const [first,second]=ranked;
  return first&&first.score>=minimum&&first.score-(second?.score||0)>=.08?first:null;
}
