import 'dotenv/config'
import { app } from './app'
import { readConfig } from './config/config'

const { PORT: port } = readConfig()

app.listen(port, () => {
  console.log(`TravelMind API listening on port ${port}`)
})
