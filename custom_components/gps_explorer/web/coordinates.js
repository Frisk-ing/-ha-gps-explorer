// Approximate coordinate conversions; raw database values remain unchanged.
const pi=Math.PI,a=6378245,ee=.006693421622965943,xpi=pi*3000/180;
function forward(lat,lon){
 if(lon<72.004||lon>137.8347||lat<.8293||lat>55.8271)return [lat,lon];
 const x=lon-105,y=lat-35;
 let dlat=-100+2*x+3*y+.2*y*y+.1*x*y+.2*Math.sqrt(Math.abs(x));
 let dlon=300+x+2*y+.1*x*x+.1*x*y+.1*Math.sqrt(Math.abs(x));
 const common=(20*Math.sin(6*x*pi)+20*Math.sin(2*x*pi))*2/3;
 dlat+=common+(20*Math.sin(y*pi)+40*Math.sin(y*pi/3))*2/3+(160*Math.sin(y*pi/12)+320*Math.sin(y*pi/30))*2/3;
 dlon+=common+(20*Math.sin(x*pi)+40*Math.sin(x*pi/3))*2/3+(150*Math.sin(x*pi/12)+300*Math.sin(x*pi/30))*2/3;
 const rad=lat*pi/180,magic=1-ee*Math.sin(rad)**2,root=Math.sqrt(magic);
 return [lat+dlat*180/((a*(1-ee))/(magic*root)*pi),lon+dlon*180/(a/root*Math.cos(rad)*pi)];
}
function inverse(lat,lon){let y=lat,x=lon;for(let i=0;i<12;i++){const [u,v]=forward(y,x);const dy=u-lat,dx=v-lon;y-=dy;x-=dx;if(Math.max(Math.abs(dy),Math.abs(dx))<1e-8)break;}return [y,x];}
function bdToGcj(lat,lon){const x=lon-.0065,y=lat-.006,z=Math.hypot(x,y)-.00002*Math.sin(y*xpi),theta=Math.atan2(y,x)-.000003*Math.cos(x*xpi);return [z*Math.sin(theta),z*Math.cos(theta)];}
function gcjToBd(lat,lon){const z=Math.hypot(lon,lat)+.00002*Math.sin(lat*xpi),theta=Math.atan2(lat,lon)+.000003*Math.cos(lon*xpi);return [z*Math.sin(theta)+.006,z*Math.cos(theta)+.0065];}
export function convert(lat,lon,source,target){if(source===target)return [lat,lon];let gcj=source==='bd09'?bdToGcj(lat,lon):source==='wgs84'?forward(lat,lon):[lat,lon];return target==='gcj02'?gcj:target==='bd09'?gcjToBd(...gcj):inverse(...gcj);}
export function projectData(data,source,target){return {points:data.points.map(p=>{const [y,x]=convert(p[1],p[2],source,target);return [p[0],y,x,...p.slice(3)];}),stays:data.stays.map(p=>{const [y,x]=convert(p[2],p[3],source,target);return [p[0],p[1],y,x,...p.slice(4)];})};}
