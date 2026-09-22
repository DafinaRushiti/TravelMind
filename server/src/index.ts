import 'dotenv/config'
import { app } from './app'

const port = Number(process.env.PORT) || 3000

app.listen(port, () => {
  console.log(`TravelMind API listening on port ${port}`)
})
