// SPDX-License-Identifier: AGPL-3.0-or-later
// Educational virtual-height, spherical-Earth ray model. Not an ionospheric forecast.
const R=6371,rad=Math.PI/180;
export function ionosphereState(night=false){
 return night?{night:true,dAbsorption:1.5,layers:[{name:'E',height:110,criticalMHz:.7},{name:'F',height:300,criticalMHz:3.2}]}:
 {night:false,dAbsorption:14,layers:[{name:'E',height:110,criticalMHz:2.4},{name:'F1',height:170,criticalMHz:4},{name:'F2',height:260,criticalMHz:6.5}]};
}
// Ray launched at elevation e: central angle to virtual reflection point.
export function hopGeometry(height,elevationDeg){
 const e=elevationDeg*rad,h=R+height;
 const incidence=Math.asin(R*Math.cos(e)/h);
 const halfAngle=Math.PI/2-e-incidence;
 return {distanceKm:Math.max(0,2*R*halfAngle),pathKm:2*Math.sqrt(R*R+h*h-2*R*h*Math.cos(halfAngle)),secant:1/Math.cos(incidence)};
}
export function shortwavePropagation({frequencyMHz,distanceKm,eirpDbm=62,night=false,elevationDeg=35,timeSeconds=0}){
 if(!Number.isFinite(frequencyMHz)||frequencyMHz<3||frequencyMHz>30||!Number.isFinite(distanceKm)||distanceKm<0)throw Error('Invalid shortwave path');
 const d=Math.max(.05,distanceKm),state=ionosphereState(night);
 // Effective ground loss proxy; real conductivity and terrain are not resolved here.
 const groundDbm=eirpDbm-(32.44+20*Math.log10(frequencyMHz)+20*Math.log10(d))-18-.14*d*(frequencyMHz/5)**.65;
 const paths=[];
 let firstHopKm=Infinity;
 for(const layer of state.layers){
  // D absorption fades at high frequencies; daytime E can screen higher layers.
  const absorption=state.dAbsorption*(5/frequencyMHz)**1.6;
  for(let e=3;e<=89;e+=2){
   const g=hopGeometry(layer.height,e);
   if(frequencyMHz>layer.criticalMHz*g.secant)continue; // above MUF: escapes
   if(layer.name!=='E'&&state.layers.some(l=>l.height<layer.height&&frequencyMHz<=l.criticalMHz*hopGeometry(l.height,e).secant))continue;
   firstHopKm=Math.min(firstHopKm,g.distanceKm);
   const antenna= Math.min(28,12*((e-elevationDeg)/35)**2);
   for(let hops=1;hops<=3;hops++){
    const landing=g.distanceKm*hops;
    const width=Math.max(18,landing*.055);
    const mismatch=12*((d-landing)/width)**2;
    if(mismatch>60)continue;
    const loss=32.44+20*Math.log10(frequencyMHz)+20*Math.log10(Math.max(1,g.pathKm*hops))+absorption*hops+6*hops+5*(hops-1)+antenna+mismatch;
    paths.push({layer:layer.name,heightKm:layer.height,hops,elevationDeg:e,landingKm:landing,levelDbm:eirpDbm-loss});
   }
  }
 }
 paths.sort((a,b)=>b.levelDbm-a.levelDbm);
 // Adjacent sampled rays describe one ray family: do not add their powers as independent transmitters.
 const best=paths[0],skyDbm=best?.levelDbm??-Infinity;
 const fadingDb=best?2*(1+Math.sin(timeSeconds*.7+d*.037+frequencyMHz)):0;
 const skyFaded=skyDbm-fadingDb;
 const peak=Math.max(groundDbm,skyFaded);
 const levelDbm=peak+10*Math.log10(10**((groundDbm-peak)/10)+10**((skyFaded-peak)/10));
 return {groundDbm,skyDbm,levelDbm,fadingDb,firstHopKm:Number.isFinite(firstHopKm)?firstHopKm:null,
  deadZone:groundDbm< -105&&skyFaded< -105,dominant:!best||groundDbm>=skyFaded?'ground':best.layer,
  layer:best?.layer||null,hops:best?.hops||0,elevationDeg:best?.elevationDeg??null,state};
}
