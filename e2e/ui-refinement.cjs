const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { parse } = require('dotenv')
const base = process.env.TRAVELMIND_BROWSER_URL || 'http://127.0.0.1:5174'
const env = parse(fs.readFileSync(path.join(__dirname, '../client/.env')))
const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]
const trip = { id: 'review-trip', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2030-05-10', end_date: '2030-05-11', status: 'active', revision: 1 }
const item = { id: 'duomo', title: 'Duomo di Milano', position: 0, start_time: '10:00:00', duration_minutes: 60, notes: null, is_fixed: false, place_provider: 'geoapify', external_place_id: 'duomo-place', place_category: 'tourism.sights', place_address: 'Milan, Italy', place_latitude: 45.464, place_longitude: 9.191 }
const day = { id: 'review-day', date: '2030-05-10', day_number: 1, items: [item, ...Array.from({length:9},(_,i)=>({...item,id:'stop-'+i,title:'Journey stop '+(i+2),external_place_id:null,position:i+1}))] }
const secondDay = { id: 'review-day-two', date: '2030-05-11', day_number: 2, items: [] }
async function run() {
 const browser = await chromium.launch({ channel: 'msedge', headless: true })
 try {
  for (const width of [360,768,1440]) {
   const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',error=>errors.push(error.message));let answers=0;let journeyStarted=true
   await page.route('**/*', route=>{
    const u=new URL(route.request().url())
    if(u.pathname.startsWith('/api/')) {
     let json={}
     if(u.pathname==='/api/trips')json={trips:[trip,...Array.from({length:15},(_,i)=>({...trip,id:'other-'+i,title:'Another saved trip with a long destination name '+i}))],hasMore:false}
     else if(u.pathname.endsWith('/itinerary'))json={trip,days:[day, secondDay]}
     else if(u.pathname.endsWith('/guide'))json={kind:'explanation',item_id:item.id,name:item.title,explanation:++answers===1?'Construction began in 1386.':'The cathedral has Gothic architectural details.',notice:['Look at the facade. '.repeat(100)],grounded:true,sources:[{title:'Milan Cathedral',url:'https://en.wikipedia.org/wiki/Milan_Cathedral',license:'CC BY-SA'}]}
     else if(u.pathname.endsWith('/journey'))json={journey:journeyStarted ? {day_id:day.id,current_item_id:item.id,progress:{duomo:'arrived'},revision:1,itinerary_revision:1} : null,itineraryChanged:false}
     else if(u.pathname.endsWith('/route'))json={route:null}
     else if(u.pathname.endsWith('/image'))json={image:{url:base+'/images/barcelona-auth.png',alt:'Fixture travel photo',credit:'Fixture',sourceUrl:'https://www.pexels.com',creditUrl:'https://www.pexels.com',label:'Travel inspiration - fixture'}}
     else if(u.pathname==='/api/profile')json={profile:{full_name:'Traveler',email:'review@example.test'}}
     else if(u.pathname==='/api/favorites')json={favorites:[],hasMore:false}
     else if(u.pathname==='/api/places/search')json={places:[]}
     return route.fulfill({json})
    }
    if(u.pathname.startsWith('/auth/v1/'))return route.fulfill({json:{user:{id:'review-user'}}})
    if(u.hostname==='api.mapbox.com'&&u.pathname.includes('/styles/'))return route.fulfill({json:{version:8,sources:{},layers:[]}})
    if(u.hostname.endsWith('mapbox.com'))return route.fulfill({json:{}})
    if(u.origin===base)return route.continue()
    return route.abort()
   })
   await page.goto(base);await page.getByRole('heading',{name:/Plan together/}).waitFor()
   for(const url of ['/login','/register','/forgot-password']){await page.goto(base+url);await page.locator('h1').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)}
   await page.evaluate(({project})=>localStorage.setItem(`sb-${project}-auth-token`,JSON.stringify({access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'review-user',email:'review@example.test'}})),{project})
   for(const url of ['/','/trips','/saved','/settings','/explore','/ai-guide']){await page.goto(base+url);await page.locator('h1').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`${width} ${url} overflow`)}
   await page.goto(base+'/trips')
   await page.getByRole('link',{name:/Continue journey/}).first().waitFor()
   journeyStarted=false
   await page.reload()
   await page.getByRole('link',{name:/Start journey/}).first().waitFor()
   journeyStarted=true
   await page.goto(base+'/ai-guide')
   await page.getByRole('combobox',{name:'Trip context'}).click()
   const picker=await page.getByRole('combobox',{name:'Trip context'}).evaluate(el=>{
    const style=getComputedStyle(el,'::picker(select)')
    return {supported:CSS.supports('appearance','base-select'),open:el.matches(':open'),width:parseFloat(style.width),maxHeight:parseFloat(style.maxHeight),overflow:style.overflowY}
   })
   assert.equal(picker.supported,true,'Edge supports responsive select styling')
   assert.equal(picker.open,true)
   assert.ok(picker.width<=width-24,'Trip list stays within viewport')
   assert.ok(picker.maxHeight<=320,'Long trip list has bounded height')
   assert.equal(picker.overflow,'auto')
   await page.keyboard.press('Escape')
   const initialChat = await page.getByRole('region',{name:'AI Guide conversation'}).boundingBox()
   const viewTabs = await page.getByRole('group',{name:'Planning views'}).locator('..').boundingBox()
   assert.ok(initialChat.width >= viewTabs.width * .98, `${width}px: new-trip chat should use the workspace width`)
   assert.ok(initialChat.y <= (width < 640 ? 200 : 150), `${width}px: compact toolbar leaves room for conversation`)
   const guideTab = await page.getByRole('button',{name:/^guide$/i}).boundingBox()
   const tripSelect = await page.getByRole('combobox',{name:'Trip context'}).boundingBox()
   if(width >= 640) {
    assert.ok(guideTab.x < tripSelect.x, 'Tabs sit to the left of the trip selector')
    assert.ok(tripSelect.width <= 270, 'Trip selector stays compact')
   }
   const composer = await page.getByRole('textbox',{name:'Ask AI Guide'}).boundingBox()
   assert.ok(composer.y >= 0 && composer.y + composer.height <= 900, `${width}px: composer stays visible`)
   fs.mkdirSync(path.join(__dirname,'.artifacts'),{recursive:true});await page.screenshot({path:path.join(__dirname,`.artifacts/ui-guide-start-${width}.png`),fullPage:true})
   await page.goto(`${base}/trips/${trip.id}?day=${day.id}`);await page.getByRole('region',{name:'Trip itinerary'}).waitFor();assert.equal(new URL(page.url()).searchParams.get('view'),'plan')
   await page.getByRole('combobox',{name:'Trip day'}).selectOption(secondDay.id)
   assert.equal(await page.getByRole('button',{name:/^plan$/i}).getAttribute('aria-pressed'),'true')
   await page.getByRole('combobox',{name:'Trip day'}).selectOption(day.id)
   assert.equal(await page.getByRole('button',{name:/^plan$/i}).getAttribute('aria-pressed'),'true')
   await page.getByRole('button',{name:/^guide$/i}).click()
   if(width >= 1024) {
    const chat = await page.getByRole('region',{name:'AI Guide conversation'}).boundingBox()
    assert.ok(chat.width > viewTabs.width * .62, 'Desktop Guide gives the conversation most of the workspace')
   }
   assert.equal(await page.getByLabel('Journey controls').getByRole('list',{name:'Journey stops'}).locator('li').count(),10)
   assert.equal(await page.getByLabel('Chat messages').getByRole('button',{name:'Mark visited',exact:true}).count(),0)
   const visited = page.getByRole('button',{name:'Mark visited',exact:true})
   await visited.waitFor({state:'visible'})
   assert.equal(await visited.evaluate(button => button.closest('details') === null),true,'Mark visited is available without expanding options')
   await page.getByRole('button',{name:'Explain this place',exact:true}).click();await page.getByText('Construction began in 1386.').waitFor()
   await page.locator('article').filter({hasText:'Construction began in 1386.'}).getByLabel('Travel photo for Duomo di Milano').waitFor()
   await page.getByRole('button',{name:'Tell me more',exact:true}).click();await page.getByText('The cathedral has Gothic architectural details.').waitFor();assert.equal(await page.getByText('Construction began in 1386.').count(),1)
   await page.locator('article').filter({hasText:'The cathedral has Gothic architectural details.'}).getByLabel('Travel photo for Duomo di Milano').waitFor()
   const chatPane=page.getByLabel('Chat messages')
   await page.waitForFunction(()=>{const el=document.querySelector('[aria-label="Chat messages"]');return el && el.scrollHeight-el.scrollTop-el.clientHeight<3})
   await chatPane.evaluate(el=>{el.scrollTop=0})
   const controlsBox=await page.getByLabel('Journey controls').boundingBox()
   const visitedBox=await visited.boundingBox()
   assert.ok(visitedBox.y>=controlsBox.y && visitedBox.y+visitedBox.height<=controlsBox.y+controlsBox.height,'Visit action remains visible while reading old messages')
   await page.getByRole('button',{name:'Explain this place',exact:true}).click()
   await page.waitForFunction(()=>{const el=document.querySelector('[aria-label="Chat messages"]');return el && el.scrollHeight-el.scrollTop-el.clientHeight<3})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)
   fs.mkdirSync(path.join(__dirname,'.artifacts'),{recursive:true});await page.screenshot({path:path.join(__dirname,`.artifacts/ui-guide-${width}.png`),fullPage:true})
   assert.deepEqual(errors,[]);console.log(`${width}px: public/auth, all pages, legacy Plan redirect, visible photo, retained explanations passed`);await page.close()
  }
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
