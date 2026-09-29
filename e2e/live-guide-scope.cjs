const assert = require('node:assert/strict')
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })
const { askAiGuide } = require('../server/dist/services/ai-service')
async function run() {
 const reply = await askAiGuide('why is milan famous', { destination: 'Milan', tripSummary: 'Milan trip, Day 5. Current stop: Giacomo Arengario. The journey has not started and arrival has not been confirmed.' })
 assert(/milan/i.test(reply))
 assert(/fashion|design|art|architecture/i.test(reply))
 assert(!/giacomo arengario/i.test(reply), 'General city question should not become a current-venue explanation')
 assert(!/(?:start|begin|resume|confirm).{0,40}(?:journey|arrival)/i.test(reply), 'General guidance must not require journey or arrival')
 console.log('PASS: real AI answers Milan city question without venue narrowing or journey gating')
 console.log(reply)
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
