const fs=require('fs'),path=require('path'),R=path.join(__dirname,'..');
globalThis.MODEL=JSON.parse(fs.readFileSync(R+'/data/model.json')); const UH=require(R+'/docs/model.js');
const P=JSON.parse(fs.readFileSync(R+'/data/parity.json')); let worst=0;
P.X.forEach((r,i)=>{let s=1;UH.hazards(r.map(v=>v===null?NaN:v)).forEach((h,k)=>{s*=1-h;worst=Math.max(worst,Math.abs(s-P.S[i][k+1]))})});
const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)process.exitCode=1};
ok('browser model matches Python on 200 pets, worst gap '+worst.toExponential(2),worst<1e-3);
const demo=JSON.parse(fs.readFileSync(R+'/data/demo_pets.json')),D=JSON.parse(fs.readFileSync(R+'/data/demo_expected.json'));
ok('demo pets get the same odds from their listing fields as in Python',demo.every(p=>{let s=1;return UH.hazards(UH.features(p)).every((h,k)=>{s*=1-h;return Math.abs(s-D[p.id][k+1])<1e-3})}));
const pets=[{}, {dog:1},{dog:0,age_months:2,breed:'Domestic Short Hair'},{dog:1,age_months:999,breed:'???',male:'abc'},{dog:1,age_months:-3}];
ok('curves valid for empty/odd input',pets.every(p=>[0,10,200].every(w=>{const c=UH.curve(p,w);return c.length===91&&c[0]===1&&c.every((v,i)=>v>0&&v<=1&&(!i||v<=c[i-1]))})));
const c=UH.curve(pets[2],0); let s=1; const h=UH.hazards(UH.features(pets[2]));
ok('daily curve passes through the band edges',[1,8,31].every((e,k)=>{s*=1-h[k];return Math.abs(c[e]-s)<1e-9}));
ok('empty forecast is zero',UH.forecast([]).mean===0);
const it=[{curve:c,pledges:[{rate:2,capLeft:30},{rate:5,capLeft:10}]}],f=UH.forecast(it);let t=0,n=200000;for(let i=0;i<n;i++){const u=Math.random();let d=0;while(d<60&&u<c[d]){if(d<30)t+=2;if(d<10)t+=5;d++}}
ok('forecast mean matches simulation '+f.mean.toFixed(2)+' vs '+(t/n).toFixed(2),Math.abs(f.mean-t/n)<.5);
const slow={slope:1,offsets:MODEL.offsets.map(o=>o-.7)},rows=[];for(let i=0;i<600;i++){const p={dog:i%2,age_months:(i%9)*6+1,breed:i%2?'mixed breed':'Domestic Short Hair'};const cc=UH.curve(p,0,slow,92),u=Math.random();let d=0;while(d<91&&u<cc[d+1])d++;rows.push({pet:p,days:d,left:d<91})}
const cal=UH.recalibrate(rows),q={dog:1,age_months:30},a=UH.curve(q,0,cal)[31],b=UH.curve(q,0,slow)[31],z=UH.curve(q,0)[31];
ok(`self-tuning moves towards the true local curve (${z.toFixed(2)} -> ${a.toFixed(2)}, truth ${b.toFixed(2)})`,Math.abs(a-b)<Math.abs(z-b)/2);
ok('tuning with no data changes nothing much',Math.abs(UH.recalibrate([]).slope-MODEL.slope)<1e-6);
