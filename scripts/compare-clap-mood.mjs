/**
 * Separate generator holdout benchmark comparing original 14 acoustic
 * features with commercial-licensed pretrained CLAP embeddings.
 * Hyperparameters chosen with leave-one-generator-out TRAIN folds only.
 * No training/benchmark data goes to app user-facing labels.
 */
import fs from "node:fs";
function quadrants(v,a){return (v>=5?"positive":"negative")+"_"+(a>=5?"energetic":"calm")}
const LABELS=["positive_energetic","positive_calm","negative_energetic","negative_calm"];
const params=[];
for(const method of ["dsp","clap"])for(const k of [3,5,9])
for(const power of [1,2])for(const threshold of [0,.1,.3,.5])
params.push({method,k,power,threshold});
function scales(train) {
 const count=train[0].descriptor.values.length;
 return Array.from({length:count},(_,i)=>{
    const sorted=train.map(r=>r.descriptor.values[i]).sort((a,b)=>a-b);
    return Math.max(.025,sorted[Math.floor(.9*(sorted.length-1))]-sorted[Math.floor(.1*(sorted.length-1))]);
 });
}
function distance(a,b,method,spread){
 let sum=0;
 const left=method==="clap"?a.audioEmbedding:a.descriptor.values;
 const right=method==="clap"?b.audioEmbedding:b.descriptor.values;
 for(let i=0;i<left.length;i++) {
    const d=method==="clap"?(left[i]-right[i]):(left[i]-right[i])/spread[i];
    sum+=d*d;
 }
 return Math.sqrt(sum/left.length);
}
function predict(item,train,param,spread) {
 const nearest=train.map(r=>({r,dist:distance(item,r,param.method,spread)}))
    .sort((a,b)=>a.dist-b.dist).slice(0,param.k);
 let v=0,a=0,total=0;
 for(const {r,dist} of nearest) {
   const weight=1/Math.pow(Math.max(.04,dist),param.power);
   v+=r.valence*weight;a+=r.arousal*weight;total+=weight;
 }
 v/=total;a/=total;
 const confidence=Math.min(Math.abs(v-5),Math.abs(a-5));
 return {predicted:confidence>=param.threshold?quadrants(v,a):null,confidence};
}
function report(results) {
 const eligible=results.filter(x=>x.predicted!==null);
 const correct=eligible.filter(x=>x.predicted===x.actual).length;
 const byClass=Object.fromEntries(LABELS.map(l=>{
   const all=results.filter(x=>x.actual===l);
   return [l,{total:all.length,correct:all.filter(x=>x.predicted===l).length}]
 }));
 return {total:results.length,covered:eligible.length,correct,
  accuracy:correct/results.length,coverage:eligible.length/results.length,
  precision:eligible.length?correct/eligible.length:null,
  perClass:byClass};
}
function evaluate(train,test,param) {
 const spread=scales(train);
 return test.map(row=>{
   const answer=predict(row,train,param,spread);
   return {id:row.id,model:row.model,actual:row.label,...answer};
 });
}
function select(training,method){
 const sourceModels=[...new Set(training.map(x=>x.model))];
 let best=null;
 for(const param of params.filter(p=>p.method===method)) {
   const cross=[];
   for(const model of sourceModels) {
     const fit=training.filter(x=>x.model!==model);
     const validation=training.filter(x=>x.model===model);
     cross.push(...evaluate(fit,validation,param));
   }
   const summary=report(cross);
   // Penalize abstention as incorrect, prefer better per-class balance.
   const macro=LABELS.reduce((n,l)=>{
     const c=summary.perClass[l];
     return n+(c.total?c.correct/c.total:0);
   },0)/LABELS.length;
   const score=summary.accuracy*.6+macro*.4;
   if(!best||score>best.score+1e-10||
       (Math.abs(score-best.score)<1e-10 && summary.coverage>best.cv.coverage)){
      best={param,score,cv:summary};
   }
 }
 return best;
}
export function compare(data) {
 const train=data.train,test=data.holdout;
 if(!train?.length||!test?.length)throw Error("Empty train or holdout");
 const trainSet=new Set(train.map(x=>x.model));
 if(test.some(x=>trainSet.has(x.model)))throw Error("Generator overlap");
 if(train.some(x=>!Array.isArray(x.audioEmbedding)||x.audioEmbedding.length<128)||
    test.some(x=>!Array.isArray(x.audioEmbedding)||x.audioEmbedding.length<128))
    throw Error("Missing real embedding");
 const output={productionApproved:false,selection:"leave-one-generator-out on training only",
    unseenTestGenerators:[...new Set(test.map(x=>x.model))]};
 for(const method of ["dsp","clap"]) {
   const chosen=select(train,method);
   output[method]={selected:{k:chosen.param.k,power:chosen.param.power,
       threshold:chosen.param.threshold},
       crossValidation:chosen.cv,holdout:report(evaluate(train,test,chosen.param))};
 }
 output.changeInHoldoutAccuracy=output.clap.holdout.accuracy-output.dsp.holdout.accuracy;
 output.warnings=["Small test set and synthetic music are insufficient for production.",
    "Checkpoint license does not independently license all source recordings.",
    "Do not tune hyperparameters on test results."];
 return output;
}
if(process.argv[1]?.endsWith("compare-clap-mood.mjs")) {
  console.log(JSON.stringify(compare(JSON.parse(fs.readFileSync(process.argv[2],"utf8"))),null,2));
}
