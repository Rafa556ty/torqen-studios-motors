// The Tourbillon's instrument cluster is stationary inside the rotating rim.
export const TOURBILLON_WHEEL = Object.freeze({center:[-.3651586771,.7406459451,-.4886811376],axis:[0,.3522742333,.9358968237],inner:.151,outer:.207,back:-.061,front:.105});
export function isTourbillonRim(x,y,z) {
 const t=TOURBILLON_WHEEL, q=[x-t.center[0],y-t.center[1],z-t.center[2]], depth=q.reduce((s,v,i)=>s+v*t.axis[i],0);
 const radius=Math.hypot(...q.map((v,i)=>v-depth*t.axis[i]));
 return depth>=t.back && depth<=t.front && radius>=(q[1]<-.07?.109:t.inner) && radius<=t.outer;
}
export function splitTourbillonTriangles(positions) {
 const moving=[],fixed=[];
 for(let i=0;i<positions.count/3;i++) {
  let x=0,y=0,z=0;
  for(let k=0;k<3;k++){x+=positions.getX(i*3+k)/3;y+=positions.getY(i*3+k)/3;z+=positions.getZ(i*3+k)/3;}
  (isTourbillonRim(x,y,z)?moving:fixed).push(i);
 }
 return {moving,fixed};
}
