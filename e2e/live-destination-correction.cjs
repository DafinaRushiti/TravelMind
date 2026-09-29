const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
require('dotenv').config({path:path.join(__dirname,'../server/.env'),quiet:true})
const {extractPlanningContext} = require('../server/dist/services/planning-context-service')
const {searchDestinations} = require('../server/dist/services/destination-service')
async function run(){
 const report={realAi:true,realMapbox:true,savedTrip:false,turns:[],passed:false}
 try{
  let context
  for(const message of ['im planing to go to ksamil, albania','dhermi (ksamil), albania','Dhermi','no thats on albania']){
   const result=await extractPlanningContext(message,context);context=result.context
   const found=await searchDestinations(context.destination)
   report.turns.push({message,destination:context.destination,choices:found.destinations})
  }
  assert.match(context.destination,/dh[eë]rmi/i)
  assert.match(context.destination,/albania/i)
  for(const q of ['Ksamil, Albania','Dhermi, Albania']){
   const {destinations}=await searchDestinations(q)
   assert.ok(destinations.some(d=>/albania/i.test(d.country)&&/ksamil|dh[eë]rmi/i.test(d.name)),q+' must find the Albanian destination')
   assert.ok(destinations.every(d=>/albania/i.test(d.country)),q+' must not offer another country')
  }

  for(const [prior,message,expected] of [
   ['Paris, United States','no, I mean France','Paris, France'],
   ['Lisbon, Portugal','Porto','Porto, Portugal'],
   ['Dhermi, Albania','Dh\u00ebrmi, not Ksamil','Dhermi, Albania'],
  ]){
   const result=await extractPlanningContext(message,{...context,destination:prior})
   const normalized=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
   assert.equal(normalized(result.context.destination),normalized(expected))
   report.turns.push({message,destination:result.context.destination,previous:prior})
  }
  report.passed=true
 }catch(error){report.error=error.message;process.exitCode=1}
 fs.mkdirSync(path.join(__dirname,'.artifacts'),{recursive:true})
 fs.writeFileSync(path.join(__dirname,'.artifacts/live-destination-correction-report.json'),JSON.stringify(report,null,2))
 console.log(JSON.stringify(report,null,2))
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
