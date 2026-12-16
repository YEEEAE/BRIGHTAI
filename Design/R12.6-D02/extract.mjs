import {registerHooks} from 'node:module'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
let target=pathToFileURL(process.cwd()+'/src/server/trial/service.mjs').href
registerHooks({load(url,ctx,next){const r=next(url,ctx);if(url===target)return {...r,source:r.source+'\nexport {inspectTrialFirewall};'};return r}})
const {inspectTrialFirewall}=await import(target)
const {scenarios}=await import(pathToFileURL(process.cwd()+'/src/features/governance-lab/firewall/types.ts'))
const data={}
for(const [key,v] of Object.entries(scenarios)){const result=inspectTrialFirewall(v.text);data[key]={...v,...result};console.log(key,result.check.action,result.findings.map(f=>f.rule_id),!!result.redacted_text)}
fs.writeFileSync('Design/R12.6-D02/scenarios.json',JSON.stringify(data,null,2))
