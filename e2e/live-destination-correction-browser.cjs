const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium}=require('playwright')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const report={realAi:true,realMapbox:true,tripCreated:false,results:[]}
 try{
  const page=await browser.newPage({viewport:{width:440,height:956}})
  page.setDefaultTimeout(60000)
  await page.goto('http://localhost:5173/login')
  await page.getByLabel('Email address').fill(process.env.TM_SMOKE_EMAIL)
  await page.getByLabel('Password',{exact:true}).fill(process.env.TM_SMOKE_PASSWORD)
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.waitForURL('http://localhost:5173/')
  for(const mode of ['Plan for me','Choose with me']){
   await page.goto('http://localhost:5173/ai-guide')
   await page.getByRole('button',{name:mode,exact:true}).click()
   for(const message of ['im planing to go to ksamil, albania','dhermi (ksamil), albania','Dhermi','no thats on albania']){
    const pending=page.waitForResponse(r=>r.url().endsWith('/api/ai/planning-context'))
    await page.getByRole('textbox',{name:'Ask AI Guide'}).fill(message)
    await page.getByRole('button',{name:'Send',exact:true}).click()
    const response=await pending;assert.equal(response.status(),200)
    const {context}=await response.json()
    assert.match(context.destination,/albania/i)
    assert.match(context.destination,message.startsWith('im')?/ksamil/i:/dh[eë]rmi/i)
    await page.getByText(message.startsWith('im')?'Ksamil, Albania':'Dhermi, Albania',{exact:true}).first().waitFor()
    assert.equal(await page.getByRole('button',{name:'Albania, Colombia',exact:true}).count(),0)
   }
   const pending=page.waitForResponse(r=>r.url().endsWith('/api/ai/planning-context'))
   await page.getByRole('textbox',{name:'Ask AI Guide'}).fill('from 10 June to 12 June 2027')
   await page.getByRole('button',{name:'Send',exact:true}).click()
   assert.equal((await pending).status(),200)
   await page.getByText(/Destination checked:/).waitFor()
   await page.getByText('Dhermi, Albania',{exact:true}).first().waitFor()
   report.results.push({mode,passed:true})
  }
 }catch(e){report.error=e.message;process.exitCode=1}
 finally{
  fs.mkdirSync(path.join(__dirname,'.artifacts'),{recursive:true})
  fs.writeFileSync(path.join(__dirname,'.artifacts/live-destination-correction-browser-report.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify(report))
  await browser.close()
 }
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
