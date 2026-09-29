const path=require('node:path'); require('dotenv').config({path:path.join(__dirname,'../server/.env')});
const {createClient}=require('@supabase/supabase-js');
const {getItinerary}=require('../server/dist/services/itinerary-service');
const {prepareSavedDayPlan}=require('../server/dist/services/saved-day-planning-service');
async function run(){
 const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 const login=await db.auth.signInWithPassword({email:process.env.TM_SMOKE_EMAIL,password:process.env.TM_SMOKE_PASSWORD});if(login.error)throw Error('Sign-in failed');
 const {data,error}=await db.from('trips').select('id,destination_name').eq('user_id',login.data.user.id);if(error)throw Error('Trip read failed');
 const trip=data.find(t=>/milan/i.test(t.destination_name));if(!trip)throw Error('Milan trip not found');
 const owned=await getItinerary(db,login.data.user.id,trip.id);const day=owned.days.find(d=>d.day_number===5);if(!day)throw Error('Day 5 not found');
 const before=JSON.stringify(owned); const preview=await prepareSavedDayPlan({db,userId:login.data.user.id},trip.id,day.id,'add one restaurant for day 5'); require('node:assert/strict')(preview.items.length>0); require('node:assert/strict').equal(JSON.stringify(await getItinerary(db,login.data.user.id,trip.id)),before);console.log('PASS real Milan restaurant preview, saved itinerary unchanged',preview.items.length);
 const rpc=await db.rpc('create_saved_plan_proposal',{p_trip_id:'00000000-0000-4000-8000-000000000000',p_base_revision:0,p_days:[]});console.log('Storage function probe:',rpc.error?{code:rpc.error.code,message:rpc.error.message}: 'unexpected success');
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
