const assert=require('node:assert/strict');require('dotenv').config({path:require('node:path').join(__dirname,'../server/.env')});
const itinerary=require('../server/dist/services/itinerary-service');const origin=require('../server/dist/services/trip-origin-service');
itinerary.getItinerary=async()=>({trip:{revision:1,destination_name:'Reutlingen',destination_country:'Germany'},days:[{id:'synthetic-day-3',date:'2026-10-22',items:[]}]});origin.getTripOrigin=async()=>null;
const {prepareSavedDayPlan}=require('../server/dist/services/saved-day-planning-service');
async function run(){
 const auth={db:{},userId:'synthetic-test'};
 await assert.rejects(prepareSavedDayPlan(auth,'synthetic-trip','synthetic-day-3','add a new place for day 3'),error=>error.code==='CLARIFICATION');
 for(const reply of ['surprise me','park']){
  const result=await prepareSavedDayPlan(auth,'synthetic-trip','synthetic-day-3','add a new place for day 3. Clarification: sight. Clarification: '+reply);
  assert(result.items.length>0);if(reply==='park'){console.log('Park reply returned:',result.items.map(item=>({role:item.role,category:item.category})));assert(result.items.every(item=>item.category.startsWith('leisure.park')))};console.log('PASS real AI/provider Reutlingen with synthetic itinerary:',reply,result.items.length);
 }
}
run().catch(error=>{console.error(error.code||error.message,error.stage||'',error.feedback||'');process.exitCode=1});
