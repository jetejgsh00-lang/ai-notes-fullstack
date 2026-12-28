const fs = require("node:fs");
const {performance} = require("node:perf_hooks");
const config = fs.readFileSync(__dirname+"/../../src/main/java/org/cloud/notes/config/AiConfig.java","utf8");
const {sample,messages} = require("./fixture.cjs");
const pair = messages(1);
async function compare(provider,key,send=fetch){
 const gem=provider==="gemini";
 if(!gem && provider!=="groq") throw Error("gemini 또는 groq 선택");
 const model=process.env["AI_"+provider.toUpperCase()+"_TEXT_MODEL"] ||
   config.split("ai."+provider+".text-model:")[1]?.split("}")[0];
 if(!model || !key) throw Error("모델 또는 API 키 없음");
 const url=gem?"https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent":"https://api.groq.com/openai/v1/chat/completions";
 const rows=[];
 for(const [i,message] of [pair.all,pair.summary].entries()){
  const body=gem?{contents:[{parts:[{text:message}]}],generationConfig:{maxOutputTokens:1024}}
    :{model,messages:[{role:"user",content:message}],max_completion_tokens:1024};
  const headers={"Content-Type":"application/json",...(gem?{"x-goog-api-key":key}:{Authorization:"Bearer "+key})};
  const start=performance.now();
  const res=await send(url,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(60000),redirect:"error"});
  if(!res.ok) throw Error(provider+" HTTP "+res.status+" ("+(i+1)+"/2)");
  const data=await res.json();
  const ms=Math.round(performance.now()-start);
  const usage=gem?data.usageMetadata:data.usage;
  const input=gem?usage?.promptTokenCount:usage?.prompt_tokens;
  const output=gem?usage?.candidatesTokenCount:usage?.completion_tokens;
  const answer=gem?data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join(""):data.choices?.[0]?.message?.content;
  if(!answer?.trim() || !Number.isInteger(input) || input<=0) throw Error("답변 또는 입력 사용량 누락");
  rows.push({variant:i?"summary":"all",input,output:output??null,total:usage.totalTokenCount??usage.total_tokens??null,ms,
    finish:gem?data.candidates[0].finishReason:data.choices[0].finish_reason,answer});
 }
 const saved=rows[0].input-rows[1].input;
 return {date:new Date().toISOString(),provider,model,copies:1,...sample,rows,saved,percent:+(100*saved/rows[0].input).toFixed(2)};
}
module.exports=compare;
if(require.main===module)(async()=>{
 let ran=false;
 for(const p of ["gemini","groq"]){
  const key=process.env[p.toUpperCase()+"_API_KEY"]?.trim();
  if(!key) continue;
  ran=true;
  try{
   const result=await compare(p,key);
   fs.writeFileSync(__dirname+"/live-"+p+".json",JSON.stringify(result,null,2));
   console.log(result.model,result.saved+" tokens",result.percent+"%");console.table(result.rows.map(({answer,...r})=>r));
   for(const row of result.rows) console.log(row.variant,row.answer);
  }catch(e){console.error(p,e.message);process.exitCode=1}
 }
 if(!ran){console.error("GEMINI_API_KEY 또는 GROQ_API_KEY 필요");process.exitCode=1}
})();
