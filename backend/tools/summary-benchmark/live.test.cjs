const compare=require("./live.cjs");
const assert=require("node:assert/strict");
const test=require("node:test");
const { messages }=require("./fixture.cjs");
for(const p of ["gemini","groq"]) test(p,async()=>{
 const seen=[];
 const r=await compare(p,"test",async(url,opts)=>{
  const b=JSON.parse(opts.body);
  seen.push(p==="gemini"?b.contents[0].parts[0].text:b.messages[0].content);
  const n=seen.length===1?200:80;
  return {ok:true,json:async()=>p==="gemini"?{usageMetadata:{promptTokenCount:n,candidatesTokenCount:5},candidates:[{content:{parts:[{text:"ok"}]}}]}:{usage:{prompt_tokens:n,completion_tokens:5},choices:[{message:{content:"ok"}}]}};
 });
 assert.equal(seen.length,2);
 assert.deepEqual(seen,[messages(1).all,messages(1).summary]);
 assert.equal(seen[0].split("[Request]").at(-1),seen[1].split("[Request]").at(-1));
 assert.ok(seen[0].length>seen[1].length);
 assert.equal(r.saved,120);assert.equal(r.percent,60);assert.equal(r.rows[1].output,5);
 await assert.rejects(compare(p,"test",async()=>({ok:false,status:429})),/429/);
 await assert.rejects(compare(p,"test",async()=>({ok:true,json:async()=>({})})),/누락/);
});
