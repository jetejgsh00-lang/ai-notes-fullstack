const fs = require("node:fs");
const assert = require("node:assert/strict");
const {getEncoding} = require("js-tiktoken");
process.chdir(__dirname);
const read = p => fs.readFileSync("../../src/main/"+p,"utf8").replaceAll("\r\n","\n");
const {sample, messages} = require("./fixture.cjs");
const java = read("java/org/cloud/notes/service/AiServiceImpl.java");
const enc = getEncoding("o200k_base");
const count = s => enc.encode(s).length;
for (const tag of ["[Request]","[Title]","[Source]","rules(taskRules)"]) assert.ok(java.includes(tag));
const rows = [0,1,10,50].map(n=>{
 const pair = messages(n);
 const full = count(pair.full), all = count(pair.all), selected = count(pair.summary);
 assert.ok(full>all && all>selected);
 return {copies:n,full,all,selected,saved:all-selected,percent:+((all-selected)*100/all).toFixed(1)};
});
console.table(rows);
fs.writeFileSync("results.json",JSON.stringify({encoding:"o200k_base",...sample,rows},null,2)+"\n");
