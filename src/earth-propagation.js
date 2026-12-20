// SPDX-License-Identifier: AGPL-3.0-or-later
// Effective-Earth geometry; standard atmosphere, k = 4/3.
export const EFFECTIVE_EARTH_K=4/3;
export const EFFECTIVE_EARTH_RADIUS_KM=6371*EFFECTIVE_EARTH_K;
export function earthBulge(dKm,totalKm){return 1000*dKm*(totalKm-dKm)/(2*EFFECTIVE_EARTH_RADIUS_KM);}
export function radioHorizonKm(heightA,heightB){return Math.sqrt(2*EFFECTIVE_EARTH_RADIUS_KM/1000)*(Math.sqrt(Math.max(0,heightA))+Math.sqrt(Math.max(0,heightB)));}
// First-term smooth spherical-Earth diffraction approximation from ITU-R P.526.
// beta ~= 1: simplified conducting-surface baseline for VHF and above.
// For sea-dominated mixed paths this is only a smooth-Earth baseline; terrain
// obstruction is calculated separately and the larger loss is retained.
// Not a complete P.452 marine propagation model (no ducting/troposcatter climatology).
export function seaDiffraction(distanceKm,frequencyMHz,heightA,heightB,waterFraction){
 const horizonKm=radioHorizonKm(heightA,heightB);
 if(waterFraction<.5||frequencyMHz<30||distanceKm<=horizonKm)return {lossDb:0,horizonKm};
 const a=EFFECTIVE_EARTH_RADIUS_KM,f=frequencyMHz;
 const x=2.188*Math.cbrt(f)*Math.pow(a,-2/3)*distanceKm;
 const y=h=>9.575e-3*Math.pow(f,2/3)*Math.pow(a,-1/3)*Math.max(.1,h);
 const F=x>=1.6?11+10*Math.log10(x)-17.6*x:-20*Math.log10(x)-5.6488*Math.pow(x,1.425);
 const G=value=>value>2?17.6*Math.sqrt(value-1.1)-5*Math.log10(value-1.1)-8:20*Math.log10(value+.1*value**3);
 return {lossDb:Math.max(0,-F-G(y(heightA))-G(y(heightB))),horizonKm};
}
// Equivalent profile coordinates: straight geometric line over convex Earth.
// Numeric radio calculations retain the terrain/curved-ray representation.
export function curvedEarthProfile(profile){
 return {...profile,pts:profile.pts.map(p=>{const sea=earthBulge(p.d,profile.dKm);return {...p,sea,h:p.h+sea,ray:p.ray+sea,fTop:p.fTop+sea,fBot:p.fBot+sea};}),tr:{...profile.tr,obsH:profile.tr.obsH+earthBulge(profile.obsKm,profile.dKm)}};
}

// Display-only seabed: no bathymetry is bundled. Taper a schematic 80 m
// layer into each coastline; never feed this illustrative depth into RF loss.
export function seabedProfile(points){
 const result=points.map(p=>({...p,ground:p.h}));
 for(let start=0;start<result.length;start++){
  if(!result[start].water)continue;
  let end=start;while(end+1<result.length&&result[end+1].water)end++;
  const shoreA=start>0?result[start-1].d:null,shoreB=end+1<result.length?result[end+1].d:null;
  for(let i=start;i<=end;i++){
   const p=result[i],distance=Math.min(shoreA===null?Infinity:p.d-shoreA,shoreB===null?Infinity:shoreB-p.d);
   p.ground=(p.sea??p.h)-80*Math.min(1,distance/2);
  }
  start=end;
 }
 return result;
}
