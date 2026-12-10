// Screen-space Gaussian density, quantized to six non-overlapping translucent bands.
export function contourLayer(L, points, opacity) {
 const colors=[[85,69,201],[64,213,227],[98,213,76],[244,231,75],[238,140,45],[223,37,44]];
 return new (L.Layer.extend({
 onAdd(map){this.map=map;this.canvas=L.DomUtil.create('canvas','leaflet-layer');this.canvas.style.cssText='position:absolute;pointer-events:none;';map.getPane('overlayPane').appendChild(this.canvas);this.canvas.style.zIndex='-1';map.on('moveend zoomend resize',this.draw,this);this.draw();},
 onRemove(map){map.off('moveend zoomend resize',this.draw,this);this.canvas.remove();},
 draw(){const map=this.map,size=map.getSize();if(!size.x||!size.y)return;const step=Math.max(2,Math.ceil(Math.max(size.x,size.y)/850)),w=Math.ceil(size.x/step),h=Math.ceil(size.y/step),density=new Float32Array(w*h),bins=new Map(),radius=Math.max(12,Math.min(44,20+(map.getZoom()-10)*2)),r=Math.ceil(radius/step),sigma=r/2.5,kernel=new Float32Array((2*r+1)**2);
 for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++)if(x*x+y*y<=r*r)kernel[(y+r)*(2*r+1)+x+r]=Math.exp(-(x*x+y*y)/(2*sigma*sigma));
 for(const p of points){const q=map.latLngToContainerPoint([p[0],p[1]]),x=Math.round(q.x/step),y=Math.round(q.y/step);if(x< -r||x>=w+r||y< -r||y>=h+r)continue;const key=x+','+y,b=bins.get(key)||[x,y,0];b[2]+=p[2];bins.set(key,b);}
 for(const [x,y,v] of bins.values())for(let dy=Math.max(-r,-y);dy<=Math.min(r,h-1-y);dy++)for(let dx=Math.max(-r,-x);dx<=Math.min(r,w-1-x);dx++)density[(y+dy)*w+x+dx]+=v*kernel[(dy+r)*(2*r+1)+dx+r];
 let max=0;for(const v of density)if(v>max)max=v;const scale=Math.log1p(max/.05),canvas=this.canvas;canvas.width=w;canvas.height=h;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));const ctx=canvas.getContext('2d'),img=ctx.createImageData(w,h);
 if(scale>0)for(let i=0;i<density.length;i++){const v=density[i];if(v<=0)continue;const c=colors[Math.min(5,Math.floor(6*Math.log1p(v/.05)/scale))];img.data.set([...c,Math.round(opacity*255)],i*4);}ctx.putImageData(img,0,0);
 }
 }))();
}
