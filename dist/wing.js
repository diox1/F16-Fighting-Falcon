// Airfoil stations for the load-bearing wing. The vapour and alloy both
// use the same stations, section equation, flex pivots and hinge lines.
// Each row gives span, leading and trailing edge Z, camber and half depth.
export const wingRows=[
  [.68,-1.705,2.83,.067,.172],[1.387,-1.09,2.823,.054,.124],
  [1.72,-.812,2.821,.052,.117],[2.82,.106,2.818,.048,.091],
  [3.74,.876,2.814,.039,.059],[4.44,1.462,2.808,.033,.042],[4.68,1.662,2.806,.031,.035]
];
export function stationAt(span){
  const i=Math.min(wingRows.length-2,wingRows.findLastIndex(row=>span>=row[0]));
  const a=wingRows[Math.max(0,i)],b=wingRows[Math.max(0,i)+1];
  const t=Math.min(1,Math.max(0,(span-a[0])/(b[0]-a[0])));
  return a.map((v,i)=>v+t*(b[i]-v));
}
export function upper(row,t){
  const u=Math.min(1,Math.max(0,t));
  return row[3]+row[4]*(.026+2.56*Math.sqrt(u)*(1-u));
}
